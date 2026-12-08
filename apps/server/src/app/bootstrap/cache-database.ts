import { lstatSync, rmSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import type { Logger } from "pino";

const cacheSchema = `
	CREATE TABLE IF NOT EXISTS media_inspections (
		scope_id TEXT NOT NULL, file_id TEXT NOT NULL, source_version TEXT NOT NULL,
		format_version TEXT NOT NULL, info TEXT NOT NULL CHECK(json_valid(info)),
		accessed_at INTEGER NOT NULL DEFAULT 0,
		PRIMARY KEY (scope_id, file_id)
	);
	CREATE INDEX IF NOT EXISTS media_inspection_lru ON media_inspections(accessed_at);
	CREATE TABLE IF NOT EXISTS metadata_artwork (
		id TEXT PRIMARY KEY NOT NULL, asset_key TEXT NOT NULL, url TEXT NOT NULL,
		mime_type TEXT NOT NULL, size_bytes INTEGER NOT NULL CHECK(size_bytes >= 0),
		accessed_at INTEGER NOT NULL
	);
	CREATE INDEX IF NOT EXISTS metadata_artwork_lru ON metadata_artwork(asset_key, accessed_at);
	CREATE TABLE IF NOT EXISTS tracking_list_snapshots (
		account_id TEXT PRIMARY KEY NOT NULL,
		fetched_at INTEGER NOT NULL,
		invalidated INTEGER NOT NULL CHECK(invalidated IN (0, 1)),
		entries TEXT NOT NULL CHECK(json_valid(entries))
	);
`;

function open(path: string): Database.Database {
	const connection = new Database(path);
	try {
		connection.pragma("busy_timeout = 500");
		if (connection.pragma("quick_check(1)", { simple: true }) !== "ok")
			throw Object.assign(new Error("SQLite cache integrity check failed."), {
				code: "SQLITE_CORRUPT",
			});
		connection.pragma("journal_mode = WAL");
		connection.pragma("synchronous = OFF");
		connection.exec(cacheSchema);
		return connection;
	} catch (error) {
		connection.close();
		throw error;
	}
}

function isCorruption(error: unknown): boolean {
	const code = (error as NodeJS.ErrnoException).code;
	return (
		!!code && (code.startsWith("SQLITE_CORRUPT") || code === "SQLITE_NOTADB")
	);
}

export function openCacheDatabase(
	cacheDir: string | undefined,
	logger?: Logger,
): Database.Database {
	if (!cacheDir) return open(":memory:");
	const path = join(cacheDir, "cache.sqlite");
	try {
		for (const suffix of ["", "-wal", "-shm", "-journal"]) {
			const info = lstatSync(`${path}${suffix}`, { throwIfNoEntry: false });
			if (info && !info.isFile())
				throw new Error("Invalid cache database path.");
		}
		try {
			return open(path);
		} catch (error) {
			if (!isCorruption(error)) throw error;
			logger?.warn(
				{ event: "database.cache_corrupt", err: error },
				"Rebuilding the disposable cache database.",
			);
			for (const suffix of ["", "-wal", "-shm", "-journal"])
				rmSync(`${path}${suffix}`, { force: true });
			return open(path);
		}
	} catch (error) {
		logger?.warn(
			{ event: "database.cache_unavailable", err: error },
			"Using a temporary cache database.",
		);
		return open(":memory:");
	}
}

export function copyLegacyInspections(
	cache: Database.Database,
	main: Database.Database,
	logger?: Logger,
): void {
	if (
		main.memory ||
		!main
			.prepare(
				"SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'media_inspections'",
			)
			.get()
	)
		return;
	cache.prepare("ATTACH DATABASE ? AS legacy").run(main.name);
	try {
		// Commit the disposable copy before the durable schema migration drops its source.
		cache.pragma("synchronous = FULL");
		const { changes } = cache
			.prepare(`
			INSERT OR IGNORE INTO main.media_inspections (scope_id, file_id, source_version, format_version, info)
			SELECT scope_id, file_id, source_version, format_version, info FROM legacy.media_inspections
			ORDER BY rowid DESC LIMIT 50000
		`)
			.run();
		logger?.info(
			{ event: "database.inspections_copied", count: changes },
			"Copied legacy media inspections.",
		);
	} finally {
		cache.exec("DETACH DATABASE legacy");
		cache.pragma("synchronous = OFF");
	}
}

import { createHash } from "node:crypto";
import { lstatSync, rmSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import type { Logger } from "pino";

/**
 * Bump when cached JSON payload formats change incompatibly without altering SQL DDL.
 * SQL DDL changes automatically invalidate the schema fingerprint.
 * v2: metadata airingAt / next_airing_at normalized to epoch milliseconds.
 */
const cacheSchemaVersion = 2;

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
	CREATE TABLE IF NOT EXISTS metadata_snapshots (
		id TEXT PRIMARY KEY NOT NULL,
		key TEXT NOT NULL,
		kind TEXT NOT NULL CHECK(kind IN ('search', 'detail', 'relations', 'airing', 'episodes')),
		fetched_at INTEGER NOT NULL,
		expires_at INTEGER NOT NULL,
		accessed_at INTEGER NOT NULL,
		failure_present INTEGER NOT NULL CHECK(failure_present IN (0, 1)),
		failure_code TEXT,
		failure_message TEXT,
		failure_retry_at INTEGER,
		data TEXT NOT NULL CHECK(json_valid(data)),
		CHECK(failure_present = 0 OR (failure_code IS NOT NULL AND failure_message IS NOT NULL))
	);
	CREATE INDEX IF NOT EXISTS metadata_cache_key ON metadata_snapshots(key, fetched_at);
	CREATE INDEX IF NOT EXISTS metadata_lru ON metadata_snapshots(kind, accessed_at);
	CREATE TABLE IF NOT EXISTS metadata_works (
		key TEXT PRIMARY KEY NOT NULL,
		provider TEXT NOT NULL,
		provider_id TEXT NOT NULL,
		provider_title TEXT NOT NULL,
		titles TEXT NOT NULL CHECK(json_valid(titles)),
		format TEXT,
		year INTEGER,
		episode_count INTEGER,
		status TEXT,
		next_airing_episode INTEGER,
		next_airing_at INTEGER,
		cover_url TEXT,
		fetched_at INTEGER NOT NULL,
		detail INTEGER NOT NULL CHECK(detail IN (0, 1)),
		detail_snapshot_id TEXT
	);
	CREATE INDEX IF NOT EXISTS metadata_work_filter ON metadata_works(format, year);
	CREATE TABLE IF NOT EXISTS catalog_review_results (
		id TEXT PRIMARY KEY NOT NULL,
		result TEXT NOT NULL CHECK(json_valid(result))
	);
	CREATE TABLE IF NOT EXISTS acquisition_source_snapshots (
		id TEXT PRIMARY KEY NOT NULL,
		snapshot TEXT NOT NULL CHECK(json_valid(snapshot))
	);
	CREATE TABLE IF NOT EXISTS acquisition_feeds (
		revision TEXT NOT NULL,
		id TEXT PRIMARY KEY NOT NULL,
		url TEXT NOT NULL,
		etag TEXT,
		last_modified TEXT,
		checked_at INTEGER,
		next_attempt_at INTEGER NOT NULL CHECK(next_attempt_at >= 0),
		failures INTEGER NOT NULL CHECK(failures >= 0),
		error TEXT
	);
	CREATE TABLE IF NOT EXISTS acquisition_feeds_entries (
		row_id TEXT PRIMARY KEY NOT NULL,
		parent_id TEXT NOT NULL REFERENCES acquisition_feeds(id) ON DELETE CASCADE,
		ordinal_index INTEGER NOT NULL CHECK(ordinal_index >= 0),
		id TEXT NOT NULL,
		observation_id TEXT NOT NULL,
		seeders INTEGER,
		seeders_observed_at INTEGER,
		title TEXT NOT NULL,
		published_at INTEGER,
		download_url TEXT,
		hash TEXT
	);
	CREATE UNIQUE INDEX IF NOT EXISTS acquisition_feeds_entries_order
		ON acquisition_feeds_entries(parent_id, ordinal_index);
	CREATE TABLE IF NOT EXISTS acquisition_candidates_cache (
		work_key TEXT PRIMARY KEY NOT NULL,
		candidates TEXT NOT NULL CHECK(json_valid(candidates))
	);
	CREATE TABLE IF NOT EXISTS acquisition_source_downloads (
		id TEXT PRIMARY KEY NOT NULL,
		source_id TEXT NOT NULL,
		generation TEXT,
		descriptor TEXT NOT NULL CHECK(json_valid(descriptor))
	);
	CREATE TABLE IF NOT EXISTS id_mapping_datasets (
		dataset_id TEXT PRIMARY KEY NOT NULL,
		etag TEXT,
		last_modified TEXT,
		fetched_at INTEGER,
		next_attempt_at INTEGER NOT NULL CHECK(next_attempt_at >= 0),
		failures INTEGER NOT NULL CHECK(failures >= 0),
		entry_count INTEGER NOT NULL CHECK(entry_count >= 0),
		error TEXT
	);
	CREATE TABLE IF NOT EXISTS id_mapping_edges (
		dataset_id TEXT NOT NULL,
		source_provider TEXT NOT NULL,
		source_id TEXT NOT NULL,
		target_provider TEXT NOT NULL,
		target_id TEXT NOT NULL,
		season INTEGER,
		episode_offset INTEGER,
		episode_ranges TEXT CHECK(episode_ranges IS NULL OR json_valid(episode_ranges))
	);
	CREATE INDEX IF NOT EXISTS id_mapping_edges_lookup
		ON id_mapping_edges(source_provider, source_id, target_provider);
	CREATE INDEX IF NOT EXISTS id_mapping_edges_dataset
		ON id_mapping_edges(dataset_id);
`;

function computeSchemaFingerprint(version: number, ddl: string): number {
	const digest = createHash("sha256").update(`${version}\n${ddl}`).digest();
	// Keep a positive non-zero 31-bit integer so it fits SQLite's signed 32-bit
	// PRAGMA user_version and never collides with the uninitialized default (0).
	return digest.readUInt32BE(0) & 0x7fffffff || 1;
}

const cacheSchemaFingerprint = computeSchemaFingerprint(
	cacheSchemaVersion,
	cacheSchema,
);

class CacheSchemaMismatchError extends Error {
	constructor(
		readonly currentVersion: number,
		readonly expectedVersion: number,
	) {
		super(
			`Cache schema version mismatch (found ${currentVersion}, expected ${expectedVersion}).`,
		);
		this.name = "CacheSchemaMismatchError";
	}
}

function removeDatabaseFiles(path: string): void {
	for (const suffix of ["", "-wal", "-shm", "-journal"])
		rmSync(`${path}${suffix}`, { force: true });
}

function open(path: string): Database.Database {
	const connection = new Database(path);
	try {
		connection.pragma("busy_timeout = 500");
		if (connection.pragma("quick_check(1)", { simple: true }) !== "ok")
			throw Object.assign(new Error("SQLite cache integrity check failed."), {
				code: "SQLITE_CORRUPT",
			});
		const currentVersion = Number(
			connection.pragma("user_version", { simple: true }),
		);
		const existingTables = connection
			.prepare(
				"SELECT count(*) AS count FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
			)
			.get() as { count: number };
		const isFreshDatabase = currentVersion === 0 && existingTables.count === 0;
		if (!isFreshDatabase && currentVersion !== cacheSchemaFingerprint)
			throw new CacheSchemaMismatchError(
				currentVersion,
				cacheSchemaFingerprint,
			);
		connection.pragma("journal_mode = WAL");
		connection.pragma("synchronous = OFF");
		connection.pragma("foreign_keys = ON");
		connection.exec(cacheSchema);
		if (currentVersion !== cacheSchemaFingerprint)
			connection.pragma(`user_version = ${cacheSchemaFingerprint}`);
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
			if (error instanceof CacheSchemaMismatchError) {
				logger?.info(
					{
						event: "database.cache_schema_changed",
						previousVersion: error.currentVersion,
						expectedVersion: error.expectedVersion,
					},
					"Rebuilding the disposable cache database after a schema change.",
				);
				removeDatabaseFiles(path);
				return open(path);
			}
			if (!isCorruption(error)) throw error;
			logger?.warn(
				{ event: "database.cache_corrupt", err: error },
				"Rebuilding the disposable cache database.",
			);
			removeDatabaseFiles(path);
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

// LEGACY_COMPAT(cache-legacy-inspections): Copy main-DB media_inspections into the disposable cache DB before migration 0033 drops the old table.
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

export interface StagedLegacyCache {
	metadataSnapshots: string[];
	metadataWorks: string[];
	acquisitionFeeds: string[];
	acquisitionFeedEntries: string[];
	acquisitionSourceSnapshots: string[];
	acquisitionCandidates: string[];
	acquisitionCandidateReasons: string[];
	acquisitionSourceDownloads: string[];
}

export function createStagedLegacyCache(): StagedLegacyCache {
	return {
		metadataSnapshots: [],
		metadataWorks: [],
		acquisitionFeeds: [],
		acquisitionFeedEntries: [],
		acquisitionSourceSnapshots: [],
		acquisitionCandidates: [],
		acquisitionCandidateReasons: [],
		acquisitionSourceDownloads: [],
	};
}

export function stageLegacyCacheRow(
	staged: StagedLegacyCache,
	bucket: string,
	payload: string,
): number {
	switch (bucket) {
		case "metadata_snapshots":
			staged.metadataSnapshots.push(payload);
			return 1;
		case "metadata_works":
			staged.metadataWorks.push(payload);
			return 1;
		case "acquisition_feeds":
			staged.acquisitionFeeds.push(payload);
			return 1;
		case "acquisition_feeds_entries":
			staged.acquisitionFeedEntries.push(payload);
			return 1;
		case "acquisition_source_snapshots":
			staged.acquisitionSourceSnapshots.push(payload);
			return 1;
		case "acquisition_candidates":
			staged.acquisitionCandidates.push(payload);
			return 1;
		case "acquisition_candidates_reasons":
			staged.acquisitionCandidateReasons.push(payload);
			return 1;
		case "acquisition_source_downloads":
			staged.acquisitionSourceDownloads.push(payload);
			return 1;
		default:
			return 0;
	}
}

function hasStagedLegacyCache(staged: StagedLegacyCache): boolean {
	return (
		staged.metadataSnapshots.length > 0 ||
		staged.metadataWorks.length > 0 ||
		staged.acquisitionFeeds.length > 0 ||
		staged.acquisitionFeedEntries.length > 0 ||
		staged.acquisitionSourceSnapshots.length > 0 ||
		staged.acquisitionCandidates.length > 0 ||
		staged.acquisitionSourceDownloads.length > 0
	);
}

/**
 * Flushes legacy cache rows staged during migration 0037 into `cache.sqlite`
 * after the main database migration transaction has committed.
 */
export function writeStagedLegacyCache(
	cache: Database.Database,
	staged: StagedLegacyCache,
	logger?: Logger,
): void {
	if (!hasStagedLegacyCache(staged)) return;
	cache.pragma("synchronous = FULL");
	try {
		const counts = cache.transaction(() => {
			const copied = {
				metadataSnapshots: 0,
				metadataWorks: 0,
				acquisitionFeeds: 0,
				acquisitionFeedEntries: 0,
				acquisitionSourceSnapshots: 0,
				acquisitionCandidates: 0,
				acquisitionSourceDownloads: 0,
			};
			const normalizeLegacyAiringMs = (value: number): number =>
				value < 100_000_000_000 ? value * 1000 : value;
			const normalizeLegacySnapshotData = (
				kind: string,
				rawData: string,
			): string => {
				if (kind !== "detail" && kind !== "airing") return rawData;
				const parsed = JSON.parse(rawData) as Record<string, unknown>;
				if (
					kind === "detail" &&
					parsed.nextAiringEpisode &&
					typeof parsed.nextAiringEpisode === "object"
				) {
					const next = parsed.nextAiringEpisode as {
						episode?: unknown;
						airingAt?: unknown;
					};
					if (typeof next.airingAt === "number") {
						next.airingAt = normalizeLegacyAiringMs(next.airingAt);
					}
					return JSON.stringify(parsed);
				}
				if (kind === "airing" && Array.isArray(parsed.items)) {
					for (const item of parsed.items) {
						if (
							item &&
							typeof item === "object" &&
							typeof (item as { airingAt?: unknown }).airingAt === "number"
						) {
							(item as { airingAt: number }).airingAt = normalizeLegacyAiringMs(
								(item as { airingAt: number }).airingAt,
							);
						}
					}
					return JSON.stringify(parsed);
				}
				return rawData;
			};
			const insertSnapshot = cache.prepare(`
				INSERT OR IGNORE INTO metadata_snapshots (
					id, key, kind, fetched_at, expires_at, accessed_at,
					failure_present, failure_code, failure_message, failure_retry_at, data
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			`);
			for (const raw of staged.metadataSnapshots) {
				const row = JSON.parse(raw) as {
					id: string;
					key: string;
					kind: string;
					fetched_at: number;
					expires_at: number;
					accessed_at: number;
					failure_present: number;
					failure_code: string | null;
					failure_message: string | null;
					failure_retry_at: number | null;
					data: string;
				};
				copied.metadataSnapshots += insertSnapshot.run(
					row.id,
					row.key,
					row.kind,
					row.fetched_at,
					row.expires_at,
					row.accessed_at,
					row.failure_present,
					row.failure_code,
					row.failure_message,
					row.failure_retry_at,
					normalizeLegacySnapshotData(row.kind, row.data),
				).changes;
			}

			const insertWork = cache.prepare(`
				INSERT OR IGNORE INTO metadata_works (
					key, provider, provider_id, provider_title, titles, format, year,
					episode_count, status, next_airing_episode, next_airing_at,
					cover_url, fetched_at, detail, detail_snapshot_id
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			`);
			for (const raw of staged.metadataWorks) {
				const row = JSON.parse(raw) as {
					key: string;
					provider: string;
					provider_id: string;
					provider_title: string;
					titles: string;
					format: string | null;
					year: number | null;
					episode_count: number | null;
					status: string | null;
					next_airing_episode: number | null;
					next_airing_at: number | null;
					cover_url: string | null;
					fetched_at: number;
					detail: number;
					detail_snapshot_id: string | null;
				};
				copied.metadataWorks += insertWork.run(
					row.key,
					row.provider,
					row.provider_id,
					row.provider_title,
					row.titles,
					row.format,
					row.year,
					row.episode_count,
					row.status,
					row.next_airing_episode,
					row.next_airing_at !== null
						? normalizeLegacyAiringMs(row.next_airing_at)
						: null,
					row.cover_url,
					row.fetched_at,
					row.detail,
					row.detail_snapshot_id,
				).changes;
			}

			const insertFeed = cache.prepare(`
				INSERT OR IGNORE INTO acquisition_feeds (
					revision, id, url, etag, last_modified, checked_at, next_attempt_at, failures, error
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
			`);
			for (const raw of staged.acquisitionFeeds) {
				const row = JSON.parse(raw) as {
					revision: string;
					id: string;
					url: string;
					etag: string | null;
					last_modified: string | null;
					checked_at: number | null;
					next_attempt_at: number;
					failures: number;
					error: string | null;
				};
				copied.acquisitionFeeds += insertFeed.run(
					row.revision,
					row.id,
					row.url,
					row.etag,
					row.last_modified,
					row.checked_at,
					row.next_attempt_at,
					row.failures,
					row.error,
				).changes;
			}

			const insertEntry = cache.prepare(`
				INSERT OR IGNORE INTO acquisition_feeds_entries (
					row_id, parent_id, ordinal_index, id, observation_id,
					seeders, seeders_observed_at, title, published_at, download_url, hash
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			`);
			for (const raw of staged.acquisitionFeedEntries) {
				const row = JSON.parse(raw) as {
					row_id: string;
					parent_id: string;
					ordinal_index: number;
					id: string;
					observation_id: string;
					seeders: number | null;
					seeders_observed_at: number | null;
					title: string;
					published_at: number | null;
					download_url: string | null;
					hash: string | null;
				};
				copied.acquisitionFeedEntries += insertEntry.run(
					row.row_id,
					row.parent_id,
					row.ordinal_index,
					row.id,
					row.observation_id,
					row.seeders,
					row.seeders_observed_at,
					row.title,
					row.published_at,
					row.download_url,
					row.hash,
				).changes;
			}

			const insertSourceSnapshot = cache.prepare(
				"INSERT OR IGNORE INTO acquisition_source_snapshots (id, snapshot) VALUES (?, ?)",
			);
			for (const raw of staged.acquisitionSourceSnapshots) {
				const row = JSON.parse(raw) as { id: string; snapshot: string };
				copied.acquisitionSourceSnapshots += insertSourceSnapshot.run(
					row.id,
					row.snapshot,
				).changes;
			}

			if (staged.acquisitionCandidates.length > 0) {
				const reasonsByCandidate = new Map<string, string[]>();
				for (const raw of staged.acquisitionCandidateReasons) {
					const r = JSON.parse(raw) as { parent_id: string; value: string };
					const list = reasonsByCandidate.get(r.parent_id) ?? [];
					list.push(r.value);
					reasonsByCandidate.set(r.parent_id, list);
				}
				const byWork = new Map<string, unknown[]>();
				for (const raw of staged.acquisitionCandidates) {
					const row = JSON.parse(raw) as {
						id: string;
						work_key: string;
						entry_id: string;
						title: string;
						episode: number | null;
						status: string;
						version: string;
						snapshot_id: string;
						published_at: number | null;
						chosen: number | null;
						selection: string | null;
					};
					const list = byWork.get(row.work_key) ?? [];
					list.push({
						...(row.chosen !== null ? { chosen: Boolean(row.chosen) } : {}),
						id: row.id,
						...(row.selection ? { selection: JSON.parse(row.selection) } : {}),
						workKey: row.work_key,
						entryId: row.entry_id,
						title: row.title,
						episode: row.episode,
						status: row.status,
						reasons: reasonsByCandidate.get(row.id) ?? [],
						version: row.version,
						snapshotId: row.snapshot_id,
						publishedAt: row.published_at,
					});
					byWork.set(row.work_key, list);
				}
				const insertCandidates = cache.prepare(
					"INSERT OR IGNORE INTO acquisition_candidates_cache (work_key, candidates) VALUES (?, ?)",
				);
				for (const [workKey, list] of byWork)
					copied.acquisitionCandidates += insertCandidates.run(
						workKey,
						JSON.stringify(list),
					).changes;
			}

			const insertDownload = cache.prepare(
				"INSERT OR IGNORE INTO acquisition_source_downloads (id, source_id, generation, descriptor) VALUES (?, ?, ?, ?)",
			);
			for (const raw of staged.acquisitionSourceDownloads) {
				const row = JSON.parse(raw) as {
					id: string;
					source_id: string;
					generation: string | null;
					descriptor: string;
				};
				copied.acquisitionSourceDownloads += insertDownload.run(
					row.id,
					row.source_id,
					row.generation,
					row.descriptor,
				).changes;
			}

			return copied;
		})();
		logger?.info(
			{ event: "database.legacy_cache_copied", ...counts },
			"Copied legacy cache data into the disposable cache database.",
		);
	} finally {
		cache.pragma("synchronous = OFF");
	}
}

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import type { Logger } from "pino";
import { expect, test, vi } from "vitest";
import { openCacheDatabase } from "../../../../src/app/bootstrap/cache-database.js";
import { ApplicationDatabase } from "../../../../src/app/bootstrap/database.js";
import { openMigrationDatabase } from "../../../support/migration-database.js";

test("imports legacy inspections and keeps durable state when the cache is cleared or corrupt", async () => {
	const directory = await mkdtemp(join(tmpdir(), "anishelf-cache-upgrade-"));
	const dataDir = join(directory, "data");
	const cacheDir = join(directory, "cache");
	await mkdir(dataDir);
	await mkdir(cacheDir);
	const legacy = openMigrationDatabase(dataDir, 31);
	legacy.exec(`
		INSERT INTO media_inspections VALUES ('scope', 'file', 'v1', 'probe:1', '{}');
		INSERT INTO media_access_links VALUES ('link', 'file', 'v1', 'fingerprint', 9000000000000);
	`);
	legacy.close();
	try {
		const migrated = ApplicationDatabase.open(
			dataDir,
			undefined,
			undefined,
			cacheDir,
		);
		try {
			expect(migrated.inspections.find("scope", "file")).toMatchObject({
				sourceVersion: "v1",
			});
			migrated.trackingLists.replace({
				accountId: "anilist:7",
				fetchedAt: 10,
				entries: [],
			});
			migrated.authentication.saveDeviceSession({
				id: "device-1",
				fingerprint: "fingerprint",
				name: "Living Room TV",
				tokenHash: "token-hash-1",
				expiresAt: 9_000_000_000_000,
				createdAt: 10,
			});
		} finally {
			migrated.close();
		}

		const durable = new Database(join(dataDir, "anishelf.sqlite"), {
			readonly: true,
		});
		try {
			expect(
				durable
					.prepare(
						"SELECT 1 FROM sqlite_schema WHERE name IN ('media_inspections', 'tracking_list_snapshots', 'media_access_links', 'auth_sessions')",
					)
					.get(),
			).toBeUndefined();
		} finally {
			durable.close();
		}
		const cache = new Database(join(cacheDir, "cache.sqlite"), {
			readonly: true,
		});
		try {
			expect(
				cache.prepare("SELECT account_id FROM tracking_list_snapshots").all(),
			).toEqual([{ account_id: "anilist:7" }]);
		} finally {
			cache.close();
		}

		await writeFile(join(cacheDir, "cache.sqlite"), "not a SQLite file");
		const restarted = ApplicationDatabase.open(
			dataDir,
			undefined,
			undefined,
			cacheDir,
		);
		try {
			expect(restarted.inspections.find("scope", "file")).toBeNull();
			expect(restarted.trackingLists.read("anilist:7")).toBeUndefined();
			expect(
				restarted.authentication.readLink("link", Date.now()),
			).toBeUndefined();
			expect(
				restarted.authentication.readDeviceSession(
					"token-hash-1",
					"fingerprint",
					Date.now(),
				),
			).toMatchObject({ id: "device-1", name: "Living Room TV" });
		} finally {
			restarted.close();
		}
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});

test("rebuilds cache.sqlite when the schema fingerprint changes and preserves data when unchanged", async () => {
	const cacheDir = await mkdtemp(join(tmpdir(), "anishelf-cache-schema-"));
	const cachePath = join(cacheDir, "cache.sqlite");
	const info = vi.fn();
	const warn = vi.fn();
	const logger = { info, warn } as unknown as Logger;
	try {
		// 1. Fresh cache database sets a non-zero schema fingerprint and preserves data across restarts.
		const initial = openCacheDatabase(cacheDir, logger);
		const fingerprint = Number(
			initial.pragma("user_version", { simple: true }),
		);
		expect(fingerprint).toBeGreaterThan(0);
		initial
			.prepare(
				"INSERT INTO catalog_review_results (id, result) VALUES ('r1', '{}')",
			)
			.run();
		initial.close();
		expect(info).not.toHaveBeenCalled();

		const reopened = openCacheDatabase(cacheDir, logger);
		expect(
			reopened.prepare("SELECT id FROM catalog_review_results").all(),
		).toEqual([{ id: "r1" }]);
		expect(reopened.pragma("user_version", { simple: true })).toBe(fingerprint);
		reopened.close();
		expect(info).not.toHaveBeenCalled();

		// 2. Different user_version triggers a clean rebuild and drops stale schema/data.
		const outdated = new Database(cachePath);
		outdated.exec(`
			DROP TABLE catalog_review_results;
			CREATE TABLE catalog_review_results (id TEXT PRIMARY KEY NOT NULL, legacy_col TEXT NOT NULL);
			INSERT INTO catalog_review_results VALUES ('stale', 'old');
		`);
		const previousVersion = fingerprint === 1 ? 2 : 1;
		outdated.pragma(`user_version = ${previousVersion}`);
		outdated.close();

		const rebuilt = openCacheDatabase(cacheDir, logger);
		try {
			expect(rebuilt.pragma("user_version", { simple: true })).toBe(
				fingerprint,
			);
			expect(
				rebuilt.prepare("SELECT id, result FROM catalog_review_results").all(),
			).toEqual([]);
			expect(info).toHaveBeenCalledWith(
				{
					event: "database.cache_schema_changed",
					previousVersion,
					expectedVersion: fingerprint,
				},
				"Rebuilding the disposable cache database after a schema change.",
			);
		} finally {
			rebuilt.close();
		}

		// 3. Unversioned legacy cache.sqlite (tables present, user_version = 0) is also rebuilt.
		info.mockClear();
		const unversioned = new Database(cachePath);
		unversioned.exec(
			"INSERT INTO catalog_review_results (id, result) VALUES ('legacy', '{}')",
		);
		unversioned.pragma("user_version = 0");
		unversioned.close();

		const upgraded = openCacheDatabase(cacheDir, logger);
		try {
			expect(upgraded.pragma("user_version", { simple: true })).toBe(
				fingerprint,
			);
			expect(
				upgraded.prepare("SELECT id FROM catalog_review_results").all(),
			).toEqual([]);
			expect(info).toHaveBeenCalledWith(
				{
					event: "database.cache_schema_changed",
					previousVersion: 0,
					expectedVersion: fingerprint,
				},
				"Rebuilding the disposable cache database after a schema change.",
			);
		} finally {
			upgraded.close();
		}
		expect(warn).not.toHaveBeenCalled();
	} finally {
		await rm(cacheDir, { recursive: true, force: true });
	}
});

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { expect, test } from "vitest";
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

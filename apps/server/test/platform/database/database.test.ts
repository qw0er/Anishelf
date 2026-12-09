import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import pino from "pino";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ApplicationDatabase } from "../../../src/app/bootstrap/database.js";

const migrationCount: number = JSON.parse(
	readFileSync(
		new URL("../../../migrations/meta/_journal.json", import.meta.url),
		"utf8",
	),
).entries.length;

import { playbackPolicy } from "../../../src/modules/playback/progress/policy.js";
import { resourceRootId } from "../../../src/modules/resources/resource-access/domain/identity.js";

let directory: string;
let database: ApplicationDatabase;
const identity = {
	scopeId: resourceRootId("/media"),
	fileId: "file_1",
	relativePath: "episode.mkv",
	sourceVersion: "v1",
};
beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), "anishelf-db-"));
	database = ApplicationDatabase.open(directory);
});
afterEach(async () => {
	database.close();
	await rm(directory, { recursive: true, force: true });
});

it("updates legacy web sessions and rejects writes after rotation, expiry, or deletion", () => {
	const sessions = database.authentication;
	const id = "legacy-session-id";
	const now = Date.now();
	const expiresAt = now + 60_000;
	const initialGeneration = "initial-generation";
	const initial = {
		csrfToken: "initial-token",
		cookie: { path: "/", httpOnly: true },
		__fastifySessionMetadata: { generation: initialGeneration },
	};
	sessions.saveSession(id, JSON.stringify(initial), expiresAt);

	const generation = "rotated-generation";
	const rotated = JSON.stringify({
		...initial,
		csrfToken: "rotated-token",
		__fastifySessionMetadata: { generation },
	});
	expect(
		sessions.compareAndSetSession(id, initialGeneration, rotated, expiresAt),
	).toBe(true);
	expect(
		sessions.compareAndSetSession(
			id,
			initialGeneration,
			JSON.stringify(initial),
			expiresAt,
		),
	).toBe(false);
	expect(JSON.parse(sessions.readSession(id, now) ?? "null")).toMatchObject({
		csrfToken: "rotated-token",
		__fastifySessionMetadata: { generation },
	});

	expect(sessions.compareAndSetSession(id, generation, rotated, now)).toBe(
		true,
	);
	expect(
		sessions.compareAndSetSession(id, generation, rotated, expiresAt),
	).toBe(false);
	sessions.saveSession(id, rotated, expiresAt);
	sessions.deleteSession(id);
	expect(
		sessions.compareAndSetSession(id, generation, rotated, expiresAt),
	).toBe(false);
	expect(sessions.readSession(id, now)).toBeUndefined();
});

it("replaces active candidates in disposable cache and prunes expired durable records", () => {
	const subscription = {
		workKey: "work",
		feedId: null,
		startEpisode: 1,
		enabled: true,
		revision: "subscription",
	};
	const candidate = {
		id: "first",
		workKey: subscription.workKey,
		entryId: "entry",
		title: "Old selection",
		episode: 1,
		status: "selected" as const,
		reasons: ["fixture"],
		version: "v1",
		snapshotId: "snapshot",
		publishedAt: null,
	};
	database.acquisition.saveSubscription(subscription, [candidate]);
	const replacement = {
		...candidate,
		id: "latest",
		title: "Current selection",
	};
	expect(
		database.acquisition.updateCandidates(subscription, [replacement]),
	).toBe(true);
	expect(database.acquisition.candidates(subscription.workKey)).toEqual([
		replacement,
	]);

	const now = Date.now();
	database.authentication.saveDeviceSession({
		id: "expired-device",
		fingerprint: "fp",
		name: "Old Phone",
		tokenHash: "expired-hash",
		expiresAt: now - 1000,
		createdAt: now - 2000,
	});
	database.authentication.saveDeviceSession({
		id: "active-device",
		fingerprint: "fp",
		name: "Active Phone",
		tokenHash: "active-hash",
		expiresAt: now + 60_000,
		createdAt: now,
	});

	const raw = new Database(join(directory, "anishelf.sqlite"));
	try {
		expect(
			raw
				.prepare(
					"SELECT 1 FROM sqlite_schema WHERE name IN ('acquisition_candidates', 'acquisition_candidates_reasons')",
				)
				.get(),
		).toBeUndefined();
		database.startMaintenance(pino({ enabled: false }));
		expect(
			raw
				.prepare("SELECT id FROM auth_device_sessions ORDER BY id")
				.pluck()
				.all(),
		).toEqual(["active-device"]);
		expect(database.acquisition.candidates(subscription.workKey)).toEqual([
			replacement,
		]);
	} finally {
		raw.close();
	}
});

describe("playback persistence", () => {
	it("applies migrations once, persists across reopen, and isolates roots and versions", () => {
		const source = database.playback.registerSource(identity, 1);
		expect(database.playback.registerSource(identity, 2)).toEqual(source);
		const initial = database.playback.openGeneration(source.id);
		expect(initial.lastViewedAtMs).toBeNull();
		database.playback.save(
			{
				sourceId: source.id,
				generation: initial.generation,
				sequence: 1,
				positionMs: 45000,
				durationMs: 100000,
			},
			10,
		);
		database.close();
		database = ApplicationDatabase.open(directory);
		expect(database.playback.get(source.id)?.positionMs).toBe(45000);
		const replaced = database.playback.registerSource({
			...identity,
			sourceVersion: "v2",
		});
		const otherRoot = database.playback.registerSource({
			...identity,
			scopeId: resourceRootId("/other"),
		});
		expect(replaced.id).not.toBe(source.id);
		expect(otherRoot.id).not.toBe(source.id);
		expect(database.playback.get(replaced.id)).toBeUndefined();
		const raw = new Database(join(directory, "anishelf.sqlite"));
		try {
			expect(
				raw.prepare("SELECT count(*) AS count FROM __drizzle_migrations").get(),
			).toEqual({ count: migrationCount });
			expect(raw.pragma("journal_mode", { simple: true })).toBe("wal");
		} finally {
			raw.close();
		}
	});

	it("trims playback history on open and on first progress, by view time alone", () => {
		function saveSource(
			fileId: string,
			viewedAtMs: number,
			completed: boolean,
		) {
			const source = database.playback.registerSource({
				...identity,
				fileId,
				relativePath: `${fileId}.mkv`,
			});
			const { generation } = database.playback.openGeneration(source.id);
			const update = {
				sourceId: source.id,
				generation,
				sequence: 1,
				positionMs: 10,
				durationMs: 100,
				completed,
			};
			expect(database.playback.save(update, viewedAtMs).status).toBe("saved");
			return update;
		}

		const oldest = saveSource("oldest", 10, false);
		const nextOldest = saveSource("next-oldest", 20, false);
		const newest = saveSource("newest", 30, true);
		database.close();
		database = ApplicationDatabase.open(directory, {
			...playbackPolicy,
			maximumHistoryRecords: 2,
		});
		expect(database.playback.get(oldest.sourceId)).toBeUndefined();
		expect(database.playback.get(nextOldest.sourceId)?.positionMs).toBe(10);

		const latest = saveSource("latest", 40, true);
		expect(database.playback.get(nextOldest.sourceId)).toBeUndefined();
		expect(database.playback.get(newest.sourceId)?.lastViewedAtMs).toBe(30);
		expect(database.playback.get(latest.sourceId)?.lastViewedAtMs).toBe(40);
		const reopened = database.playback.openGeneration(nextOldest.sourceId);
		expect(reopened.lastViewedAtMs).toBeNull();
		expect(database.playback.save({ ...nextOldest, sequence: 2 }).status).toBe(
			"stale",
		);
	});

	it("rejects stale generations/sequences and preserves backward seeks and idempotent retries", () => {
		const source = database.playback.registerSource(identity);
		const row = database.playback.openGeneration(source.id);
		const update = {
			sourceId: source.id,
			generation: row.generation,
			sequence: 1,
			positionMs: 70000,
			durationMs: 100000,
		};
		expect(database.playback.save(update, 10).status).toBe("saved");
		const backward = { ...update, sequence: 2, positionMs: 20000 };
		expect(database.playback.save(backward, 20).status).toBe("saved");
		expect(database.playback.save(update, 30).status).toBe("stale");
		expect(database.playback.save(backward, 40).status).toBe("duplicate");
		expect(database.playback.get(source.id)?.lastViewedAtMs).toBe(20);
		expect(
			database.playback.save({ ...backward, positionMs: 25000 }).status,
		).toBe("stale");
		const zero = { ...backward, sequence: 3, positionMs: 0 };
		expect(database.playback.save(zero, 50).status).toBe("saved");
		const reopened = database.playback.openGeneration(source.id);
		expect(reopened.generation).toBe(row.generation + 1);
		expect(reopened.positionMs).toBe(0);
		expect(reopened.lastViewedAtMs).toBe(50);
		expect(database.playback.save({ ...zero, sequence: 4 }).status).toBe(
			"stale",
		);
	});

	it("filters candidates at the completion ratio, retains unknown duration, and orders within a root", () => {
		const first = database.playback.registerSource(identity);
		const second = database.playback.registerSource({
			...identity,
			fileId: "file_2",
			relativePath: "second.mkv",
		});
		const other = database.playback.registerSource({
			...identity,
			scopeId: resourceRootId("/other"),
		});
		const generations = new Map<string, number>();
		for (const source of [first, second, other]) {
			const row = database.playback.openGeneration(source.id);
			generations.set(source.id, row.generation);
			database.playback.save(
				{
					sourceId: source.id,
					generation: row.generation,
					sequence: 1,
					positionMs: 86999,
					durationMs: 100000,
				},
				source === first ? 10 : 20,
			);
		}
		expect(
			database.playback
				.listHistory([first.rootId], undefined, 0, "continue")
				.map((item) => item.source.id),
		).toEqual([second.id, first.id]);
		expect(
			database.playback
				.listHistory([first.rootId, other.rootId], undefined, 0, "continue")
				.map((item) => item.source.id),
		).toEqual(expect.arrayContaining([first.id, second.id, other.id]));
		expect(database.playback.listHistory([], undefined, 0, "continue")).toEqual(
			[],
		);
		database.playback.save(
			{
				sourceId: second.id,
				generation: generations.get(second.id) ?? 0,
				sequence: 2,
				positionMs: 87000,
				durationMs: 100000,
			},
			30,
		);
		expect(
			database.playback.listHistory([first.rootId], undefined, 0, "continue"),
		).toHaveLength(1);
		database.playback.save(
			{
				sourceId: second.id,
				generation: generations.get(second.id) ?? 0,
				sequence: 3,
				positionMs: 100000,
				durationMs: null,
			},
			40,
		);
		expect(
			database.playback.listHistory([first.rootId], undefined, 0, "continue")[0]
				?.source.id,
		).toBe(second.id);
	});

	it("enforces foreign keys and validates invalid times without altering history", () => {
		expect(() => database.playback.openGeneration("missing")).toThrow();
		const source = database.playback.registerSource(identity);
		const { generation } = database.playback.openGeneration(source.id);
		const update = {
			sourceId: source.id,
			generation,
			sequence: 1,
			positionMs: 10,
			durationMs: 100,
		};
		for (const positionMs of [-1, Number.NaN, Number.POSITIVE_INFINITY, 1.5])
			expect(() => database.playback.save({ ...update, positionMs })).toThrow();
		expect(() =>
			database.playback.save({ ...update, durationMs: 0 }),
		).toThrow();
		expect(database.playback.get(source.id)?.lastSequence).toBe(0);
		database.playback.save({ ...update, positionMs: 200 });
		expect(database.playback.get(source.id)?.positionMs).toBe(100);
		const raw = new Database(join(directory, "anishelf.sqlite"));
		try {
			raw.pragma("foreign_keys = ON");
			expect(() =>
				raw.prepare("DELETE FROM media_sources WHERE id = ?").run(source.id),
			).toThrow();
			expect(() =>
				raw
					.prepare(
						"UPDATE playback_progress SET position_ms = -1 WHERE source_id = ?",
					)
					.run(source.id),
			).toThrow();
		} finally {
			raw.close();
		}
	});

	it("preserves a corrupt database instead of replacing it", async () => {
		const brokenDirectory = join(directory, "broken");
		await import("node:fs/promises").then(({ mkdir }) =>
			mkdir(brokenDirectory),
		);
		const path = join(brokenDirectory, "anishelf.sqlite");
		const content = Buffer.from("not a sqlite database");
		await writeFile(path, content);
		expect(() => ApplicationDatabase.open(brokenDirectory)).toThrow();
		expect(await readFile(path)).toEqual(content);
	});
});

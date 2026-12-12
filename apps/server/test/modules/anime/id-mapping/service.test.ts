import pino from "pino";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ApplicationDatabase } from "../../../../src/app/bootstrap/database.js";
import { IdMappingResolver } from "../../../../src/modules/anime/external-works/id-mapping/application/resolver.js";
import { IdMappingSyncService } from "../../../../src/modules/anime/external-works/id-mapping/application/sync.js";
import {
	parseAniBridgeMappings,
	parseBangumiExtLinker,
} from "../../../../src/modules/anime/external-works/id-mapping/domain/parsers.js";

const logger = pino({ level: "silent" });
const databases: ApplicationDatabase[] = [];

function openTestDatabase(): ApplicationDatabase {
	const db = ApplicationDatabase.openMemory();
	databases.push(db);
	return db;
}

afterEach(() => {
	while (databases.length > 0) {
		databases.pop()?.close();
	}
});

describe("IdMappingRepository and IdMappingResolver", () => {
	test("replaces dataset atomically and resolves 1-hop, 2-hop, and conflicted mappings", () => {
		const db = openTestDatabase();
		const resolver = new IdMappingResolver(
			db.idMappings,
			new Set(["mal", "anidb", "anilist", "bangumi"]),
		);

		db.idMappings.replaceDataset(
			{
				datasetId: "anibridge-mappings",
				etag: '"v1"',
				lastModified: null,
				fetchedAt: 1000,
				nextAttemptAt: 2000,
				failures: 0,
				entryCount: 4,
				error: null,
			},
			parseAniBridgeMappings({
				"anilist:154587": {
					"mal:52991": { "1-28": "1-28" },
					"tmdb_show:209867:s1": { "1-28": "1-28" },
				},
			}),
		);

		db.idMappings.replaceDataset(
			{
				datasetId: "bangumi-ext-linker",
				etag: '"b1"',
				lastModified: null,
				fetchedAt: 1000,
				nextAttemptAt: 2000,
				failures: 0,
				entryCount: 4,
				error: null,
			},
			parseBangumiExtLinker([
				{
					bgm_id: "400602",
					mal_id: "52991",
				},
				{
					bgm_id: "500001",
					anilist_id: "111",
				},
			]),
		);

		const direct = resolver.lookup(
			{ provider: "anilist", id: "154587" },
			"mal",
		);
		expect(direct.conflicted).toBe(false);
		expect(direct.candidates).toEqual([
			{
				id: "52991",
				season: null,
				episodeOffset: 0,
				episodeRanges: { "1-28": "1-28" },
				datasets: ["anibridge-mappings"],
				hopCount: 1,
				bridgeProvider: null,
			},
		]);

		const restricted = new IdMappingResolver(db.idMappings, new Set());
		expect(
			restricted.lookup({ provider: "bangumi", id: "400602" }, "anilist")
				.candidates,
		).toEqual([]);
		expect(
			restricted.lookup({ provider: "bangumi", id: "400602" }, "mal")
				.candidates,
		).toHaveLength(1);
		const twoHopAniList = resolver.lookup(
			{ provider: "bangumi", id: "400602" },
			"anilist",
		);
		expect(twoHopAniList.conflicted).toBe(false);
		expect(twoHopAniList.candidates).toMatchObject([
			{
				id: "154587",
				hopCount: 2,
				bridgeProvider: "mal",
				datasets: ["anibridge-mappings"],
			},
		]);

		const threeHopTmdb = resolver.lookup(
			{ provider: "bangumi", id: "400602" },
			"tmdb_show",
		);
		expect(threeHopTmdb.candidates).toMatchObject([
			{
				id: "209867",
				season: 1,
				episodeOffset: 0,
				hopCount: 3,
				bridgeProvider: "mal",
			},
		]);

		// Atomic replacement removes stale edges from the same dataset.
		db.idMappings.replaceDataset(
			{
				datasetId: "bangumi-ext-linker",
				etag: '"b2"',
				lastModified: null,
				fetchedAt: 2000,
				nextAttemptAt: 3000,
				failures: 0,
				entryCount: 4,
				error: null,
			},
			parseBangumiExtLinker([
				{
					bgm_id: "400602",
					anilist_id: "154587",
				},
				{
					bgm_id: "400602",
					anilist_id: "999999",
				},
			]),
		);

		expect(
			resolver.lookup({ provider: "bangumi", id: "500001" }, "anilist")
				.candidates,
		).toEqual([]);

		const conflicted = resolver.lookup(
			{ provider: "bangumi", id: "400602" },
			"anilist",
		);
		expect(conflicted.conflicted).toBe(true);
		expect(conflicted.candidates.map((item) => item.id).sort()).toEqual([
			"154587",
			"999999",
		]);
	});
});

describe("IdMappingSyncService", () => {
	test("handles 200 sync, 304 Not Modified, and preserves cached edges on failure with backoff", async () => {
		const db = openTestDatabase();
		let now = 10_000;
		let mode: "ok" | "not-modified" | "fail" = "ok";

		const fetchMock = vi.fn<typeof fetch>(async () => {
			if (mode === "not-modified") {
				return new Response(null, {
					status: 304,
					headers: { etag: '"etag-1"' },
				});
			}
			if (mode === "fail") {
				return new Response("upstream error", { status: 503 });
			}
			return new Response(
				JSON.stringify([{ bgm_id: "400602", anilist_id: "154587" }]),
				{
					status: 200,
					headers: {
						"content-type": "application/json",
						etag: '"etag-1"',
						"last-modified": "Wed, 01 Jan 2025 00:00:00 GMT",
					},
				},
			);
		});

		const sync = new IdMappingSyncService({
			store: db.idMappings,
			datasets: [
				{
					id: "bangumi-ext-linker",
					url: "https://example.test/anime_map.json",
					parse: (payload) =>
						parseBangumiExtLinker(payload, "bangumi-ext-linker"),
				},
			],
			logger,
			fetch: fetchMock,
			now: () => now,
			refreshIntervalMs: 1000,
			retryBaseMs: 100,
		});

		try {
			await sync.syncNow();
			expect(
				db.idMappings.findEdges("bangumi", "400602", "anilist"),
			).toHaveLength(1);
			expect(db.idMappings.dataset("bangumi-ext-linker")).toMatchObject({
				etag: '"etag-1"',
				failures: 0,
				error: null,
			});

			now += 2000;
			mode = "not-modified";
			await sync.syncNow();
			expect(
				db.idMappings.findEdges("bangumi", "400602", "anilist"),
			).toHaveLength(1);

			now += 2000;
			mode = "fail";
			await sync.syncNow();
			// Existing edges are retained when sync fails.
			expect(
				db.idMappings.findEdges("bangumi", "400602", "anilist"),
			).toHaveLength(1);
			expect(db.idMappings.dataset("bangumi-ext-linker")).toMatchObject({
				failures: 1,
				nextAttemptAt: now + 100,
				error: "HTTP 503",
			});
		} finally {
			await sync.close();
		}
	});
});

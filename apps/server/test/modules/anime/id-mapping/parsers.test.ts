import { describe, expect, test } from "vitest";
import {
	parseAniBridgeMappings,
	parseBangumiExtLinker,
} from "../../../../src/modules/anime/external-works/id-mapping/domain/parsers.js";

describe("parseAniBridgeMappings", () => {
	test("parses v3 descriptors, skips $schema and non-regular anidb scopes, and infers episode offsets", () => {
		const edges = parseAniBridgeMappings({
			$schema:
				"https://raw.githubusercontent.com/anibridge/anibridge-mappings/main/mappings.schema.json",
			"anilist:154587": {
				"mal:52991": { "1-28": "1-28" },
				"anidb:17617:R": { "1-28": "1-28" },
				"anidb:17617:S": { "1-1": "1-1" },
				"tmdb_show:209867:s1": { "1-28": "1-28" },
			},
			"anilist:99999": {
				"tmdb_show:209867:s2": { "1-12": "29-40" },
				"tmdb_movie:12345": {},
			},
		});

		expect(
			edges.find(
				(edge) =>
					edge.sourceProvider === "anilist" &&
					edge.sourceId === "154587" &&
					edge.targetProvider === "mal",
			),
		).toEqual({
			datasetId: "anibridge-mappings",
			sourceProvider: "anilist",
			sourceId: "154587",
			targetProvider: "mal",
			targetId: "52991",
			season: null,
			episodeOffset: 0,
			episodeRanges: { "1-28": "1-28" },
		});

		expect(
			edges.find(
				(edge) =>
					edge.sourceProvider === "mal" &&
					edge.sourceId === "52991" &&
					edge.targetProvider === "anilist",
			)?.targetId,
		).toBe("154587");

		expect(
			edges.find(
				(edge) =>
					edge.sourceProvider === "anilist" &&
					edge.sourceId === "99999" &&
					edge.targetProvider === "tmdb_show",
			),
		).toEqual({
			datasetId: "anibridge-mappings",
			sourceProvider: "anilist",
			sourceId: "99999",
			targetProvider: "tmdb_show",
			targetId: "209867",
			season: 2,
			episodeOffset: 28,
			episodeRanges: { "1-12": "29-40" },
		});

		expect(
			edges.filter((edge) => edge.targetProvider === "anidb"),
		).toHaveLength(1);
	});

	test("throws when payload is not a JSON object", () => {
		expect(() => parseAniBridgeMappings([])).toThrow();
		expect(() => parseAniBridgeMappings("invalid")).toThrow();
	});
});

describe("parseBangumiExtLinker", () => {
	test("parses bidirectional edges and TMDB tv/season/movie formats", () => {
		const edges = parseBangumiExtLinker([
			{
				bgm_id: "400602",
				anilist_id: "154587",
				mal_id: "52991",
				anidb_id: "17617",
				tmdb_id: "tv/209867/season/1",
				tvdb_id: "424536",
				imdb_id: "tt22248376",
			},
			{
				bgm_id: "100",
				tmdb_id: "movie/555",
			},
			{
				bgm_id: "",
				mal_id: "999",
			},
		]);

		expect(
			edges.find(
				(edge) =>
					edge.sourceProvider === "bangumi" &&
					edge.sourceId === "400602" &&
					edge.targetProvider === "anilist",
			)?.targetId,
		).toBe("154587");

		expect(
			edges.find(
				(edge) =>
					edge.sourceProvider === "anilist" &&
					edge.sourceId === "154587" &&
					edge.targetProvider === "bangumi",
			)?.targetId,
		).toBe("400602");

		expect(
			edges.find(
				(edge) =>
					edge.sourceProvider === "bangumi" &&
					edge.sourceId === "400602" &&
					edge.targetProvider === "tmdb_show",
			),
		).toMatchObject({
			targetId: "209867",
			season: 1,
		});

		expect(
			edges.find(
				(edge) =>
					edge.sourceProvider === "bangumi" &&
					edge.sourceId === "100" &&
					edge.targetProvider === "tmdb_movie",
			)?.targetId,
		).toBe("555");
	});

	test("throws when payload is not a JSON array", () => {
		expect(() => parseBangumiExtLinker({})).toThrow();
	});
});

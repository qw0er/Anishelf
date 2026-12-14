import type { IdMappingEdge } from "./model.js";

const ANIBRIDGE_ANIME_PROVIDERS = new Set(["anilist", "mal", "anidb"]);

interface ParsedDescriptor {
	provider: string;
	id: string;
	season: number | null;
	isRegular: boolean;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
	if (typeof value === "number" && Number.isFinite(value)) return String(value);
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	return trimmed ? trimmed : null;
}

function parseDescriptor(raw: string): ParsedDescriptor | null {
	const parts = raw.split(":");
	if (parts.length < 2) return null;
	const rawProvider = parts[0]?.trim();
	const id = parts[1]?.trim();
	const scope = parts[2]?.trim();
	if (!rawProvider || !id) return null;

	if (rawProvider === "anilist" || rawProvider === "mal") {
		return { provider: rawProvider, id, season: null, isRegular: true };
	}
	if (rawProvider === "anidb") {
		if (scope && scope !== "R") {
			return { provider: rawProvider, id, season: null, isRegular: false };
		}
		return { provider: rawProvider, id, season: null, isRegular: true };
	}
	if (rawProvider === "tmdb_show" || rawProvider === "tvdb_show") {
		let season: number | null = null;
		if (scope) {
			const match = /^s(\d+)$/i.exec(scope);
			if (match) season = Number(match[1]);
		}
		return { provider: rawProvider, id, season, isRegular: true };
	}
	if (rawProvider === "tmdb_movie") {
		return { provider: "tmdb_movie", id, season: null, isRegular: true };
	}
	if (rawProvider === "imdb_show" || rawProvider === "imdb_movie") {
		return { provider: "imdb", id, season: null, isRegular: true };
	}
	return null;
}

function parseRangeStart(range: string): number | null {
	const match = /^(\d+)(?:-(\d+))?$/.exec(range.trim());
	if (!match) return null;
	const value = Number(match[1]);
	return Number.isSafeInteger(value) ? value : null;
}

function parseEpisodeRanges(value: unknown): {
	ranges: Record<string, string> | null;
	episodeOffset: number | null;
} {
	if (!isPlainObject(value)) return { ranges: null, episodeOffset: null };
	const entries = Object.entries(value).filter(
		(entry): entry is [string, string] =>
			typeof entry[0] === "string" &&
			entry[0].trim().length > 0 &&
			typeof entry[1] === "string" &&
			entry[1].trim().length > 0,
	);
	if (!entries.length) return { ranges: null, episodeOffset: null };

	const ranges: Record<string, string> = {};
	let inferredOffset: number | null = null;
	let offsetConsistent = true;
	for (const [sourceRange, targetRange] of entries) {
		const src = sourceRange.trim();
		const dst = targetRange.trim();
		ranges[src] = dst;
		const srcStart = parseRangeStart(src);
		const dstStart = parseRangeStart(dst);
		if (srcStart === null || dstStart === null) {
			offsetConsistent = false;
			continue;
		}
		const diff = dstStart - srcStart;
		if (inferredOffset === null) inferredOffset = diff;
		else if (inferredOffset !== diff) offsetConsistent = false;
	}
	return {
		ranges,
		episodeOffset: offsetConsistent ? inferredOffset : null,
	};
}

function edgeKey(edge: IdMappingEdge): string {
	return `${edge.sourceProvider}\0${edge.sourceId}\0${edge.targetProvider}\0${edge.targetId}\0${edge.season ?? ""}\0${edge.episodeOffset ?? ""}`;
}

export function parseAniBridgeMappings(
	raw: unknown,
	datasetId = "anibridge-mappings",
): IdMappingEdge[] {
	if (!isPlainObject(raw)) {
		throw new Error(
			"AniBridge mappings payload must be a JSON object keyed by source descriptor.",
		);
	}
	const deduped = new Map<string, IdMappingEdge>();
	const addEdge = (edge: IdMappingEdge) => {
		const key = edgeKey(edge);
		if (!deduped.has(key)) deduped.set(key, edge);
	};

	for (const [rawSourceKey, targets] of Object.entries(raw)) {
		if (rawSourceKey.startsWith("$") || !isPlainObject(targets)) continue;
		const source = parseDescriptor(rawSourceKey);
		if (!source?.isRegular) continue;

		for (const [rawTargetKey, rangeValue] of Object.entries(targets)) {
			if (rawTargetKey.startsWith("$")) continue;
			const target = parseDescriptor(rawTargetKey);
			if (!target?.isRegular) continue;
			if (source.provider === target.provider && source.id === target.id)
				continue;

			const { ranges, episodeOffset } = parseEpisodeRanges(rangeValue);
			addEdge({
				datasetId,
				sourceProvider: source.provider,
				sourceId: source.id,
				targetProvider: target.provider,
				targetId: target.id,
				season: target.season,
				episodeOffset,
				episodeRanges: ranges,
			});

			const reverseOffset = episodeOffset !== null ? -episodeOffset : null;
			if (ANIBRIDGE_ANIME_PROVIDERS.has(source.provider)) {
				addEdge({
					datasetId,
					sourceProvider: target.provider,
					sourceId: target.id,
					targetProvider: source.provider,
					targetId: source.id,
					season: source.season,
					episodeOffset: reverseOffset,
					episodeRanges: null,
				});
			}
		}
	}

	return [...deduped.values()];
}

function parseBangumiTmdbId(raw: unknown): {
	provider: string;
	id: string;
	season: number | null;
} | null {
	const value = nonEmptyString(raw);
	if (!value) return null;
	const tvSeason = /^tv\/(\d+)\/season\/(\d+)$/i.exec(value);
	if (tvSeason?.[1] && tvSeason[2]) {
		return {
			provider: "tmdb_show",
			id: tvSeason[1],
			season: Number(tvSeason[2]),
		};
	}
	const tvOnly = /^tv\/(\d+)$/i.exec(value);
	if (tvOnly?.[1]) {
		return { provider: "tmdb_show", id: tvOnly[1], season: null };
	}
	const movie = /^movie\/(\d+)$/i.exec(value);
	if (movie?.[1]) {
		return { provider: "tmdb_movie", id: movie[1], season: null };
	}
	return null;
}

export function parseBangumiExtLinker(
	raw: unknown,
	datasetId = "bangumi-ext-linker",
): IdMappingEdge[] {
	if (!Array.isArray(raw)) {
		throw new Error("BangumiExtLinker payload must be a JSON array.");
	}
	const deduped = new Map<string, IdMappingEdge>();
	const addBidirectional = (
		bgmId: string,
		targetProvider: string,
		targetId: string,
		season: number | null,
	) => {
		const forward: IdMappingEdge = {
			datasetId,
			sourceProvider: "bangumi",
			sourceId: bgmId,
			targetProvider,
			targetId,
			season,
			episodeOffset: null,
			episodeRanges: null,
		};
		const reverse: IdMappingEdge = {
			datasetId,
			sourceProvider: targetProvider,
			sourceId: targetId,
			targetProvider: "bangumi",
			targetId: bgmId,
			season: null,
			episodeOffset: null,
			episodeRanges: null,
		};
		for (const edge of [forward, reverse]) {
			const key = edgeKey(edge);
			if (!deduped.has(key)) deduped.set(key, edge);
		}
	};

	for (const item of raw) {
		if (!isPlainObject(item)) continue;
		const bgmId = nonEmptyString(item.bgm_id);
		if (!bgmId) continue;

		const simpleMappings: readonly [string, unknown][] = [
			["anilist", item.anilist_id],
			["mal", item.mal_id],
			["anidb", item.anidb_id],
			["tvdb_show", item.tvdb_id],
			["imdb", item.imdb_id],
		];
		for (const [provider, rawId] of simpleMappings) {
			const id = nonEmptyString(rawId);
			if (id) addBidirectional(bgmId, provider, id, null);
		}

		const tmdb = parseBangumiTmdbId(item.tmdb_id);
		if (tmdb) addBidirectional(bgmId, tmdb.provider, tmdb.id, tmdb.season);
	}

	return [...deduped.values()];
}

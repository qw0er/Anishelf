import PQueue from "p-queue";
import type { Logger } from "pino";
import { type Static, type TSchema, Type } from "typebox";
import { Check } from "typebox/value";
import {
	MetadataError,
	type MetadataFailure,
	type ProviderReference,
	type SourceEpisode,
	type WorkDetails,
	type WorkRelation,
	type WorkSummary,
} from "../../modules/metadata/domain/source-model.js";
import type { MetadataProvider } from "../../modules/metadata/ports.js";

const id = Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
const text = Type.Optional(Type.Union([Type.String(), Type.Null()]));
const count = Type.Optional(Type.Union([id, Type.Null()]));
const named = Type.Object({ name: Type.String({ minLength: 1 }), mal_id: id });
const anime = Type.Object({
	mal_id: id,
	title: Type.String({ minLength: 1 }),
	title_english: text,
	title_japanese: text,
	title_synonyms: Type.Optional(Type.Array(Type.String())),
	type: text,
	status: text,
	season: text,
	year: count,
	episodes: count,
	images: Type.Optional(
		Type.Object({
			jpg: Type.Object({ large_image_url: text, image_url: text }),
		}),
	),
	aired: Type.Optional(Type.Object({ from: text, to: text })),
	synopsis: text,
	source: text,
	score: Type.Optional(
		Type.Union([Type.Number({ minimum: 0, maximum: 10 }), Type.Null()]),
	),
	studios: Type.Optional(Type.Array(named)),
	genres: Type.Optional(Type.Array(named)),
});
const pagination = Type.Object({
	has_next_page: Type.Boolean(),
	current_page: Type.Optional(id),
	items: Type.Optional(Type.Object({ total: Type.Integer() })),
});
const results = Type.Object({ pagination, data: Type.Array(anime) });
const episodes = Type.Object({
	pagination,
	data: Type.Array(
		Type.Object({
			mal_id: id,
			title: text,
			title_japanese: text,
			title_romanji: text,
			aired: text,
		}),
	),
});
const relations = Type.Object({
	data: Type.Array(
		Type.Object({
			relation: Type.String(),
			entry: Type.Array(
				Type.Object({ mal_id: id, name: Type.String(), type: Type.String() }),
			),
		}),
	),
});
function failure(
	code: MetadataFailure["code"] = "invalid-response",
	retryAt: number | null = null,
) {
	return new MetadataError({
		code,
		message: "Jikan metadata request failed.",
		retryAt,
	});
}
function reference(value: number): ProviderReference {
	return { provider: "mal", mediaType: "anime", id: String(value) };
}
function animeId(ref: ProviderReference) {
	if (
		ref.provider !== "mal" ||
		!/^\d+$/.test(ref.id) ||
		!Check(id, Number(ref.id))
	)
		throw failure("invalid-request");
	return ref.id;
}
function date(value?: string | null) {
	const parts = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
	return parts
		? { year: Number(parts[1]), month: Number(parts[2]), day: Number(parts[3]) }
		: null;
}
const statuses = new Map([
	["Finished Airing", "FINISHED"],
	["Currently Airing", "RELEASING"],
	["Not yet aired", "NOT_YET_RELEASED"],
]);
function summary(raw: Static<typeof anime>): WorkSummary {
	const titles: WorkSummary["titles"] = [];
	if (raw.title_japanese)
		titles.push({ kind: "native", language: "ja", value: raw.title_japanese });
	titles.push({ kind: "romaji", language: null, value: raw.title });
	if (raw.title_english)
		titles.push({ kind: "english", language: "en", value: raw.title_english });
	for (const value of raw.title_synonyms ?? [])
		if (value.trim()) titles.push({ kind: "alias", language: null, value });
	return {
		reference: reference(raw.mal_id),
		titles,
		year: raw.year ?? date(raw.aired?.from)?.year ?? null,
		format: raw.type?.toUpperCase() ?? null,
		status: statuses.get(raw.status ?? "") ?? null,
		episodeCount: raw.episodes ?? null,
		nextAiringEpisode: null,
		airingSeason: raw.season?.toUpperCase() ?? null,
		coverUrl:
			raw.images?.jpg.large_image_url ?? raw.images?.jpg.image_url ?? null,
		unavailableFields: ["nextAiringEpisode"],
	};
}
export class JikanProvider implements MetadataProvider {
	readonly capabilities = {
		key: "mal",
		name: "MyAnimeList",
		version: "jikan-v4",
		search: true,
		details: true,
		relations: true,
		airing: false,
		streamingLinks: false,
		canonicalEpisodes: true,
		titleRoles: ["native", "english", "romaji"],
		episodeTitleRoles: ["native", "english", "romaji"],
	} as const;
	private readonly queue = new PQueue({
		concurrency: 1,
		interval: 1100,
		intervalCap: 1,
	});
	private readonly lifetime = new AbortController();
	private retryAt = 0;
	constructor(
		private readonly logger: Logger,
		private readonly base = "https://api.jikan.moe/v4",
	) {}
	async close() {
		this.lifetime.abort();
		await this.queue.onIdle();
	}
	resolveReference(value: string) {
		const match =
			/^(?:https?:\/\/myanimelist\.net\/anime\/)?([1-9]\d*)(?:[/?#].*)?$/.exec(
				value,
			);
		return match && Check(id, Number(match[1]))
			? reference(Number(match[1]))
			: null;
	}
	private async read<T extends TSchema>(
		path: string,
		schema: T,
		caller: AbortSignal,
	): Promise<Static<T>> {
		const signal = AbortSignal.any([caller, this.lifetime.signal]);
		if (this.queue.size >= 60) throw failure("busy");
		return this.queue.add(
			async () => {
				if (this.retryAt > Date.now())
					throw failure("rate-limited", this.retryAt);
				try {
					const res = await fetch(`${this.base}/${path}`, {
						signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
						redirect: "error",
					});
					if (res.status === 429) {
						this.retryAt =
							Date.now() +
							Math.max(60, Number(res.headers.get("retry-after")) || 0) * 1000;
						throw failure("rate-limited", this.retryAt);
					}
					if (res.status === 404) throw failure("not-found");
					if (!res.ok) throw failure("unavailable");
					const json: unknown = await res.json();
					if (!Check(schema, json)) throw failure();
					return json;
				} catch (error) {
					signal.throwIfAborted();
					const err =
						error instanceof MetadataError ? error : failure("unavailable");
					this.logger.warn(
						{ event: "jikan.request_failed", code: err.failure.code },
						"Jikan metadata unavailable.",
					);
					throw err;
				}
			},
			{ signal },
		);
	}
	async search(
		query: string,
		page: number,
		perPage: number,
		signal: AbortSignal,
	) {
		const start = (page - 1) * perPage;
		const limit = Math.min(25, perPage);
		const items: WorkSummary[] = [];
		let hasNextPage = false;
		let total: number | undefined;
		for (let index = Math.floor(start / limit); ; index++) {
			const result = await this.read(
				"anime?" +
					new URLSearchParams({
						q: query,
						page: String(index + 1),
						limit: String(limit),
					}),
				results,
				signal,
			);
			total = result.pagination.items?.total;
			const rows = result.data.slice(Math.max(0, start - index * limit));
			hasNextPage =
				result.pagination.has_next_page || items.length + rows.length > perPage;
			items.push(...rows.slice(0, perPage - items.length).map(summary));
			if (
				!result.pagination.has_next_page ||
				items.length === perPage ||
				!rows.length
			)
				break;
		}
		return {
			data: {
				items,
				page,
				perPage,
				hasNextPage,
				...(total === undefined ? {} : { total }),
			},
		};
	}
	async get(ref: ProviderReference, signal: AbortSignal) {
		const { data: raw } = await this.read(
			`anime/${animeId(ref)}`,
			Type.Object({ data: anime }),
			signal,
		);
		if (String(raw.mal_id) !== ref.id) throw failure();
		const data: WorkDetails = {
			...summary(raw),
			description: raw.synopsis ?? null,
			bannerUrl: null,
			startDate: date(raw.aired?.from),
			endDate: date(raw.aired?.to),
			durationMinutes: null,
			country: null,
			source: raw.source ?? null,
			genres: raw.genres?.map((x) => x.name) ?? [],
			tags: [],
			studios:
				raw.studios?.map((x) => ({ name: x.name, id: String(x.mal_id) })) ?? [],
			averageScore: raw.score ? Math.round(raw.score * 10) : null,
			streamingEpisodes: [],
			episodeCatalog: "available",
			siteUrl: `https://myanimelist.net/anime/${ref.id}`,
			providerUpdatedAt: null,
			unavailableFields: [
				"nextAiringEpisode",
				"bannerUrl",
				"durationMinutes",
				"country",
				"tags",
				"streamingEpisodes",
			],
		};
		return { data };
	}
	async relations(
		ref: ProviderReference,
		page: number,
		perPage: number,
		signal: AbortSignal,
	) {
		const result = await this.read(
			`anime/${animeId(ref)}/relations`,
			relations,
			signal,
		);
		const all: WorkRelation[] = [];
		for (const group of result.data)
			for (const row of group.entry) {
				if (row.type === "anime")
					all.push({
						type: group.relation,
						work: summary({ mal_id: row.mal_id, title: row.name }),
					});
				else if (row.type === "manga")
					all.push({
						type: group.relation,
						external: {
							url: `https://myanimelist.net/manga/${row.mal_id}`,
							titles: [{ value: row.name, kind: "alias", language: null }],
							format: "MANGA",
							year: null,
						},
					});
			}
		return {
			data: {
				page,
				perPage,
				items: all.slice((page - 1) * perPage, page * perPage),
				total: all.length,
				hasNextPage: all.length > page * perPage,
			},
		};
	}
	async episodes(ref: ProviderReference, signal: AbortSignal) {
		const data: SourceEpisode[] = [];
		for (let page = 1; page <= 100; page++) {
			const result = await this.read(
				`anime/${animeId(ref)}/episodes?page=${page}`,
				episodes,
				signal,
			);
			for (const row of result.data) {
				const number = row.mal_id;
				if (number !== data.length + 1) throw failure();
				const titles: SourceEpisode["titles"] = [];
				if (row.title)
					titles.push({ value: row.title, kind: "english", language: "en" });
				if (row.title_japanese)
					titles.push({
						value: row.title_japanese,
						kind: "native",
						language: "ja",
					});
				if (row.title_romanji)
					titles.push({
						value: row.title_romanji,
						kind: "romaji",
						language: null,
					});
				data.push({
					number,
					id: `${ref.id}-${number}`,
					sort: number,
					titles,
					description: null,
					durationSeconds: null,
					airDate: row.aired?.slice(0, 10) ?? null,
				});
			}
			if (!result.pagination.has_next_page) return { data };
			if (!result.data.length) throw failure();
		}
		throw failure();
	}
	airing(): never {
		throw failure("invalid-request");
	}
}

export interface WorkReference {
	id: string;
}
export interface MetadataTitle {
	/** Explicit source-provided role retained when a verified supplemental name is an alias. */
	searchKind?: "romaji" | "english";
	value: string;
	language: string | null;
	kind: "romaji" | "english" | "native" | "alias";
}
export type TitleDisplayPreference =
	| "chinese"
	| "native"
	| "english"
	| "romaji";
/** Select only an explicitly classified nonempty title of the requested type. */
export function preferredWorkTitle(
	titles: readonly MetadataTitle[],
	preference: TitleDisplayPreference,
): string | null {
	return (
		titles
			.find(
				(title) =>
					title.value.trim() &&
					(preference === "chinese"
						? /^zh(?:-|$)/i.test(title.language ?? "")
						: title.kind === preference || title.searchKind === preference),
			)
			?.value.trim() ?? null
	);
}
/** Select a presentation title without changing ordered source evidence. */
export function workTitle(
	titles: readonly MetadataTitle[],
	fallback: string,
	preference: TitleDisplayPreference = "native",
): string {
	return (
		preferredWorkTitle(titles, preference) ??
		preferredWorkTitle(titles, "native") ??
		titles.find((title) => title.value.trim())?.value.trim() ??
		fallback
	);
}

/** Derive aired regular episodes from provider status and the next scheduled episode. */
export function airedEpisodeCount(
	input: Pick<WorkSummary, "status" | "episodeCount" | "nextAiringEpisode">,
	now = Date.now(),
): number | null {
	if (input.status === "NOT_YET_RELEASED") return 0;
	if (input.status === "FINISHED") return input.episodeCount;
	const next = input.nextAiringEpisode;
	if (!next) return null;
	const aired = Math.max(0, next.episode - (next.airingAt > now ? 1 : 0));
	return input.episodeCount === null
		? aired
		: Math.min(aired, input.episodeCount);
}
interface NextAiringEpisode {
	episode: number;
	airingAt: number;
}

export interface WorkSummary {
	/** Read-time presentation; never source identity or matching evidence. */
	displayTitle?: string;
	provider: string;
	/** Unavailable fields, named using the project metadata vocabulary. */
	unavailableFields: string[];
	reference: WorkReference;
	titles: MetadataTitle[];
	year: number | null;
	format: string | null;
	status: string | null;
	episodeCount: number | null;
	nextAiringEpisode: NextAiringEpisode | null;
	/** Calendar season, never a series ordinal. */
	airingSeason: string | null;
	coverUrl: string | null;
}
interface FuzzyDate {
	year: number | null;
	month: number | null;
	day: number | null;
}
export interface WorkDetails extends WorkSummary {
	description: string | null;
	bannerUrl: string | null;
	startDate: FuzzyDate | null;
	endDate: FuzzyDate | null;
	durationMinutes: number | null;
	country: string | null;
	source: string | null;
	genres: string[];
	tags: { name: string; rank: number | null; spoiler: boolean }[];
	studios: { name: string }[];
	averageScore: number | null;
	streamingEpisodes: {
		title: string | null;
		url: string | null;
		site: string | null;
		thumbnail: string | null;
	}[];
	/** External links are not a canonical episode catalog. */
	episodeCatalog: "available" | "unavailable";
}
export interface EpisodeCatalog {
	unavailable: boolean;
	items: {
		number: number;
		title: string | null;
		originalTitle: string | null;
		description: string | null;
		durationSeconds: number | null;
		airDate: string | null;
	}[];
}
export interface Page<T> {
	/** The selected source does not supply this content capability. */
	unavailable?: boolean;
	items: T[];
	page: number;
	perPage: number;
	total?: number;
	hasNextPage: boolean;
}
interface ExternalRelatedWork {
	url: string;
	titles: MetadataTitle[];
	displayTitle?: string;
	format: string;
	year: number | null;
}
export type WorkRelation<T = WorkSummary> =
	| { type: string; work: T }
	| { type: string; external: ExternalRelatedWork };
export interface AiringEpisode {
	id: string;
	episode: number;
	airingAt: number;
}
type MetadataFailureCode =
	| "invalid-request"
	| "not-found"
	| "unavailable"
	| "rate-limited"
	| "invalid-response"
	| "busy"
	| "storage-unavailable";
export interface MetadataFailure {
	code: MetadataFailureCode;
	message: string;
	retryAt: number | null;
}
export class MetadataError extends Error {
	constructor(
		readonly failure: MetadataFailure,
		options?: ErrorOptions,
	) {
		super(failure.message, options);
		this.name = "MetadataError";
	}
}
export interface CachedMetadata<T> {
	snapshotId: string;
	fetchedAt: number;
	stale: boolean;
	refreshing: boolean;
	refreshError: MetadataFailure | null;
	data: T;
}
export interface ReadOptions {
	signal?: AbortSignal;
	refresh?: boolean;
	maximumAgeMs?: number;
	/** Never contact the provider; absent snapshots return not-found. */
	cachedOnly?: boolean;
}
export interface SearchRequest {
	provider?: string;
	query: string;
	page?: number;
	perPage?: number;
}
export interface ArtworkStatus {
	id: string | null;
	status: "ready" | "missing" | "failed";
	failure: MetadataFailure | null;
}
export interface ArtworkAsset {
	/** Content identity; also the strong HTTP validator. */
	id: string;
	bytes: Uint8Array;
	mimeType: string;
}

export type MetadataSnapshot =
	| ({ kind: "search" } & CachedMetadata<Page<WorkSummary>>)
	| ({ kind: "detail" } & CachedMetadata<WorkDetails>)
	| ({ kind: "relations" } & CachedMetadata<Page<WorkRelation>>)
	| ({ kind: "airing" } & CachedMetadata<Page<AiringEpisode>>);

import type { AiringPageReader, AiringRanges } from "./domain/airing.js";

export {
	type AiringPageReader,
	type AiringRanges,
	resolveBroadcasts,
} from "./domain/airing.js";

import type { OfflineCorrespondenceLookup } from "../identity/public.js";
import type { MetadataProvider } from "./ports.js";

export type { MetadataProvider } from "./ports.js";
export interface MetadataRegistration {
	dataDir: string;
	artworkDir?: string;
	artworkDisabled?: boolean;
	providers: MetadataProvider[];
	defaultProvider: string;
	artworkHosts: readonly string[];
	defaultSearchProvider?: () => string;
	titleDisplayPreference?: () => TitleDisplayPreference;
	trackingProviders?: readonly string[];
	offlineMappings?: OfflineCorrespondenceLookup;
	schedules?: ReadonlyMap<string, AiringPageReader>;
}

import type { ExternalWorkReference } from "@anishelf/contracts/references";
import type { IdentityReader } from "../identity/public.js";
import type {
	AiringEpisode,
	ArtworkAsset,
	ArtworkStatus,
	CachedMetadata,
	EpisodeCatalog,
	MetadataSnapshot,
	MetadataTitle,
	Page,
	ReadOptions,
	SearchRequest,
	TitleDisplayPreference,
	WorkDetails,
	WorkReference,
	WorkRelation,
	WorkSummary,
} from "./domain/model.js";

export type {
	MetadataTitle,
	TitleDisplayPreference,
	WorkReference,
} from "./domain/model.js";
export {
	airedEpisodeCount,
	MetadataError,
	workTitle,
} from "./domain/model.js";
export interface MetadataApi {
	episodes(
		reference: WorkReference,
		options?: ReadOptions,
	): Promise<CachedMetadata<EpisodeCatalog>>;
	providers(): {
		key: string;
		name: string;
		metadata: true;
		tracking: boolean;
	}[];
	resolveReference(value: string): WorkReference;
	search(
		request: SearchRequest,
		options?: ReadOptions,
	): Promise<CachedMetadata<Page<WorkSummary>>>;
	get(
		reference: WorkReference,
		options?: ReadOptions,
	): Promise<CachedMetadata<WorkDetails>>;
	relations(
		reference: WorkReference,
		page?: number,
		perPage?: number,
		options?: ReadOptions,
	): Promise<CachedMetadata<Page<WorkRelation>>>;
	airing(
		reference: WorkReference,
		page?: number,
		perPage?: number,
		options?: ReadOptions,
	): Promise<CachedMetadata<Page<AiringEpisode>>>;
	snapshot(snapshotId: string): MetadataSnapshot;
	current(reference: WorkReference): CachedMetadata<WorkDetails> | null;
	/** Catalog owns owner IDs; idempotent pins preserve referenced snapshot versions. */
	retain(snapshotId: string, ownerId: string): void;
	release(snapshotId: string, ownerId: string): void;
	artwork(
		reference: WorkReference,
		kind: "cover" | "banner",
		options?: ReadOptions,
	): Promise<ArtworkStatus>;
	/** Load artwork from a retained snapshot without querying the provider. */
	snapshotArtwork(
		snapshotId: string,
		kind: "cover" | "banner",
	): Promise<ArtworkStatus>;
	readArtwork(id: string): Promise<ArtworkAsset>;
	/** Cached artwork identity for a project work, without a network request. */
	cachedArtworkId(
		reference: WorkReference,
		kind: "cover" | "banner",
	): Promise<string | null>;
}

/** Presentation capability: reads cached evidence and schedules only the requested page. */
export interface MetadataLibraryTitlesApi {
	cached(
		references: readonly ExternalWorkReference[],
	): ReadonlyMap<string, readonly MetadataTitle[]>;
	request(
		references: readonly ExternalWorkReference[],
		preference: TitleDisplayPreference,
	): boolean;
}

interface TargetMetadata {
	resolveExternalReference(
		value: string,
		provider?: string,
	): ExternalWorkReference;
	summary(
		reference: ExternalWorkReference,
		options?: {
			signal?: AbortSignal | undefined;
			cachedOnly?: boolean | undefined;
		},
	): Promise<{
		title: string | null;
		year: number | null;
		format: string | null;
		episodeCount: number | null;
		coverUrl: string | null;
	} | null>;
}

/** Assembly result; ordinary consumers depend on MetadataApi or narrower ports. */
export interface MetadataModule extends MetadataApi {
	readonly identities: IdentityReader;
	readonly ranges: AiringRanges;
	readonly libraryTitles: MetadataLibraryTitlesApi;
	readonly correspondence: import("../identity/public.js").PeerEvidence;
	readonly targetMetadata: TargetMetadata;
	close(): Promise<void>;
}

export type {
	CachedMetadata,
	MetadataFailure,
	WorkDetails,
} from "./domain/model.js";

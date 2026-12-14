import type {
	CatalogQuery,
	LocalWork,
	WorkCard,
} from "../../anime-catalog/public.js";
import type {
	TrackingListSnapshot,
	ViewingStatus,
} from "../../external-works/tracking/public.js";
export interface AnimeLibraryQuery extends Omit<CatalogQuery, "sort"> {
	sort?: "title" | "recent" | "updated" | "unwatched";
	scope?: "local" | "all";
	schedule?: "true";
	scheduleStart?: string;
	scheduleEnd?: string;
	includeTracking?: boolean;
	viewingStatus?: ViewingStatus | "untracked";
}
interface LibraryPlaybackTarget {
	episodeId: string;
	episodeNumber: string;
	versionCount: number;
	fileId: string | null;
	sourceVersion: string | null;
}
export interface LibraryResumeTarget {
	episodeId: string;
	episodeLabel: string;
	episodeNumber: string | null;
	fileId: string;
	sourceVersion: string;
	positionMs: number;
}
export interface LibraryCard {
	broadcasts?: {
		episode: number;
		airingAt: number;
		fetchedAt: number;
		nextPlayback: LibraryPlaybackTarget | null;
	}[];
	airing?: { episode: number; airingAt: number; fetchedAt: number };
	viewingAvailability: "unknown" | "unsupported" | "tracked" | "untracked";
	availableUnwatchedEpisodes?: number | null;
	nextPlayback: LibraryPlaybackTarget | null;
	resumePlayback?: LibraryResumeTarget;
	id: string;
	localWorkId: string | null;
	reference: import("@anishelf/contracts/references").ExternalWorkReference;
	displayTitle: string;
	format: string | null;
	year: number | null;
	episodeCount: number | null;
	airedEpisodeCount: number | null;
	updatedAt: number;
	availableEpisodes: number;
	availableRegularEpisodes: number;
	metadataStale: boolean;
	hasCover: boolean;
	/** Provider artwork URL digest used to pin the poster URL. */
	coverVersion: string | null;
	remoteCoverUrl: string | null;
	viewing: {
		status: ViewingStatus;
		progress: number;
		updatedAt: number | null;
	} | null;
}
export interface LibraryResult {
	scheduleSupported?: boolean;
	scheduleRefreshing?: boolean;
	scheduleFailed?: boolean;
	scheduleFetchedAt?: number;
	titlesRefreshing?: boolean;
	items: LibraryCard[];
	page: number;
	perPage: number;
	total: number;
	hasNextPage: boolean;
	localState: "available" | "unavailable";
	tracking: Omit<TrackingListSnapshot, "entries"> | null;
}
export type LocalIndex = {
	items: (LocalWork & {
		reference: WorkCard["reference"];
		available: boolean;
	})[];
	epoch: number;
};

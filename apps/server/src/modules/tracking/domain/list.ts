import type { TrackingProviderDescriptor } from "./model.js";
import type { ViewingStatus } from "./viewing.js";

export type { ViewingStatus } from "./viewing.js";
export interface TrackingListEntry {
	airingFetchedAt?: number;
	nextAiringEpisode?: { episode: number; airingAt: number };
	id: string;
	mediaId: string;
	progress: number;
	status: ViewingStatus;
	updatedAt: number | null;
	titles: string[];
	titleVariants?: import("../../identity/public.js").IdentityTitle[];
	format: string | null;
	year: number | null;
	episodeCount: number | null;
	coverUrl: string | null;
}
export interface TrackingListCache {
	invalidated?: boolean;
	accountId: string;
	fetchedAt: number;
	entries: TrackingListEntry[];
}
export interface TrackingListSnapshot {
	/** Local reads have no stable fetch timestamp. Advance only on explicit refresh. */
	refreshRevision?: number;
	accountId: string | null;
	generation: string;
	provider: TrackingProviderDescriptor;
	state: "disconnected" | "connected" | "authorization-required";
	fetchedAt: number | null;
	stale: boolean;
	refreshing: boolean;
	error: { code: string; retryAt: number | null } | null;
	entries: TrackingListEntry[];
}
export interface TrackingLease {
	accountId: string;
	generation: string;
	credential: string;
	signal: AbortSignal;
}

export type TrackingProviderFailureCode =
	| "busy"
	| "invalid-request"
	| "not-found"
	| "unavailable"
	| "invalid-response"
	| "remote-changed"
	| "rate-limited"
	| "unauthorized";
/** Provider-neutral, sanitized failure exposed by the Tracking list port. */
export class TrackingProviderError extends Error {
	constructor(
		readonly code: TrackingProviderFailureCode,
		readonly retryAt: number | null,
	) {
		super("Tracking provider request failed.");
		this.name = "TrackingProviderError";
	}
}

export type TrackingMembership = Pick<
	TrackingListEntry,
	"id" | "mediaId" | "progress" | "status" | "updatedAt" | "nextAiringEpisode"
>;
export function membership({
	id,
	mediaId,
	progress,
	status,
	updatedAt,
	nextAiringEpisode,
}: TrackingMembership): TrackingMembership {
	return {
		id,
		mediaId,
		progress,
		status,
		updatedAt,
		...(nextAiringEpisode ? { nextAiringEpisode } : {}),
	};
}
export function fallbackEntry(
	entry: TrackingMembership,
	title?: string | null,
): TrackingListEntry {
	return {
		...entry,
		titles: [title || entry.mediaId],
		format: null,
		year: null,
		episodeCount: null,
		coverUrl: null,
	};
}

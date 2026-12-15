export { bindingProvider, readTrackingEntry } from "./domain/entry.js";
export { isActiveViewing } from "./domain/viewing.js";

import type { TrackingListSnapshot } from "./domain/list.js";
import type { TrackingPreview, TrackingStatus } from "./domain/model.js";
import type {
	TrackingOperation,
	TrackingOperationCommand,
	TrackingUpdate,
} from "./domain/operation.js";

export type {
	TrackingListEntry,
	TrackingListSnapshot,
	ViewingStatus,
} from "./domain/list.js";
export interface TrackingAccountsApi {
	status(): TrackingStatus;
	selectBackend(
		providerKey: string,
		generation: string,
	): Promise<TrackingStatus>;
	preview(
		sessionId: string,
		credential: string,
		providerKey?: string,
	): Promise<TrackingPreview>;
	confirm(
		sessionId: string,
		candidateId: string,
		generation: string,
	): Promise<TrackingStatus>;
	disconnect(generation: string): Promise<TrackingStatus>;
	check(): Promise<TrackingStatus>;
}

export interface TrackingListsApi {
	readList(generation?: string): TrackingListSnapshot;
	assertCurrent(generation: string): void;
	requestRefreshIfStale(snapshot: TrackingListSnapshot): boolean;
	refreshList(generation?: string): Promise<TrackingListSnapshot>;
}

/** Durable manual viewing-state commands, isolated by account and connection. */
export interface TrackingUpdatesApi {
	operations(generation: string): TrackingOperation[];
	replayCommand(
		commandId: string,
		generation: string,
	): TrackingOperation | undefined;
	manualVersion(mediaId: string, generation: string): number;
	update(mediaId: string, input: TrackingUpdate): TrackingOperation;
	retryOperation(
		id: string,
		input: TrackingOperationCommand,
	): TrackingOperation;
	resolveOperation(
		id: string,
		input: TrackingOperationCommand,
		keepRemote: boolean,
	): Promise<TrackingOperation>;
}
export interface TrackingApi
	extends TrackingAccountsApi,
		TrackingListsApi,
		TrackingUpdatesApi {
	/** Confirmed membership only. Does not consult descriptions or admit refresh work. */
	readSnapshot(generation?: string): TrackingListSnapshot;
}

export interface TrackingEpisodeCommand {
	mappingRevision: number;
	expectedTarget?: {
		mediaId: string;
		episode: number;
	};
	commandId: string;
	generation: string;
	revision: number | null;
	fileId: string;
	sourceVersion: string;
	action: "mark" | "keep";
	confirmSkipped?: boolean;
	initialStatus?: import("./domain/list.js").ViewingStatus;
}
export interface TrackingObservationOutcome {
	state: "pending" | "accepted" | "ignored" | "unavailable";
	reason: string;
	operationId?: string;
	revision?: number;
}
export type TrackingEpisodeResolution =
	| {
			state: "resolved";
			target: import("./domain/operation.js").TrackingEpisodeTarget;
	  }
	| {
			state: "unmapped" | "ambiguous" | "unsupported" | "unavailable";
			target: null;
	  };
export interface TrackingViewingApi {
	resolveTarget(
		fileId: string,
		sourceVersion: string,
	): Promise<TrackingEpisodeResolution>;
	target(
		fileId: string,
		sourceVersion: string,
	): Promise<import("./domain/operation.js").TrackingEpisodeTarget | null>;
	mark(input: TrackingEpisodeCommand): Promise<TrackingOperation>;
}

type TrackingBindingMode =
	| "same-provider"
	| "manual"
	| "automatic"
	| "unmapped";

export interface TrackingBindingSummary {
	mode: TrackingBindingMode;
	sourceKey: string;
	targetProvider: string;
	targetMediaId: string | null;
	targetTitle: string | null;
	episodeOffset: number;
}

export interface TrackingBindingRecommendation {
	mediaId: string;
	provider: string;
	id: string;
	title: string | null;
	year: number | null;
	format: string | null;
	episodeCount: number | null;
	coverUrl: string | null;
	episodeOffset: number;
	datasets: string[];
	hopCount: number;
}

export interface TrackingBindingInspection {
	binding: TrackingBindingSummary;
	recommendations: TrackingBindingRecommendation[];
}

export interface TrackingBindingsApi {
	resolveMany(
		keys: readonly string[],
		targetProvider: string,
	): ReadonlyMap<string, TrackingBindingSummary>;
	resolveSync(
		sourceKey: string,
		targetProvider?: string,
	): TrackingBindingSummary;
	resolve(
		sourceKey: string,
		options?: {
			targetProvider?: string | undefined;
			signal?: AbortSignal | undefined;
			timeoutMs?: number | undefined;
		},
	): Promise<TrackingBindingSummary>;
	warm(sourceKeys: readonly string[], targetProvider?: string): void;
	inspect(
		sourceKey: string,
		options?: { signal?: AbortSignal | undefined },
	): Promise<TrackingBindingInspection>;
	save(
		sourceKey: string,
		input: { target: string; episodeOffset?: number | undefined },
		options?: { signal?: AbortSignal | undefined },
	): Promise<TrackingBindingInspection>;
	remove(
		sourceKey: string,
		options?: { signal?: AbortSignal | undefined },
	): Promise<TrackingBindingInspection>;
}

export {
	ExactTrackingTargets,
	resolveTrackingEpisode,
} from "./application/targets.js";
export type {
	TrackingEpisodeTarget,
	TrackingOperation,
	TrackingRemoteState,
} from "./domain/operation.js";
export type {
	TrackingDescriptions,
	TrackingProvider,
	TrackingTargetResolver,
	ViewingCatalog,
} from "./ports.js";

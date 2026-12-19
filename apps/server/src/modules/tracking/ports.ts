import type {
	TrackingLease,
	TrackingListCache,
	TrackingListEntry,
} from "./domain/list.js";
import type {
	TrackingAccount,
	TrackingConnection,
	TrackingStatus,
} from "./domain/model.js";
import type {
	TrackingDesiredState,
	TrackingOperation,
	TrackingRemoteState,
} from "./domain/operation.js";
export interface TrackingOperationStore {
	list(accountId: string): TrackingOperation[];
	save(operation: TrackingOperation): void;
	remove(id: string): void;
	manualVersion(accountId: string, mediaId: string): number;
	command(
		accountId: string,
		commandId: string,
	): { operationId: string; revision: number } | undefined;
	/** Runs the optional synchronous viewing-state write within the same transaction. */
	admit(operation: TrackingOperation, persistViewingState?: () => void): void;
}
export interface LocalTrackingEntry {
	mediaId: string;
	status: TrackingRemoteState["status"];
	progress: number;
	updatedAt: number;
}
export interface LocalTrackingStore {
	list(): TrackingListEntry[];
	get(mediaId: string): LocalTrackingEntry | null;
	save(entry: LocalTrackingEntry, title?: string): void;
}
export interface TrackingProgressInspection {
	state: "matched" | "write" | "confirmation-required";
	baseline: string;
}
export interface TrackingUpdateProvider {
	inspectProgress?(
		lease: TrackingLease,
		mediaId: string,
		remote: TrackingRemoteState | null,
		target: number,
		automatic: boolean,
		signal: AbortSignal,
	): Promise<TrackingProgressInspection | undefined>;
	get(
		lease: TrackingLease,
		mediaId: string,
		signal: AbortSignal,
	): Promise<TrackingRemoteState | null>;
	save(
		lease: TrackingLease,
		mediaId: string,
		entryId: string | null,
		desired: TrackingDesiredState,
		signal: AbortSignal,
		context?: {
			automatic: boolean;
			remote: TrackingRemoteState | null;
			episodeBaseline?: string;
		},
	): Promise<TrackingRemoteState>;
}
export interface TrackingStore {
	get(): TrackingConnection | undefined;
	save(connection: TrackingConnection): void;
}
export interface TrackingCredentials {
	read(connection: TrackingConnection): Promise<string>;
	write(connection: TrackingConnection, credential: string): Promise<void>;
	remove(id: string): Promise<void>;
}
export interface TrackingListStore {
	read(accountId: string): TrackingListCache | undefined;
	replace(cache: TrackingListCache): void;
}
export interface TrackingListAccess {
	status(): TrackingStatus;
	acquire(): Promise<TrackingLease>;
	assertCurrent(generation: string): void;
	authorizationFailed(generation: string): void;
}
export interface TrackingProvider {
	descriptor: import("./domain/model.js").TrackingProviderDescriptor;
	accountProvider: TrackingAccountProvider;
	listProvider: TrackingListProvider;
	updateProvider: TrackingUpdateProvider;
	supportsMovie?(mediaId: string, signal: AbortSignal): Promise<boolean>;
}
export interface TrackingAccountProvider {
	exchange?(credential: string, signal: AbortSignal): Promise<string>;
	refresh?(credential: string, signal: AbortSignal): Promise<string>;
	viewer(credential: string, signal: AbortSignal): Promise<TrackingAccount>;
}
export interface TrackingListProvider {
	read(lease: TrackingLease, signal: AbortSignal): Promise<TrackingListEntry[]>;
}

type TrackingTargetResolution =
	| { state: "resolved"; mediaId: string; episode: number }
	| { state: "unmapped" | "ambiguous" | "unsupported" };
export interface TrackingTargetResolver {
	resolve(
		reference: import("@anishelf/contracts/references").ExternalWorkReference,
		episode: number,
		provider: import("./domain/model.js").TrackingProviderDescriptor,
	): TrackingTargetResolution;
}

export interface TrackingBindingRecord {
	sourceKey: string;
	targetProvider: string;
	targetMediaId: string;
	episodeOffset: number;
	createdAt: number;
	updatedAt: number;
}

export interface TrackingBindingStore {
	forProvider(provider: string): ReadonlyMap<string, TrackingBindingRecord>;
	get(sourceKey: string, targetProvider: string): TrackingBindingRecord | null;
	save(record: TrackingBindingRecord): void;
	remove(sourceKey: string, targetProvider: string): boolean;
}

export interface TrackingCorrespondencePort {
	cachedPeer(
		reference: import("@anishelf/contracts/references").ExternalWorkReference,
		targetProvider: string,
	): import("@anishelf/contracts/references").ExternalWorkReference | null;
	verifyPeer(
		reference: import("@anishelf/contracts/references").ExternalWorkReference,
		targetProvider: string,
		options?: {
			signal?: AbortSignal | undefined;
			timeoutMs?: number | undefined;
		},
	): Promise<
		import("@anishelf/contracts/references").ExternalWorkReference | null
	>;
}

export interface TrackingOfflineCandidatePort {
	lookup(
		source: { provider: string; id: string },
		targetProvider: string,
	): {
		candidates: readonly {
			id: string;
			season: number | null;
			episodeOffset: number | null;
			datasets: readonly string[];
			hopCount: 1 | 2 | 3;
		}[];
		conflicted: boolean;
	};
}

export interface TrackingTargetMetadataPort {
	resolveExternalReference(
		value: string,
		provider?: string,
	): import("@anishelf/contracts/references").ExternalWorkReference;
	summary(
		reference: import("@anishelf/contracts/references").ExternalWorkReference,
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

export interface TrackingDescriptions {
	ingest(entries: TrackingListEntry[], fetchedAt: number): void;
	title(key: string): string | undefined;
	project(entries: TrackingListEntry[], local: boolean): TrackingListEntry[];
}

export interface TrackingPersistence {
	localTracking: LocalTrackingStore;
	tracking: TrackingStore;
	trackingBindings: TrackingBindingStore;
	trackingOperations: TrackingOperationStore;
	trackingLists: TrackingListStore;
}
export interface ViewingCatalog {
	fileReviews(fileIds: string[]): Promise<
		{
			id: string;
			revision: number;
			available: boolean;
			decision: string;
			sourceVersion: string;
			associations: {
				reference?: import("../identity/public.js").WorkReference;
				episodeId: string;
				kind: string;
				number: string;
			}[];
		}[]
	>;
}

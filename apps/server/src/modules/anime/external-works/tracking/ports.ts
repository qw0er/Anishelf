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
	admit(operation: TrackingOperation): void;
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

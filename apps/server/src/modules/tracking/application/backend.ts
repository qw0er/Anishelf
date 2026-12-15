import { trackingScopeId } from "@anishelf/contracts/tracking";
import type { Logger } from "pino";
import { DomainError } from "../../../shared/errors.js";
import type { TrackingListSnapshot } from "../domain/list.js";
import type { TrackingOperation } from "../domain/operation.js";
import type {
	LocalTrackingStore,
	TrackingListAccess,
	TrackingOperationStore,
} from "../ports.js";
import type { TrackingApi } from "../public.js";
import type { TrackingListReader } from "./list-cache.js";

export interface TrackingBackend
	extends Pick<TrackingApi, "readSnapshot" | "refreshList"> {
	admit(operation: TrackingOperation): void;
	acquisitionSnapshot?: TrackingListReader["acquisitionSnapshot"];
}

export function unavailableSnapshot(
	generation: string,
): ReturnType<TrackingListReader["acquisitionSnapshot"]> {
	return {
		accountId: null,
		generation,
		revision: null,
		complete: false,
		refreshAt: null,
		fresh: false,
		refreshAllowed: false,
		retryAt: null,
		entries: [],
	};
}

export class CloudTrackingBackend implements TrackingBackend {
	constructor(
		private readonly lists: TrackingListReader,
		private readonly operations: TrackingOperationStore,
	) {}
	readSnapshot(generation?: string) {
		return this.lists.readSnapshot(generation);
	}
	refreshList(generation?: string) {
		return this.lists.refresh(generation);
	}
	acquisitionSnapshot() {
		return this.lists.acquisitionSnapshot();
	}
	admit(operation: TrackingOperation) {
		this.operations.admit(operation);
	}
}

export class LocalTrackingBackend implements TrackingBackend {
	private refreshRevision = 0;
	constructor(
		private readonly access: TrackingListAccess,
		private readonly entries: LocalTrackingStore,
		private readonly operations: TrackingOperationStore,
		private readonly logger?: Logger,
		private readonly descriptions?: import("../ports.js").TrackingDescriptions,
	) {}
	readSnapshot(generation?: string): TrackingListSnapshot {
		const status = this.access.status();
		this.access.assertCurrent(generation ?? status.generation);
		return {
			provider: status.provider,
			accountId: trackingScopeId(status),
			generation: status.generation,
			state: status.state,
			fetchedAt: Date.now(),
			stale: false,
			refreshing: false,
			error: null,
			refreshRevision: this.refreshRevision,
			entries: this.entries.list(),
		};
	}

	async refreshList(generation?: string) {
		const snapshot = this.readSnapshot(generation);
		this.refreshRevision++;
		return { ...snapshot, refreshRevision: this.refreshRevision };
	}
	admit(operation: TrackingOperation) {
		if (operation.state !== "pending") {
			this.operations.admit(operation);
			return;
		}
		try {
			this.operations.admit(operation, () => {
				const current = this.entries.get(operation.mediaId);
				const baseline = operation.baseline;
				if (
					(current === null) !== (baseline === null) ||
					(current &&
						baseline &&
						(baseline.id !== current.mediaId ||
							baseline.progress !== current.progress ||
							baseline.status !== current.status ||
							baseline.updatedAt !== current.updatedAt))
				) {
					throw new DomainError(
						"TRACKING_CONFLICT",
						"Local viewing state changed. Reload and retry.",
					);
				}
				const status = operation.desired.status ?? current?.status;
				if (!status)
					throw new DomainError(
						"INVALID_REQUEST",
						"Choose an initial viewing status.",
					);
				const progress = operation.desired.progress ?? current?.progress ?? 0;
				this.entries.save(
					{
						mediaId: operation.mediaId,
						status,
						progress,
						updatedAt: operation.updatedAt,
					},
					this.descriptions?.title(operation.mediaId),
				);
				operation.remote = {
					id: operation.mediaId,
					status,
					progress,
					updatedAt: operation.updatedAt,
				};
				operation.state = "succeeded";
			});
		} catch (error) {
			if (error instanceof DomainError) throw error;
			this.logger?.error(
				{
					event: "tracking.local_write_failed",
					mediaId: operation.mediaId,
					err: error,
				},
				"Could not persist local viewing state.",
			);
			throw new DomainError(
				"TRACKING_UNAVAILABLE",
				"Local viewing state could not be saved.",
			);
		}
	}
}

import { and, eq, sql } from "drizzle-orm";
import { LRUCache } from "lru-cache";
import type { Store } from "../../../../../platform/database/store.js";
import type { TrackingOperation } from "../domain/operation.js";
import type { TrackingOperationStore } from "../ports.js";
import { readTrackingOperations, writeTrackingOperations } from "./records.js";
import { trackingIntentVersions, trackingOperations } from "./schema.js";

const commandCachePolicy = { max: 2_000, ttl: 10 * 60_000 };

function commandKey(accountId: string, commandId: string): string {
	return `${accountId}\0${commandId}`;
}

export class TrackingOperationRepository implements TrackingOperationStore {
	private readonly commands = new LRUCache<
		string,
		{ operationId: string; revision: number }
	>(commandCachePolicy);
	constructor(private readonly store: Store) {}
	list(accountId: string): TrackingOperation[] {
		return this.store
			.select()
			.from(trackingOperations)
			.where(eq(trackingOperations.accountId, accountId))
			.all()
			.map((row) => readTrackingOperations(this.store, row));
	}
	manualVersion(accountId: string, mediaId: string): number {
		return (
			this.store
				.select()
				.from(trackingIntentVersions)
				.where(
					and(
						eq(trackingIntentVersions.accountId, accountId),
						eq(trackingIntentVersions.mediaId, mediaId),
					),
				)
				.get()?.manualVersion ?? 0
		);
	}
	command(accountId: string, commandId: string) {
		return this.commands.get(commandKey(accountId, commandId));
	}
	admit(operation: TrackingOperation, persistViewingState?: () => void): void {
		this.store.transaction(
			() => {
				persistViewingState?.();
				this.save(operation);
				if (operation.origin !== "automatic")
					this.store
						.insert(trackingIntentVersions)
						.values({
							accountId: operation.accountId,
							mediaId: operation.mediaId,
							manualVersion: 1,
						})
						.onConflictDoUpdate({
							target: [
								trackingIntentVersions.accountId,
								trackingIntentVersions.mediaId,
							],
							set: {
								manualVersion: sql`${trackingIntentVersions.manualVersion} + 1`,
							},
						})
						.run();
			},
			{ behavior: "immediate" },
		);
		this.commands.set(commandKey(operation.accountId, operation.commandId), {
			operationId: operation.id,
			revision: operation.revision,
		});
	}
	remove(id: string): void {
		this.store
			.delete(trackingOperations)
			.where(eq(trackingOperations.id, id))
			.run();
	}
	save(operation: TrackingOperation): void {
		writeTrackingOperations(this.store, operation);
	}
}

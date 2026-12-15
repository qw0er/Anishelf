import { and, eq } from "drizzle-orm";
import type { Store } from "../../../platform/database/store.js";
import type { TrackingBindingRecord, TrackingBindingStore } from "../ports.js";
import { trackingBindings } from "./schema.js";

export class TrackingBindingRepository implements TrackingBindingStore {
	constructor(private readonly store: Store) {}

	forProvider(provider: string) {
		const rows = this.store
			.select()
			.from(trackingBindings)
			.where(eq(trackingBindings.targetProvider, provider))
			.all();
		return new Map(rows.map((row) => [row.sourceKey, row]));
	}
	get(sourceKey: string, targetProvider: string): TrackingBindingRecord | null {
		const row = this.store
			.select()
			.from(trackingBindings)
			.where(
				and(
					eq(trackingBindings.sourceKey, sourceKey),
					eq(trackingBindings.targetProvider, targetProvider),
				),
			)
			.get();
		if (!row) return null;
		return {
			sourceKey: row.sourceKey,
			targetProvider: row.targetProvider,
			targetMediaId: row.targetMediaId,
			episodeOffset: row.episodeOffset,
			createdAt: row.createdAt,
			updatedAt: row.updatedAt,
		};
	}

	save(record: TrackingBindingRecord): void {
		this.store
			.insert(trackingBindings)
			.values(record)
			.onConflictDoUpdate({
				target: [trackingBindings.sourceKey, trackingBindings.targetProvider],
				set: {
					targetMediaId: record.targetMediaId,
					episodeOffset: record.episodeOffset,
					updatedAt: record.updatedAt,
				},
			})
			.run();
	}

	remove(sourceKey: string, targetProvider: string): boolean {
		const result = this.store
			.delete(trackingBindings)
			.where(
				and(
					eq(trackingBindings.sourceKey, sourceKey),
					eq(trackingBindings.targetProvider, targetProvider),
				),
			)
			.run();
		return result.changes > 0;
	}
}

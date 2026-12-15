import { eq } from "drizzle-orm";
import type { Store } from "../../../platform/database/store.js";
import { fallbackEntry, type TrackingListEntry } from "../domain/list.js";
import type { LocalTrackingEntry, LocalTrackingStore } from "../ports.js";
import { localTrackingEntries } from "./schema.js";

export class LocalTrackingRepository implements LocalTrackingStore {
	constructor(private readonly store: Store) {}

	list(): TrackingListEntry[] {
		return this.store
			.select()
			.from(localTrackingEntries)
			.all()
			.map((row) => {
				const { workKey, title, ...viewing } = row;
				return fallbackEntry(
					{ ...viewing, id: workKey, mediaId: workKey },
					title,
				);
			});
	}

	get(mediaId: string): LocalTrackingEntry | null {
		const row = this.store
			.select()
			.from(localTrackingEntries)
			.where(eq(localTrackingEntries.workKey, mediaId))
			.get();
		return row
			? {
					mediaId,
					status: row.status,
					progress: row.progress,
					updatedAt: row.updatedAt,
				}
			: null;
	}

	save({ mediaId, ...viewing }: LocalTrackingEntry, title?: string): void {
		this.store
			.insert(localTrackingEntries)
			.values({ workKey: mediaId, ...viewing, title })
			.onConflictDoUpdate({
				target: localTrackingEntries.workKey,
				set: { ...viewing, ...(title ? { title } : {}) },
			})
			.run();
	}
}

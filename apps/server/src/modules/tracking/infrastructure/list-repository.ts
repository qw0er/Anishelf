import { eq } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Store } from "../../../platform/database/store.js";
import {
	fallbackEntry,
	membership,
	type TrackingListCache,
	type TrackingMembership,
} from "../domain/list.js";
import type { TrackingListStore } from "../ports.js";

const trackingListSnapshots = sqliteTable("tracking_list_snapshots", {
	accountId: text("account_id").primaryKey().notNull(),
	fetchedAt: integer("fetched_at").notNull(),
	invalidated: integer("invalidated", { mode: "boolean" }).notNull(),
	entries: text("entries", { mode: "json" })
		.$type<TrackingMembership[]>()
		.notNull(),
});

export class TrackingListRepository implements TrackingListStore {
	private readonly memory = new Map<
		string,
		{
			accountId: string;
			fetchedAt: number;
			invalidated: boolean;
			entries: TrackingMembership[];
		}
	>();
	constructor(private readonly cacheStore: Store) {}
	read(accountId: string): TrackingListCache | undefined {
		let snapshot = this.memory.get(accountId);
		if (!snapshot) {
			const row = this.cacheStore
				.select()
				.from(trackingListSnapshots)
				.where(eq(trackingListSnapshots.accountId, accountId))
				.get();
			if (!row) return undefined;
			snapshot = row;
			this.memory.set(accountId, snapshot);
		}
		return {
			...snapshot,
			entries: snapshot.entries.map((entry) => fallbackEntry(entry)),
		};
	}
	replace(cache: TrackingListCache) {
		const ids = new Set(cache.entries.map((entry) => entry.mediaId));
		if (ids.size !== cache.entries.length)
			throw new Error("Duplicate work in tracking list snapshot.");
		const snapshot = {
			fetchedAt: cache.fetchedAt,
			invalidated: cache.invalidated ?? false,
			entries: cache.entries.map(membership),
		};
		this.cacheStore
			.insert(trackingListSnapshots)
			.values({ accountId: cache.accountId, ...snapshot })
			.onConflictDoUpdate({
				target: trackingListSnapshots.accountId,
				set: snapshot,
			})
			.run();
		this.memory.set(cache.accountId, {
			accountId: cache.accountId,
			...snapshot,
		});
	}
}

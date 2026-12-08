import { workReference } from "@anishelf/contracts/references";
import { eq, inArray } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Store } from "../../../../../platform/database/store.js";
import { metadataWorks, saveWorkSummary } from "../../metadata/persistence.js";
import type { TrackingListCache, TrackingListEntry } from "../domain/list.js";
import type { TrackingListStore } from "../ports.js";

type AccountMembership = Pick<
	TrackingListEntry,
	"id" | "mediaId" | "progress" | "status" | "updatedAt"
>;

const trackingListSnapshots = sqliteTable("tracking_list_snapshots", {
	accountId: text("account_id").primaryKey().notNull(),
	fetchedAt: integer("fetched_at").notNull(),
	invalidated: integer("invalidated", { mode: "boolean" }).notNull(),
	entries: text("entries", { mode: "json" })
		.$type<AccountMembership[]>()
		.notNull(),
});

export class TrackingListRepository implements TrackingListStore {
	constructor(
		private readonly store: Store,
		private readonly cacheStore: Store,
	) {}

	read(accountId: string): TrackingListCache | undefined {
		const snapshot = this.cacheStore
			.select()
			.from(trackingListSnapshots)
			.where(eq(trackingListSnapshots.accountId, accountId))
			.get();
		if (!snapshot) return undefined;
		const summaries = new Map<string, typeof metadataWorks.$inferSelect>();
		for (let offset = 0; offset < snapshot.entries.length; offset += 200) {
			const entries = snapshot.entries.slice(offset, offset + 200);
			for (const work of this.store
				.select()
				.from(metadataWorks)
				.where(
					inArray(
						metadataWorks.key,
						entries.map(({ mediaId }) => mediaId),
					),
				)
				.all())
				summaries.set(work.key, work);
		}
		const entries: TrackingListEntry[] = [];
		for (const entry of snapshot.entries) {
			const work = summaries.get(entry.mediaId);
			if (!work) continue;
			entries.push({
				...entry,
				titleVariants: work.titles,
				titles: work.titles
					.toSorted(
						(a, b) => Number(b.kind === "native") - Number(a.kind === "native"),
					)
					.map(({ value }) => value),
				format: work.format,
				year: work.year,
				episodeCount: work.episodeCount,
				coverUrl: work.coverUrl,
			});
		}
		return { ...snapshot, entries };
	}

	replace(cache: TrackingListCache) {
		const ids = new Set(cache.entries.map((entry) => entry.mediaId));
		if (ids.size !== cache.entries.length)
			throw new Error("Duplicate work in tracking list snapshot.");
		this.store.transaction((store) => {
			for (const entry of cache.entries) {
				const titles =
					entry.titleVariants ??
					entry.titles.map((value) => ({
						value,
						language: null,
						kind: "native" as const,
					}));
				saveWorkSummary(
					store,
					{
						reference: workReference(entry.mediaId),
						titles,
						format: entry.format,
						year: entry.year,
						episodeCount: entry.episodeCount,
						coverUrl: entry.coverUrl,
						status: null,
						nextAiringEpisode: null,
					},
					cache.fetchedAt,
				);
			}
		});
		// Commit summaries before publishing memberships that may refer to them.
		const snapshot = {
			fetchedAt: cache.fetchedAt,
			invalidated: cache.invalidated ?? false,
			entries: cache.entries.map(
				({ id, mediaId, progress, status, updatedAt }) => ({
					id,
					mediaId,
					progress,
					status,
					updatedAt,
				}),
			),
		};
		this.cacheStore
			.insert(trackingListSnapshots)
			.values({ accountId: cache.accountId, ...snapshot })
			.onConflictDoUpdate({
				target: trackingListSnapshots.accountId,
				set: snapshot,
			})
			.run();
	}
}

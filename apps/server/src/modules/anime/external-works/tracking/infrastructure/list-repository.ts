import { workReference } from "@anishelf/contracts/references";
import { eq } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Store } from "../../../../../platform/database/store.js";
import type { TrackingListCache, TrackingListEntry } from "../domain/list.js";
import type { TrackingListStore, TrackingSummaryIndex } from "../ports.js";

type AccountMembership = Pick<
	TrackingListEntry,
	"id" | "mediaId" | "progress" | "status" | "updatedAt" | "nextAiringEpisode"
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
	private readonly memory = new Map<
		string,
		{
			accountId: string;
			fetchedAt: number;
			invalidated: boolean;
			entries: AccountMembership[];
		}
	>();
	constructor(
		private readonly cacheStore: Store,
		private readonly metadataWorks: Pick<
			TrackingSummaryIndex,
			"readMany" | "ingest"
		>,
	) {}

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
		const entries: TrackingListEntry[] = [];
		const summaries = this.metadataWorks.readMany(
			snapshot.entries.map((entry) => entry.mediaId),
		);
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
		this.metadataWorks.ingest(
			cache.entries.map((entry) => ({
				reference: workReference(entry.mediaId),
				titles:
					entry.titleVariants ??
					entry.titles.map((value) => ({
						value,
						language: null,
						kind: "native" as const,
					})),
				format: entry.format,
				year: entry.year,
				episodeCount: entry.episodeCount,
				coverUrl: entry.coverUrl,
				status: null,
				nextAiringEpisode: entry.nextAiringEpisode ?? null,
			})),
			cache.fetchedAt,
		);
		// Commit summaries before publishing memberships that may refer to them.
		const snapshot = {
			fetchedAt: cache.fetchedAt,
			invalidated: cache.invalidated ?? false,
			entries: cache.entries.map(
				({ id, mediaId, progress, status, updatedAt, nextAiringEpisode }) => ({
					...(nextAiringEpisode ? { nextAiringEpisode } : {}),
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
		this.memory.set(cache.accountId, {
			accountId: cache.accountId,
			...snapshot,
		});
	}
}

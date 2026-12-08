import { asc, eq } from "drizzle-orm";
import type { Store } from "../../../../platform/database/store.js";
import type { FeedRecord } from "../domain/model.js";
import * as cacheSchema from "./cache-schema.js";
import * as mainSchema from "./schema.js";

export function readAcquisitionFeeds(
	cacheStore: Store,
	row: typeof cacheSchema.acquisitionFeeds.$inferSelect,
): FeedRecord {
	return {
		revision: row.revision,
		id: row.id,
		url: row.url,
		etag: row.etag,
		lastModified: row.lastModified,
		checkedAt: row.checkedAt,
		nextAttemptAt: row.nextAttemptAt,
		failures: row.failures,
		error: row.error,
		entries: cacheStore
			.select()
			.from(cacheSchema.acquisitionFeedsEntries)
			.where(eq(cacheSchema.acquisitionFeedsEntries.parentId, row.id))
			.orderBy(asc(cacheSchema.acquisitionFeedsEntries.ordinalIndex))
			.all()
			.map((child) => ({
				id: child.id,
				observationId: child.observationId,
				seeders: child.seeders,
				seedersObservedAt: child.seedersObservedAt,
				title: child.title,
				publishedAt: child.publishedAt,
				downloadUrl: child.downloadUrl,
				hash: child.hash,
			})),
	} as FeedRecord;
}

export function writeAcquisitionFeeds(
	cacheStore: Store,
	mainStore: Store,
	value: FeedRecord,
): void {
	mainStore
		.insert(mainSchema.acquisitionSources)
		.values({
			id: value.id,
			binding: { kind: "rss", url: value.url },
			enabled: false,
			failures: 0,
		})
		.onConflictDoNothing()
		.run();
	cacheStore.transaction((store) => {
		const row0 = {
			revision: value?.revision,
			id: value?.id,
			url: value?.url,
			etag: value?.etag ?? null,
			lastModified: value?.lastModified ?? null,
			checkedAt: value?.checkedAt ?? null,
			nextAttemptAt: value?.nextAttemptAt,
			failures: value?.failures,
			error: value?.error ?? null,
		};
		store
			.insert(cacheSchema.acquisitionFeeds)
			.values(row0)
			.onConflictDoUpdate({
				target: cacheSchema.acquisitionFeeds.id,
				set: row0,
			})
			.run();
		store
			.delete(cacheSchema.acquisitionFeedsEntries)
			.where(eq(cacheSchema.acquisitionFeedsEntries.parentId, value.id))
			.run();
		for (const [index1, item1] of (value?.entries ?? []).entries()) {
			const parent1 = value.id;
			const id1 = `${parent1}/${index1}`;
			const row1 = {
				rowId: id1,
				parentId: parent1,
				ordinalIndex: index1,
				id: item1?.id,
				observationId: item1?.observationId,
				seeders: item1.seeders ?? null,
				seedersObservedAt: item1.seedersObservedAt ?? null,
				title: item1?.title,
				publishedAt: item1?.publishedAt ?? null,
				downloadUrl: item1?.downloadUrl ?? null,
				hash: item1?.hash ?? null,
			};
			store.insert(cacheSchema.acquisitionFeedsEntries).values(row1).run();
		}
	});
}

import { desc, eq, sql } from "drizzle-orm";
import { LRUCache } from "lru-cache";
import type { Store } from "../../../../platform/database/store.js";
import type { FeedRecord, SourceRecord } from "../domain/model.js";
import type { SourceStore } from "../rss/ports.js";
import {
	acquisitionSourceDownloads,
	acquisitionSourceSnapshots,
	acquisitionFeeds as feeds,
} from "./cache-schema.js";
import { readAcquisitionFeeds, writeAcquisitionFeeds } from "./records.js";
import { acquisitionSources } from "./schema.js";
import type {
	ManagedSource,
	SourceDownload,
	SourceLifecycleStore,
} from "./store.js";

const maxCachedDownloads = 10_000;
const downloadPruneBatch = 128;

export class SourceRepository implements SourceStore, SourceLifecycleStore {
	private readonly downloads = new LRUCache<string, SourceDownload>({
		max: maxCachedDownloads,
	});
	private downloadWritesUntilPrune = downloadPruneBatch;
	constructor(
		private readonly store: Store,
		private readonly cacheStore: Store = store,
	) {}
	clearDownloadCache() {
		this.downloads.clear();
	}
	transaction(operation: () => void) {
		const run = () =>
			this.cacheStore === this.store
				? operation()
				: this.cacheStore.transaction(() => operation(), {
						behavior: "immediate",
					});
		try {
			this.store.transaction(run, { behavior: "immediate" });
		} catch (error) {
			this.downloads.clear();
			throw error;
		}
	}
	download(id: string) {
		const cached = this.downloads.get(id);
		if (cached) return cached;
		const row = this.cacheStore
			.select()
			.from(acquisitionSourceDownloads)
			.where(eq(acquisitionSourceDownloads.id, id))
			.get();
		if (!row) return null;
		this.downloads.set(id, row);
		return row;
	}
	saveDownload(value: SourceDownload) {
		if (this.downloads.has(value.id)) return;
		this.downloads.set(value.id, value);
		this.cacheStore
			.insert(acquisitionSourceDownloads)
			.values(value)
			.onConflictDoNothing()
			.run();
		if (--this.downloadWritesUntilPrune <= 0) {
			const overflow = this.cacheStore
				.select({ rowid: sql<number>`rowid` })
				.from(acquisitionSourceDownloads)
				.orderBy(desc(sql`rowid`))
				.limit(Number.MAX_SAFE_INTEGER)
				.offset(maxCachedDownloads - downloadPruneBatch + 1);
			this.cacheStore
				.delete(acquisitionSourceDownloads)
				.where(sql`rowid IN (${overflow})`)
				.run();
			this.downloadWritesUntilPrune = downloadPruneBatch;
		}
	}
	feed(id: string) {
		const row = this.cacheStore
			.select()
			.from(feeds)
			.where(eq(feeds.id, id))
			.get();
		return row ? readAcquisitionFeeds(this.cacheStore, row) : null;
	}
	private snapshotMap(): Map<string, SourceRecord> {
		return new Map(
			this.cacheStore
				.select()
				.from(acquisitionSourceSnapshots)
				.all()
				.map((row) => [row.id, row.snapshot]),
		);
	}
	source(id: string): ManagedSource | null {
		const row = this.store
			.select()
			.from(acquisitionSources)
			.where(eq(acquisitionSources.id, id))
			.get();
		if (!row) return null;
		const snapshot =
			this.cacheStore
				.select({ snapshot: acquisitionSourceSnapshots.snapshot })
				.from(acquisitionSourceSnapshots)
				.where(eq(acquisitionSourceSnapshots.id, id))
				.get()?.snapshot ?? null;
		return { ...row, snapshot };
	}
	sources(): ManagedSource[] {
		const snapshots = this.snapshotMap();
		return this.store
			.select()
			.from(acquisitionSources)
			.all()
			.map((row) => ({
				...row,
				snapshot: snapshots.get(row.id) ?? null,
			}));
	}
	saveSource(record: ManagedSource) {
		const { snapshot, ...durable } = record;
		this.store
			.insert(acquisitionSources)
			.values(durable)
			.onConflictDoUpdate({ target: acquisitionSources.id, set: durable })
			.run();
		if (snapshot) {
			this.cacheStore
				.insert(acquisitionSourceSnapshots)
				.values({ id: record.id, snapshot })
				.onConflictDoUpdate({
					target: acquisitionSourceSnapshots.id,
					set: { snapshot },
				})
				.run();
		} else {
			this.cacheStore
				.delete(acquisitionSourceSnapshots)
				.where(eq(acquisitionSourceSnapshots.id, record.id))
				.run();
		}
	}
	removeSource(id: string) {
		this.store
			.delete(acquisitionSources)
			.where(eq(acquisitionSources.id, id))
			.run();
		this.cacheStore
			.delete(acquisitionSourceSnapshots)
			.where(eq(acquisitionSourceSnapshots.id, id))
			.run();
	}
	saveFeed(feed: FeedRecord) {
		writeAcquisitionFeeds(this.cacheStore, this.store, feed);
	}
}

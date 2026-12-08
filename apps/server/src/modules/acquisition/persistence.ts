import type { Store } from "../../platform/database/store.js";
import { DownloadRepository } from "./downloads/infrastructure/repository.js";
import {
	type FeedRecord,
	type ManagedSource,
	type SourceDownload,
	type SourceLifecycleStore,
	SourceRepository,
	type SourceStore,
} from "./sources/persistence.js";
import { SubscriptionRepository } from "./subscriptions/infrastructure/repository.js";
import type { SubscriptionStore } from "./subscriptions/ports.js";
import {
	WatchingRepository,
	type WatchingStore,
} from "./watching/persistence.js";

export * from "./downloads/infrastructure/schema.js";
export type { DownloadStore } from "./downloads/public.js";
export * from "./sources/persistence.js";
export { acquisitionSubscriptions } from "./subscriptions/infrastructure/schema.js";
export * from "./subscriptions/persistence.js";
export * from "./watching/persistence.js";

/** Shared-connection facade keeps subscription saves and refresh publication atomic. */
export type AcquisitionStore = SubscriptionStore &
	SourceStore &
	SourceLifecycleStore & { readonly watching: WatchingStore };

export function createAcquisitionPersistence(
	store: Store,
	cache: Store = store,
) {
	return new AcquisitionRepository(store, cache);
}

export function createDownloadPersistence(store: Store) {
	return new DownloadRepository(store);
}

/** Source and Subscription repositories participate in the same admission transaction. */
class AcquisitionRepository
	extends SubscriptionRepository
	implements SourceStore, SourceLifecycleStore
{
	readonly watching: WatchingRepository;
	private readonly sourceRepository: SourceRepository;
	constructor(store: Store, cache: Store) {
		super(store, cache);
		this.watching = new WatchingRepository(store);
		this.sourceRepository = new SourceRepository(store, cache);
	}
	override transaction(operation: () => void) {
		try {
			super.transaction(operation);
		} catch (error) {
			this.sourceRepository.clearDownloadCache();
			throw error;
		}
	}
	download(id: string) {
		return this.sourceRepository.download(id);
	}
	saveDownload(value: SourceDownload) {
		this.sourceRepository.saveDownload(value);
	}
	source(id: string) {
		return this.sourceRepository.source(id);
	}
	sources() {
		return this.sourceRepository.sources();
	}
	saveSource(source: ManagedSource) {
		this.sourceRepository.saveSource(source);
	}
	removeSource(id: string) {
		this.sourceRepository.removeSource(id);
	}
	feed(id: string) {
		return this.sourceRepository.feed(id);
	}
	saveFeed(feed: FeedRecord) {
		this.sourceRepository.saveFeed(feed);
	}
}

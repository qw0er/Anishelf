import type { Store } from "../../platform/database/store.js";
import type { MetadataWorkIndex } from "../metadata/persistence.js";
import type { SourceRegistry } from "../resources/public.js";
import { CatalogRepository } from "./anime-catalog/infrastructure/repository.js";
import type { CatalogStore } from "./anime-catalog/ports.js";

import { TrackingBindingRepository } from "./external-works/tracking/infrastructure/binding-repository.js";
import { TrackingListRepository } from "./external-works/tracking/infrastructure/list-repository.js";
import { LocalTrackingRepository } from "./external-works/tracking/infrastructure/local-repository.js";
import { TrackingOperationRepository } from "./external-works/tracking/infrastructure/operation-repository.js";
import { TrackingRepository } from "./external-works/tracking/infrastructure/repository.js";
import type {
	LocalTrackingStore,
	TrackingBindingStore,
	TrackingListStore,
	TrackingOperationStore,
	TrackingStore,
} from "./external-works/tracking/ports.js";

export {
	catalogAssociations,
	catalogEpisodes,
	catalogMetadataLinks,
	catalogReviews,
	catalogWorks,
} from "./anime-catalog/persistence.js";

export {
	localTrackingEntries,
	trackingBindings,
	trackingConnection,
	trackingIntentVersions,
	trackingOperations,
} from "./external-works/tracking/persistence.js";

export interface AnimePersistence {
	localTracking: LocalTrackingStore;
	tracking: TrackingStore;
	trackingBindings: TrackingBindingStore;
	trackingOperations: TrackingOperationStore;
	trackingLists: TrackingListStore;
	catalog: CatalogStore;
}

export function createAnimePersistence(
	store: Store,
	sources: SourceRegistry,
	cache: Store,
	metadata: MetadataWorkIndex,
): AnimePersistence {
	return {
		localTracking: new LocalTrackingRepository(store, metadata),
		catalog: new CatalogRepository(store, sources, cache, metadata),
		tracking: new TrackingRepository(store),
		trackingBindings: new TrackingBindingRepository(store),
		trackingOperations: new TrackingOperationRepository(store),
		trackingLists: new TrackingListRepository(cache, metadata.summaries),
	};
}

export * from "./anime-catalog/infrastructure/schema.js";
export * from "./external-works/tracking/infrastructure/schema.js";

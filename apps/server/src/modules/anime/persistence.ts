import type { Logger } from "pino";
import type { Store } from "../../platform/database/store.js";
import type { SourceRegistry } from "../resources/public.js";
import { CatalogRepository } from "./anime-catalog/infrastructure/repository.js";
import type { CatalogStore } from "./anime-catalog/ports.js";
import {
	IdMappingRepository,
	type IdMappingStore,
} from "./external-works/id-mapping/create.js";
import { MetadataRepository } from "./external-works/metadata/infrastructure/repository.js";
import type { MetadataStore } from "./external-works/metadata/ports.js";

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
export { metadataReferences } from "./external-works/metadata/persistence.js";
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
	metadata: MetadataStore;
	idMappings: IdMappingStore;
}

export function createAnimePersistence(
	store: Store,
	sources: SourceRegistry,
	cache: Store,
	logger?: Logger,
): AnimePersistence & { metadata: MetadataRepository } {
	const metadata = new MetadataRepository(store, cache, logger);
	return {
		localTracking: new LocalTrackingRepository(store, metadata),
		catalog: new CatalogRepository(store, sources, cache, metadata),
		tracking: new TrackingRepository(store),
		trackingBindings: new TrackingBindingRepository(store),
		trackingOperations: new TrackingOperationRepository(store),
		trackingLists: new TrackingListRepository(cache, metadata),
		metadata,
		idMappings: new IdMappingRepository(cache),
	};
}

export * from "./anime-catalog/infrastructure/schema.js";
export * from "./external-works/tracking/infrastructure/schema.js";

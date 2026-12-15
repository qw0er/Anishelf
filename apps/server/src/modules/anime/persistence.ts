import type { Store } from "../../platform/database/store.js";
import type { MetadataWorkIndex } from "../metadata/persistence.js";
import type { SourceRegistry } from "../resources/public.js";
import { CatalogRepository } from "./anime-catalog/infrastructure/repository.js";
import type { CatalogStore } from "./anime-catalog/ports.js";

export {
	catalogAssociations,
	catalogEpisodes,
	catalogMetadataLinks,
	catalogReviews,
	catalogWorks,
} from "./anime-catalog/persistence.js";

export interface AnimePersistence {
	catalog: CatalogStore;
}

export function createAnimePersistence(
	store: Store,
	sources: SourceRegistry,
	cache: Store,
	metadata: MetadataWorkIndex,
): AnimePersistence {
	return {
		catalog: new CatalogRepository(store, sources, cache, metadata),
	};
}
export * from "./anime-catalog/infrastructure/schema.js";

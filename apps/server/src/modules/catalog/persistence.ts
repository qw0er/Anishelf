import type { Store } from "../../platform/database/store.js";
import type { SourceRegistry } from "../resources/public.js";
import { CatalogRepository } from "./infrastructure/repository.js";
import type { CatalogDescriptions, CatalogStore } from "./ports.js";

export * from "./infrastructure/schema.js";
export function createCatalogPersistence(
	store: Store,
	sources: SourceRegistry,
	cache: Store,
	descriptions: CatalogDescriptions,
): CatalogStore {
	return new CatalogRepository(store, sources, cache, descriptions);
}

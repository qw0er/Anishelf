import { AnimeCatalogApplication } from "./application/catalog.js";
import type { CatalogOptions } from "./ports.js";
export function createCatalogModule(options: CatalogOptions) {
	return new AnimeCatalogApplication(options);
}

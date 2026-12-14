import type { Store } from "../../platform/database/store.js";
import { ReferenceRepository } from "./infrastructure/repository.js";

export { metadataReferences } from "./infrastructure/schema.js";
export function createReferenceStore(store: Store) {
	return new ReferenceRepository(store);
}

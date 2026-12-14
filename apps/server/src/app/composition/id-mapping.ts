import { IdMappingRepository } from "../../integrations/id-mapping/infrastructure/repository.js";
import type { Store } from "../../platform/database/store.js";
export function createMappingStore(cache: Store) {
	return new IdMappingRepository(cache);
}

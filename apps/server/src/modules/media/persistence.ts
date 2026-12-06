import type { Store } from "../../platform/database/store.js";
import type { SourceRegistry } from "../resources/public.js";
import { InspectionRepository } from "./inspection/infrastructure/repository.js";
import type { InspectionStore } from "./inspection/ports.js";
import { PreparationRepository } from "./preparation/infrastructure/repository.js";
import type { PreparationStore } from "./preparation/ports.js";

export {
	preparationTasks,
	preparedArtifacts,
} from "./preparation/persistence.js";
export interface MediaPersistence {
	inspections: InspectionStore;
	preparation: PreparationStore;
}
export function createMediaPersistence(
	store: Store,
	sources: SourceRegistry,
	cache: Store = store,
): MediaPersistence {
	return {
		inspections: new InspectionRepository(cache),
		preparation: new PreparationRepository(store, sources),
	};
}

export * from "./preparation/infrastructure/schema.js";

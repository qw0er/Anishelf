import type { Store } from "../../platform/database/store.js";
import { TrackingBindingRepository } from "./infrastructure/binding-repository.js";
import { TrackingListRepository } from "./infrastructure/list-repository.js";
import { LocalTrackingRepository } from "./infrastructure/local-repository.js";
import { TrackingOperationRepository } from "./infrastructure/operation-repository.js";
import { TrackingRepository } from "./infrastructure/repository.js";
import type { TrackingPersistence } from "./ports.js";

export * from "./infrastructure/schema.js";
export type { TrackingPersistence } from "./ports.js";
export function createTrackingPersistence(
	store: Store,
	cache: Store,
): TrackingPersistence {
	return {
		localTracking: new LocalTrackingRepository(store),
		tracking: new TrackingRepository(store),
		trackingBindings: new TrackingBindingRepository(store),
		trackingOperations: new TrackingOperationRepository(store),
		trackingLists: new TrackingListRepository(cache),
	};
}

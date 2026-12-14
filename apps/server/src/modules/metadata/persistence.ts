import type { Logger } from "pino";
import type { Store } from "../../platform/database/store.js";
import type { ProjectLookup } from "../identity/public.js";
import { MetadataRepository } from "./infrastructure/repository.js";

export type { MetadataWorkIndex } from "./infrastructure/repository.js";
export type { MetadataWorkRow } from "./infrastructure/works.js";
export function createMetadataPersistence(
	identities: ProjectLookup,
	cache: Store,
	logger?: Logger,
) {
	return new MetadataRepository(identities, cache, logger);
}

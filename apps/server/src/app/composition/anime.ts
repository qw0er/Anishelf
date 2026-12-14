import type { Logger } from "pino";
import { createAniListSource } from "../../integrations/anilist/create.js";
import { createBangumiSource } from "../../integrations/bangumi/create.js";
import { createMappingAdapter } from "../../integrations/id-mapping/create.js";
import type { IdMappingStore } from "../../integrations/id-mapping/ports.js";
import {
	createIdentityModule,
	createOfflineCandidates,
} from "../../modules/identity/create.js";
import type { ReferenceStore } from "../../modules/identity/public.js";

export function createWorkSources(
	logger: Logger,
	database: { identity: ReferenceStore; idMappings: IdMappingStore },
) {
	return {
		sources: [createAniListSource(logger), createBangumiSource(logger)],
		bindIdentity: createIdentityModule(database.identity, logger),
		createMappings(bridgeProviders: readonly string[], cacheReady?: boolean) {
			const adapter = createMappingAdapter({
				store: database.idMappings,
				logger,
				cacheReady,
			});
			const resolver = createOfflineCandidates(adapter, bridgeProviders);
			return { lookup: resolver.lookup.bind(resolver), close: adapter.close };
		},
	};
}

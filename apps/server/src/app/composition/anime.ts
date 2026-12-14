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
import { createMetadataModule } from "../../modules/metadata/create.js";
import { registerMetadataRoutes } from "../../modules/metadata/http.js";
import type {
	MetadataModule,
	MetadataRegistration,
} from "../../modules/metadata/public.js";
import type { HttpInstance } from "../../transport/instance.js";

export function createWorkSources(
	logger: Logger,
	database: {
		identity: ReferenceStore;
		idMappings: IdMappingStore;
		metadata: Parameters<typeof createMetadataModule>[0]["store"];
	},
) {
	return {
		sources: [createAniListSource(logger), createBangumiSource(logger)],
		async createMetadata(
			options: MetadataRegistration,
		): Promise<MetadataModule & { registerHttp(app: HttpInstance): void }> {
			const metadata = await createMetadataModule({
				...options,
				store: database.metadata,
				logger,
				bindIdentity: createIdentityModule(database.identity, logger),
			});
			return {
				...metadata,
				registerHttp: (app: HttpInstance) =>
					registerMetadataRoutes(app, metadata),
			};
		},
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

import type { Logger } from "pino";
import { createAniListSource } from "../../integrations/anilist/create.js";
import { createBangumiSource } from "../../integrations/bangumi/create.js";
import { createMappingAdapter } from "../../integrations/id-mapping/create.js";
import type { IdMappingStore } from "../../integrations/id-mapping/ports.js";
import { createCatalogModule } from "../../modules/catalog/create.js";
import { registerCatalogRoutes } from "../../modules/catalog/http.js";
import {
	createIdentificationApplication,
	createReleaseAssessment,
} from "../../modules/identification/create.js";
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
import {
	createTrackingImport,
	type TrackingSummaryIndex,
} from "../workflows/tracking-import.js";
import { createExternalWorks } from "./external-works.js";
export function createWorkSources(
	logger: Logger,
	database: import("../../modules/tracking/ports.js").TrackingPersistence & {
		identity: ReferenceStore;
		idMappings: IdMappingStore;
		metadata: Parameters<typeof createMetadataModule>[0]["store"] & {
			summaries: TrackingSummaryIndex;
		};
	},
) {
	return {
		createCatalogModule,
		registerCatalogRoutes,
		createIdentificationApplication,
		createReleaseAssessment,
		createExternalWorks: (
			options: Pick<
				Parameters<typeof createExternalWorks>[0],
				"system" | "cacheReady"
			>,
		) =>
			createExternalWorks({
				...options,
				database,
				logger,
				descriptions: createTrackingImport(database.metadata.summaries, logger),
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
				createMappings(
					bridgeProviders: readonly string[],
					cacheReady?: boolean,
				) {
					const adapter = createMappingAdapter({
						store: database.idMappings,
						logger,
						cacheReady,
					});
					const resolver = createOfflineCandidates(adapter, bridgeProviders);
					return {
						lookup: resolver.lookup.bind(resolver),
						close: adapter.close,
					};
				},
			}),
	};
}

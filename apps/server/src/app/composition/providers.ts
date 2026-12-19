import type { Logger } from "pino";
import { createAniListSource } from "../../integrations/anilist/create.js";
import { createBangumiSource } from "../../integrations/bangumi/create.js";
import { createMappingAdapter } from "../../integrations/id-mapping/create.js";
import { createMalSource } from "../../integrations/myanimelist/create.js";
import type { AnimeCatalogApi } from "../../modules/catalog/public.js";
import {
	createIdentityModule,
	createOfflineCandidates,
} from "../../modules/identity/create.js";
import { createMetadataModule } from "../../modules/metadata/create.js";
import type { SystemApi } from "../../modules/system/public.js";
import {
	createTrackingBindings,
	createTrackingModule,
} from "../../modules/tracking/create.js";
import type { ApplicationDatabase } from "../bootstrap/database.js";
import { createTrackingImport } from "../workflows/tracking-import.js";
import { TrackingViewingCommands } from "../workflows/viewing-completion.js";
import { indexExternalSources } from "./work-source-registry.js";
export async function createWorkProviders(
	options: {
		system: SystemApi;
		logger: Logger;
		cacheReady?: boolean;
		database: Pick<
			ApplicationDatabase,
			| "identity"
			| "metadata"
			| "tracking"
			| "trackingLists"
			| "trackingOperations"
			| "trackingBindings"
			| "localTracking"
			| "idMappings"
		>;
	},
	workers: AsyncDisposableStack,
	resources: AsyncDisposableStack,
) {
	const { system, database, logger } = options;
	const sources = [
		createAniListSource(logger),
		createBangumiSource(logger),
		createMalSource(logger, system.deployment.jikanBaseUrl),
	];
	for (const source of sources) {
		resources.defer(() => source.close());
	}
	const registry = indexExternalSources(
		sources,
		system.snapshot.settings.defaultMetadataProvider,
	);
	const tracking = await createTrackingModule({
		dataDir: system.deployment.dataDir,
		store: database.tracking,
		listStore: database.trackingLists,
		descriptions: createTrackingImport(database.metadata.summaries, logger),
		operationStore: database.trackingOperations,
		localStore: database.localTracking,
		providers: registry.trackingProviders,
		logger,
	});

	workers.defer(() => tracking.close());
	const {
		metadataSources,
		metadataKeys,
		trackingProviders,
		bridgeProviders,
		schedules,
		defaultProvider,
	} = registry;
	const defaultSearchProvider = () =>
		system.snapshot.settings.defaultMetadataProvider ?? defaultProvider;
	logger.info(
		{
			event: "external_sources.registered",
			scheduleKeys: [...schedules.keys()],
			metadataKeys,
			trackingKeys: trackingProviders.map(({ descriptor }) => descriptor.key),
			bridgeProviders,
		},
		"External anime sources registered.",
	);
	const trackingByKey = new Map(
		trackingProviders.map((provider) => [provider.descriptor.key, provider]),
	);

	const adapter = createMappingAdapter({
		store: database.idMappings,
		logger,
		cacheReady: options.cacheReady,
	});
	workers.defer(() => adapter.close());
	const resolver = createOfflineCandidates(adapter, bridgeProviders);
	const idMapping = { lookup: resolver.lookup.bind(resolver) };
	let metadata: Awaited<ReturnType<typeof createMetadataModule>> | undefined;
	try {
		const module = await createMetadataModule({
			store: database.metadata,
			logger,
			bindIdentity: createIdentityModule(database.identity, logger),
			dataDir: system.deployment.dataDir,
			artworkDir: system.deployment.artworkDir,
			artworkDisabled: options.cacheReady === false,
			schedules,
			defaultProvider,
			trackingProviders: [...trackingByKey.keys()],
			providers: metadataSources.map((source) => source.provider),
			artworkHosts: metadataSources.flatMap((source) => source.artworkHosts),
			titleDisplayPreference: () =>
				system.snapshot.settings.titleDisplayPreference ?? "native",
			defaultSearchProvider,
			offlineMappings: idMapping,
		});
		metadata = module;
		resources.defer(() => module.close());
	} catch (err) {
		logger.warn(
			{ event: "metadata.unavailable", err },
			"Metadata cache unavailable; local identification remains usable.",
		);
	}
	const bindings = createTrackingBindings({
		store: database.trackingBindings,
		status: tracking.status,
		accountSignal: tracking.accountSignal,
		correspondence: metadata?.correspondence,
		offlineCandidates: idMapping,
		targetMetadata: metadata?.targetMetadata,
		logger,
	});

	return {
		startMappings: adapter.start,
		metadataKeys,
		defaultSearchProvider,
		createViewing: (catalog: Pick<AnimeCatalogApi, "fileReviews">) =>
			new TrackingViewingCommands(
				catalog,
				tracking,
				undefined,
				logger,
				metadata?.identities,
				(mediaId, providerKey) => {
					const check = providerKey
						? trackingByKey.get(providerKey)?.supportsMovie
						: undefined;
					return check
						? check(
								mediaId,
								AbortSignal.any([
									tracking.accountSignal(),
									AbortSignal.timeout(30_000),
								]),
							)
						: Promise.resolve(false);
				},
				bindings,
			),
		metadata,
		tracking,
		bindings,
	};
}

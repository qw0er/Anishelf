import type { Logger } from "pino";
import type { SystemApi } from "../../system/public.js";
import type { AnimeCatalogApi } from "../anime-catalog/public.js";
import type { AnimePersistence } from "../persistence.js";
import { createAniListSource } from "./adapters/anilist.js";
import { createBangumiSource } from "./adapters/bangumi.js";
import { createIdMappingModule } from "./id-mapping/create.js";
import { createMetadataModule } from "./metadata/create.js";
import type { MetadataModule } from "./metadata/public.js";
import { type ExternalWorkSource, indexExternalSources } from "./sources.js";
import { TrackingViewingCommands } from "./tracking/application/viewing.js";
import {
	createTrackingBindings,
	createTrackingModule,
} from "./tracking/create.js";

export async function createExternalWorks(options: {
	system: SystemApi;
	database: AnimePersistence;
	logger: Logger;
	cacheReady?: boolean;
}) {
	const { system, database, logger } = options;
	const sources: ExternalWorkSource[] = [
		createAniListSource(logger),
		createBangumiSource(logger),
	];
	let registry: ReturnType<typeof indexExternalSources>;
	try {
		registry = indexExternalSources(
			sources,
			system.snapshot.settings.defaultMetadataProvider,
		);
	} catch (err) {
		await Promise.all(sources.map((source) => source.close()));
		throw err;
	}
	const {
		metadataSources,
		metadataKeys,
		trackingProviders,
		bridgeProviders,
		defaultProvider,
	} = registry;
	const defaultSearchProvider = () =>
		system.snapshot.settings.defaultMetadataProvider ?? defaultProvider;
	logger.info(
		{
			event: "external_sources.registered",
			metadataKeys,
			trackingKeys: trackingProviders.map(({ descriptor }) => descriptor.key),
			bridgeProviders,
		},
		"External anime sources registered.",
	);
	const tracking = await createTrackingModule({
		dataDir: system.deployment.dataDir,
		store: database.tracking,
		listStore: database.trackingLists,
		operationStore: database.trackingOperations,
		localStore: database.localTracking,
		providers: trackingProviders,
		logger,
	});
	const trackingByKey = new Map(
		trackingProviders.map((provider) => [provider.descriptor.key, provider]),
	);
	const idMapping = createIdMappingModule({
		store: database.idMappings,
		bridgeProviders,
		cacheReady: options.cacheReady,
		logger,
	});
	let metadata: MetadataModule | undefined;
	try {
		metadata = await createMetadataModule({
			dataDir: system.deployment.dataDir,
			artworkDir: system.deployment.artworkDir,
			artworkDisabled: options.cacheReady === false,
			store: database.metadata,
			defaultProvider,
			trackingProviders: [...trackingByKey.keys()],
			providers: metadataSources.map((source) => source.provider),
			artworkHosts: metadataSources.flatMap((source) => source.artworkHosts),
			titleDisplayPreference: () =>
				system.snapshot.settings.titleDisplayPreference ?? "native",
			defaultSearchProvider,
			offlineMappings: idMapping,
			logger,
		});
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
		targetMetadata: metadata?.correspondence,
		logger,
	});
	let stopped: Promise<void> | undefined;
	const quiesce = () => (stopped ??= tracking.close());
	return {
		quiesce,
		schedule: {
			supports: (key: string) =>
				sources.some((source) => source.key === key && source.schedule),
			async batch(
				key: string,
				ids: readonly string[],
				start: number,
				end: number,
			) {
				const source = sources.find((source) => source.key === key);
				if (!source?.schedule)
					throw new Error("Schedule provider unavailable.");
				return source.schedule(ids, start, end, tracking.accountSignal());
			},
		},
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
						? check(mediaId, AbortSignal.timeout(30_000))
						: Promise.resolve(false);
				},
				bindings,
			),
		metadata,
		tracking,
		bindings,
		close: async () => {
			await quiesce();
			await idMapping.close();
			await metadata?.close();
			await Promise.all(sources.map((source) => source.close()));
		},
	};
}

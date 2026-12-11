import type { Logger } from "pino";
import type { SystemApi } from "../../system/public.js";
import type { AnimeCatalogApi } from "../anime-catalog/public.js";
import type { AnimePersistence } from "../persistence.js";
import { createAniListSource } from "./adapters/anilist.js";
import { createBangumiSource } from "./adapters/bangumi.js";
import { createIdMappingModule } from "./id-mapping/create.js";
import { createMetadataModule } from "./metadata/create.js";
import type { MetadataModule } from "./metadata/public.js";
import type { ExternalWorkSource } from "./sources.js";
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
	const trackingProviders = sources.flatMap((source) =>
		source.tracking ? [source.tracking] : [],
	);
	const metadataSources = sources.flatMap((source) =>
		source.metadata ? [source.metadata] : [],
	);
	if (!trackingProviders.length)
		throw new Error("At least one tracking source is required.");
	const defaultMetadata = metadataSources[0];
	if (!defaultMetadata)
		throw new Error("At least one metadata source is required.");

	const tracking = await createTrackingModule({
		dataDir: system.deployment.dataDir,
		store: database.tracking,
		listStore: database.trackingLists,
		operationStore: database.trackingOperations,
		providers: trackingProviders,
		logger,
	});
	const trackingByKey = new Map(
		trackingProviders.map((provider) => [provider.descriptor.key, provider]),
	);
	const idMapping = createIdMappingModule({
		store: database.idMappings,
		cacheReady: options.cacheReady,
		logger,
	});
	let metadata: MetadataModule | undefined;
	try {
		const defaultProvider = defaultMetadata.provider.capabilities.key;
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
			defaultSearchProvider: () =>
				system.snapshot.settings.defaultMetadataProvider ?? defaultProvider,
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
		correspondence: metadata?.correspondence,
		offlineCandidates: idMapping,
		targetMetadata: metadata?.correspondence,
		logger,
	});
	let stopped: Promise<void> | undefined;
	const quiesce = () => (stopped ??= tracking.close());
	return {
		quiesce,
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

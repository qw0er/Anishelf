import type { Logger } from "pino";
import type { BindIdentity, OfflineCandidates } from "../../identity/public.js";
import type { SystemApi } from "../../system/public.js";
import type { AnimeCatalogApi } from "../anime-catalog/public.js";
import type { AnimePersistence } from "../persistence.js";
import { createMetadataModule } from "./metadata/create.js";
import type { MetadataModule } from "./metadata/public.js";
import { type ExternalWorkSource, indexExternalSources } from "./sources.js";
import { TrackingViewingCommands } from "./tracking/application/viewing.js";
import {
	createTrackingBindings,
	createTrackingModule,
} from "./tracking/create.js";

export async function createExternalWorks(options: {
	sources: readonly ExternalWorkSource[];
	bindIdentity: BindIdentity;
	createMappings: (
		bridgeProviders: readonly string[],
		cacheReady?: boolean,
	) => OfflineCandidates;
	system: SystemApi;
	database: AnimePersistence;
	logger: Logger;
	cacheReady?: boolean;
}) {
	const { system, database, logger } = options;
	const sources = options.sources;
	let registry: ReturnType<typeof indexExternalSources>;
	let tracking: Awaited<ReturnType<typeof createTrackingModule>>;
	try {
		registry = indexExternalSources(
			sources,
			system.snapshot.settings.defaultMetadataProvider,
		);
		tracking = await createTrackingModule({
			dataDir: system.deployment.dataDir,
			store: database.tracking,
			listStore: database.trackingLists,
			operationStore: database.trackingOperations,
			localStore: database.localTracking,
			providers: registry.trackingProviders,
			logger,
		});
	} catch (err) {
		await Promise.all(sources.map((source) => source.close()));
		throw err;
	}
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
	const idMapping = options.createMappings(bridgeProviders, options.cacheReady);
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
			bindIdentity: options.bindIdentity,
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
		targetMetadata: metadata?.targetMetadata,
		logger,
	});
	let stopped: Promise<void> | undefined;
	const quiesce = () => (stopped ??= tracking.close());
	return {
		quiesce,
		schedule: {
			supports: (key: string) => schedules.has(key),
			async batch(
				key: string,
				ids: readonly string[],
				start: number,
				end: number,
			) {
				const schedule = schedules.get(key);
				if (!schedule) throw new Error("Schedule provider unavailable.");
				return schedule(ids, start, end, tracking.accountSignal());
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

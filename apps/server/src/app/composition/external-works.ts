import type { Logger } from "pino";
import {
	type ExternalWorkSource,
	indexExternalSources,
} from "../../modules/anime/create.js";
import type { AnimeApi } from "../../modules/anime/public.js";
import type { OfflineCandidates } from "../../modules/identity/public.js";
import type {
	MetadataModule,
	MetadataRegistration,
} from "../../modules/metadata/public.js";
import type { SystemApi } from "../../modules/system/public.js";
import {
	createTrackingBindings,
	createTrackingModule,
	TrackingViewingCommands,
} from "../../modules/tracking/create.js";
import { registerTrackingHttp } from "../../modules/tracking/http.js";

export async function createExternalWorks(options: {
	sources: readonly ExternalWorkSource[];
	createMetadata: (options: MetadataRegistration) => Promise<
		MetadataModule & {
			registerHttp(
				app: import("../../transport/instance.js").HttpInstance,
			): void;
		}
	>;
	createMappings: (
		bridgeProviders: readonly string[],
		cacheReady?: boolean,
	) => OfflineCandidates;
	descriptions: import("../../modules/tracking/ports.js").TrackingDescriptions;
	system: SystemApi;
	database: import("../../modules/tracking/ports.js").TrackingPersistence;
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
			descriptions: options.descriptions,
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
	let metadata: Awaited<ReturnType<typeof options.createMetadata>> | undefined;
	try {
		metadata = await options.createMetadata({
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
		registerTracking(
			app: import("../../transport/instance.js").HttpInstance,
			viewing?: import("../../modules/tracking/public.js").TrackingViewingApi,
		) {
			registerTrackingHttp(app, {
				tracking,
				trackingBindings: bindings,
				viewing,
			});
		},
		metadataKeys,
		defaultSearchProvider,
		createViewing: (
			catalog: Pick<NonNullable<AnimeApi["catalog"]>, "fileReviews">,
		) =>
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

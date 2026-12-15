import { AnitomyIdentificationParser } from "@anishelf/anime-identification";
import { IdentificationStatusSchema } from "@anishelf/contracts/schemas/anime-catalog";

import { createCatalogModule } from "../../modules/catalog/create.js";
import { registerCatalogRoutes } from "../../modules/catalog/http.js";
import { createReleaseAssessment } from "../../modules/identification/create.js";
import { registerMetadataRoutes } from "../../modules/metadata/http.js";
import type { PlaybackResumeTarget } from "../../modules/playback/public.js";
import type { ResourcesApi } from "../../modules/resources/public.js";
import { registerTrackingHttp } from "../../modules/tracking/http.js";
import { AnimeLibraryQueries } from "../../queries/library/application/library.js";
import { registerAnimeLibraryRoutes } from "../../queries/library/http/library.js";
import { registerScheduleRoutes } from "../../queries/schedule/http.js";
import { ScheduleQueries } from "../../queries/schedule/query.js";
import { AnimeQueries } from "../../queries/work-detail/description.js";
import { registerAnimeDetailRoutes } from "../../queries/work-detail/http.js";
import type { HttpInstance } from "../../transport/instance.js";
import type { ApplicationDatabase } from "../bootstrap/database.js";
import { AcquisitionIngestion } from "../workflows/download-ingestion.js";
import { createIdentificationModule } from "./automatic-identification.js";
import { createIdentificationMetadata } from "./identification-metadata.js";
import { createWorkProviders } from "./providers.js";

export async function createWorkRuntime(
	options: Parameters<typeof createWorkProviders>[0] & {
		resources: ResourcesApi;
		database: Pick<ApplicationDatabase, "catalog">;
		latestResume?: () => Promise<PlaybackResumeTarget | null>;
	},
) {
	const { system, resources: library, database, logger } = options;
	// Until ownership transfers to the server, unwind partial assembly in reverse order.
	await using resources = new AsyncDisposableStack();
	await using workers = new AsyncDisposableStack();
	const providers = await createWorkProviders(options, workers, resources);
	const { metadata, tracking, bindings } = providers;
	const titleDisplayPreference = () =>
		system.snapshot.settings.titleDisplayPreference ?? "native";
	const catalog = metadata
		? createCatalogModule({
				store: database.catalog,
				titleDisplayPreference,
				metadata,
				sources: library.sources,
				logger,
			})
		: undefined;
	if (catalog) {
		resources.defer(() => catalog.close());
		workers.defer(() => catalog.quiesce());
	}
	const projection = {
		catalog,
		lists: tracking,
		bindings,
		titleDisplayPreference,
		logger,
		...(metadata
			? { identities: metadata.identities, titles: metadata.libraryTitles }
			: {}),
	};
	const libraryQueries = new AnimeLibraryQueries({
		...projection,
		...(catalog && options.latestResume
			? { resume: { latest: options.latestResume, source: catalog.source } }
			: {}),
	});
	const schedule = new ScheduleQueries({
		...projection,
		assertRevision: (epoch) => library.sources.assertAccessRevision(epoch),
		...(metadata
			? {
					artwork: metadata,
					airing: metadata.ranges,
					scopeSignal: tracking.accountSignal,
				}
			: {}),
	});
	const identification = createIdentificationModule({
		metadataContext: providers.defaultSearchProvider,
		library,
		sources: library.sources,
		logger,
		...(metadata ? { metadata: createIdentificationMetadata(metadata) } : {}),
		...(catalog
			? {
					onPublication: catalog.publish,
					catalog,
				}
			: {}),
	});
	workers.defer(() => identification.close());
	const assessment = metadata
		? createReleaseAssessment(metadata, catalog, metadata.identities, logger)
		: undefined;
	const queries = new AnimeQueries(
		catalog,
		metadata,
		logger,
		metadata?.identities,
		titleDisplayPreference,
	);
	const viewing = catalog ? providers.createViewing(catalog) : undefined;
	const acquisition = {
		watching: {
			snapshot: tracking.acquisitionSnapshot,
			refresh: async () => {
				await tracking.refreshList();
				return tracking.acquisitionSnapshot();
			},
		},
		...(assessment && catalog && metadata
			? {
					ingestion: new AcquisitionIngestion(
						metadata,
						metadata.identities,
						new AnitomyIdentificationParser(),
						catalog,
						library.sources,
					),
				}
			: {}),
		...(assessment ? { anime: assessment } : {}),
	};
	const unsubscribeDeleted = catalog
		? library.onResourcesDeleted?.(({ scopeId, fileIds }) => {
				catalog.purgeDeletedFiles(scopeId, fileIds);
			})
		: undefined;

	if (unsubscribeDeleted) workers.defer(unsubscribeDeleted);
	const active = workers.move();
	const owned = resources.move();
	let started = false;
	let stopped: Promise<void> | undefined;
	let closed: Promise<void> | undefined;
	const quiesce = () => (stopped ??= active.disposeAsync());
	return {
		acquisition,
		fileReviews: catalog?.fileReviews,
		completionObserver: viewing,
		metadataKeys: providers.metadataKeys,
		start() {
			if (started || stopped) return;
			started = true;
			providers.startMappings();
			tracking.start();
			identification.start();
			logger.info(
				{
					event: "work_runtime.started",
					metadataAvailable: Boolean(metadata),
					catalogAvailable: Boolean(catalog),
				},
				"Work module workers started.",
			);
		},
		registerHttp(
			app: HttpInstance,
			activity: Parameters<typeof registerAnimeDetailRoutes>[2],
		) {
			registerTrackingHttp(app, {
				tracking,
				trackingBindings: bindings,
				viewing,
			});
			registerScheduleRoutes(app, schedule);
			registerAnimeLibraryRoutes(app, libraryQueries, metadata);
			registerAnimeDetailRoutes(
				app,
				{ queries, tracking, trackingBindings: bindings },
				activity,
				logger,
			);
			if (metadata) registerMetadataRoutes(app, metadata);
			if (catalog) registerCatalogRoutes(app, catalog, identification);
			app.get(
				"/api/anime/identification",
				{ schema: { response: { 200: IdentificationStatusSchema } } },
				async (_request, reply) => {
					reply.header("Cache-Control", "no-store");
					return identification.getStatus();
				},
			);
		},
		quiesce,
		close: () =>
			(closed ??= (async () => {
				try {
					await quiesce();
				} finally {
					await owned.disposeAsync();
				}
			})()),
	};
}

import { AnitomyIdentificationParser } from "@anishelf/anime-identification";
import type { Logger } from "pino";
import type { PlaybackResumeTarget } from "../playback/public.js";
import type { ResourcesApi } from "../resources/public.js";
import type { SystemApi } from "../system/public.js";
import { AnimeCatalogApplication } from "./anime-catalog/application/catalog.js";
import { AnimeLibraryQueries } from "./anime-library/application/library.js";
import { createExternalWorks } from "./external-works/create.js";
import { registerAnimeHttp } from "./http.js";
import { createIdentificationMetadata } from "./integration/identification-metadata.js";
import type { AnimePersistence } from "./persistence.js";
import type { AnimeApi } from "./public.js";
import { AnimeQueries } from "./queries.js";
import { AnimeReleaseAssessment } from "./release-assessment/application.js";
import { AcquisitionIngestion } from "./release-assessment/ingestion.js";
import { createIdentificationModule } from "./workflows/create-identification.js";
export async function createAnimeModule(options: {
	sources: Parameters<typeof createExternalWorks>[0]["sources"];
	createMetadata: Parameters<typeof createExternalWorks>[0]["createMetadata"];
	createMappings: Parameters<typeof createExternalWorks>[0]["createMappings"];
	system: SystemApi;
	resources: ResourcesApi;
	database: AnimePersistence;
	logger: Logger;
	cacheReady?: boolean;
	latestResume?: () => Promise<PlaybackResumeTarget | null>;
}) {
	const { system, resources: library, database, logger } = options;
	const externalWorks = await createExternalWorks(options);
	const { metadata, tracking, bindings } = externalWorks;
	const titleDisplayPreference = () =>
		system.snapshot.settings.titleDisplayPreference ?? "native";
	const catalog = metadata
		? new AnimeCatalogApplication({
				store: database.catalog,
				titleDisplayPreference,
				metadata,
				sources: library.sources,
				logger,
			})
		: undefined;
	const libraryQueries = new AnimeLibraryQueries({
		catalog,
		...(catalog && options.latestResume
			? { resume: { latest: options.latestResume, source: catalog.source } }
			: {}),
		lists: tracking,
		...(metadata
			? { airing: metadata.ranges, scopeSignal: tracking.accountSignal }
			: {}),
		bindings,
		titleDisplayPreference,
		logger,
		...(metadata
			? { identities: metadata.identities, titles: metadata.libraryTitles }
			: {}),
	});
	const identification = createIdentificationModule({
		metadataContext: externalWorks.defaultSearchProvider,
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
	const assessment = metadata
		? new AnimeReleaseAssessment(
				new AnitomyIdentificationParser(),
				metadata,
				catalog,
				metadata.identities,
				logger,
			)
		: undefined;
	const api: AnimeApi = {
		acquisitionList: {
			snapshot: tracking.acquisitionSnapshot,
			refresh: async () => {
				await tracking.refreshList();
				return tracking.acquisitionSnapshot();
			},
		},
		queries: new AnimeQueries(
			catalog,
			metadata,
			logger,
			metadata?.identities,
			titleDisplayPreference,
		),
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
		...(assessment ? { acquisition: assessment } : {}),
		tracking,
		trackingBindings: bindings,
		library: libraryQueries,
		metadata,
		catalog: catalog
			? {
					getLocalWorkDetail: catalog.getLocalWorkDetail,
					source: catalog.source,
					review: catalog.review,
					fileReviews: catalog.fileReviews,
					reviews: catalog.reviews,
					preview: catalog.preview,
					confirm: catalog.confirm,
					reject: catalog.reject,
					remove: catalog.remove,
					refresh: catalog.refresh,
				}
			: undefined,
	};
	const unsubscribeDeleted = catalog
		? library.onResourcesDeleted?.(({ scopeId, fileIds }) => {
				catalog.purgeDeletedFiles(scopeId, fileIds);
			})
		: undefined;
	const viewing = catalog ? externalWorks.createViewing(catalog) : undefined;
	let stopped: Promise<void> | undefined;
	let closed: Promise<void> | undefined;
	const quiesce = () =>
		(stopped ??= (async () => {
			unsubscribeDeleted?.();
			await Promise.all([
				identification.close(),
				catalog?.quiesce(),
				externalWorks.quiesce(),
			]);
		})());
	return {
		api,
		metadataKeys: externalWorks.metadataKeys,
		completionObserver: viewing,
		registerHttp: (app: import("../../transport/instance.js").HttpInstance) =>
			registerAnimeHttp(app, {
				metadata,
				catalog,
				identification,
				tracking,
				trackingBindings: bindings,
				viewing,
				library: libraryQueries,
			}),
		quiesce,
		close: () =>
			(closed ??= (async () => {
				await quiesce();
				catalog?.close();
				await externalWorks.close();
			})()),
	};
}

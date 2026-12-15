import { AnitomyIdentificationParser } from "@anishelf/anime-identification";
import type { Logger } from "pino";
import { AnimeLibraryQueries } from "../../queries/library/application/library.js";
import { ScheduleQueries } from "../../queries/schedule/query.js";
import { AnimeQueries } from "../../queries/work-detail/description.js";
import type { HttpInstance } from "../../transport/instance.js";
import type { AnimeCatalogApi, CatalogOptions } from "../catalog/public.js";
import type {
	ReleaseAssessmentApi,
	ReleaseAvailability,
} from "../identification/public.js";
import type { PlaybackResumeTarget } from "../playback/public.js";
import type { ResourcesApi } from "../resources/public.js";
import type { SystemApi } from "../system/public.js";
import type {
	TrackingApi,
	TrackingBindingsApi,
	TrackingObservationOutcome,
	TrackingViewingApi,
} from "../tracking/public.js";
import { registerAnimeHttp } from "./http.js";
import { createIdentificationMetadata } from "./integration/identification-metadata.js";
import type { AnimeApi } from "./public.js";
import { AcquisitionIngestion } from "./release-assessment/ingestion.js";
import { createIdentificationModule } from "./workflows/create-identification.js";

export {
	type ExternalWorkSource,
	indexExternalSources,
} from "./external-works/sources.js";

interface ExternalWorks {
	tracking: TrackingApi & {
		accountSignal(): AbortSignal;
		acquisitionSnapshot: NonNullable<AnimeApi["acquisitionList"]>["snapshot"];
	};
	bindings: TrackingBindingsApi;
	metadata:
		| (import("../metadata/public.js").MetadataModule & {
				registerHttp(app: HttpInstance): void;
		  })
		| undefined;
	metadataKeys: string[];
	defaultSearchProvider(): string;
	createViewing(
		catalog: Pick<NonNullable<AnimeApi["catalog"]>, "fileReviews">,
	): TrackingViewingApi & {
		capture(fileId: string, sourceVersion: string): Promise<string | null>;
		submit(
			context: string,
			observationId: string,
		): Promise<TrackingObservationOutcome>;
	};
	registerTracking(app: HttpInstance, viewing?: TrackingViewingApi): void;
	quiesce(): Promise<void>;
	close(): Promise<void>;
}

export async function createAnimeModule(options: {
	createExternalWorks(options: {
		system: SystemApi;
		cacheReady?: boolean;
	}): Promise<ExternalWorks>;
	system: SystemApi;
	resources: ResourcesApi;
	database: { catalog: CatalogOptions["store"] };
	createCatalogModule(
		options: CatalogOptions,
	): AnimeCatalogApi & { quiesce(): Promise<void> };
	registerCatalogRoutes: Parameters<
		typeof registerAnimeHttp
	>[1]["registerCatalogRoutes"];
	createIdentificationApplication: Parameters<
		typeof createIdentificationModule
	>[0]["createIdentificationApplication"];
	createReleaseAssessment(
		metadata: Pick<import("../metadata/public.js").MetadataApi, "get">,
		availability: ReleaseAvailability | undefined,
		identities: import("../identity/public.js").IdentityReader,
		logger: Logger,
	): ReleaseAssessmentApi;
	logger: Logger;
	cacheReady?: boolean;
	latestResume?: () => Promise<PlaybackResumeTarget | null>;
}) {
	const { system, resources: library, database, logger } = options;
	const externalWorks = await options.createExternalWorks({
		system,
		...(options.cacheReady !== undefined
			? { cacheReady: options.cacheReady }
			: {}),
	});
	const { metadata, tracking, bindings } = externalWorks;
	const titleDisplayPreference = () =>
		system.snapshot.settings.titleDisplayPreference ?? "native";
	const catalog = metadata
		? options.createCatalogModule({
				store: database.catalog,
				titleDisplayPreference,
				metadata,
				sources: library.sources,
				logger,
			})
		: undefined;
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
		createIdentificationApplication: options.createIdentificationApplication,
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
		? options.createReleaseAssessment(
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
		registerHttp: (app: import("../../transport/instance.js").HttpInstance) => {
			externalWorks.registerTracking(app, viewing);
			registerAnimeHttp(app, {
				schedule,
				registerCatalogRoutes: options.registerCatalogRoutes,
				metadata,
				catalog,
				identification,

				library: libraryQueries,
			});
		},
		quiesce,
		close: () =>
			(closed ??= (async () => {
				await quiesce();
				catalog?.close();
				await externalWorks.close();
			})()),
	};
}

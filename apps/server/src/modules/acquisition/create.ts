import { join } from "node:path";
import type { Logger } from "pino";
import { ProfileYamlEditor } from "../../platform/profile-yaml.js";
import { DomainError } from "../../shared/errors.js";
import { freeze } from "../../shared/policy.js";

import { registerProfileYamlRoutes } from "../../transport/profile-yaml.js";
import type { ReleaseAssessmentApi } from "../identification/public.js";
import type { AcquisitionResources } from "../resources/public.js";
import { createDownloadsModule } from "./downloads/application/application.js";
import type { DownloadIngestion, DownloadStore } from "./downloads/public.js";
import { registerAcquisitionHttp } from "./http.js";
import { ManifestPreview } from "./manifest-preview.js";
import type { AcquisitionStore } from "./persistence.js";
import type { AcquisitionApi } from "./public.js";
import type { createSourcesModule } from "./sources/create.js";
import { SubscriptionsApplication } from "./subscriptions/application/application.js";
import {
	acquisitionProfileFingerprint,
	builtinAcquisitionProfiles,
	defaultAcquisitionProfileId,
} from "./subscriptions/domain/profiles.js";
import {
	acquisitionProfilesFilename,
	loadAcquisitionProfiles,
	parseAcquisitionProfiles,
} from "./subscriptions/infrastructure/profiles.js";
import type { TorrentClientsApi } from "./torrent-clients/public.js";
import { WatchingApplication } from "./watching/application/application.js";
import type { WatchingListPort } from "./watching/public.js";

export async function createAcquisitionModule(options: {
	dataDir: string;
	watching?: WatchingListPort;
	logger: Logger;
	torrentClients: {
		api: TorrentClientsApi;

		runtime: { initializeBundled(): Promise<boolean>; close(): Promise<void> };
	};
	sources: Awaited<ReturnType<typeof createSourcesModule>>;
	store: AcquisitionStore;
	downloadStore: DownloadStore;
	resources?: AcquisitionResources;
	ingestion?: DownloadIngestion;
	anime?: ReleaseAssessmentApi;
	now?: () => number;

	defaultAcquisitionProfileId?: () => string | undefined;
	onSettingsChanged?: (listener: () => void) => () => void;
}) {
	let profileCatalog = await loadAcquisitionProfiles(options.dataDir);
	if (profileCatalog.issue)
		options.logger.warn(
			{
				event: "acquisition.profiles_invalid",
				...profileCatalog.issue,
			},
			"Custom acquisition profiles could not be loaded; using built-in profiles.",
		);
	options.logger.info(
		{
			event: "acquisition.profiles_loaded",
			count: profileCatalog.profiles.length,
		},
		"Acquisition profiles loaded.",
	);

	const { torrentClients, sources } = options;
	const subscriptionStore = options.store;
	const manifestPreview = options.anime?.mapReleaseFiles
		? new ManifestPreview(
				torrentClients.api,
				options.anime.mapReleaseFiles.bind(options.anime),
				options.logger,
				options.now,
			)
		: undefined;
	let watching: WatchingApplication | undefined;
	let profileRevision = 0;
	let defaultProfile =
		options.defaultAcquisitionProfileId?.() ?? defaultAcquisitionProfileId;
	const subscriptions = new SubscriptionsApplication({
		onRemoved: (key, subscription) => watching?.manualRemove(key, subscription),
		managedStopReason: (subscription) =>
			watching ? watching.stopReason(subscription) : "authorization_required",
		store: subscriptionStore,
		get profiles() {
			return profileCatalog.profiles;
		},
		get profileIssue() {
			return profileCatalog.issue;
		},
		defaultProfileId: () => options.defaultAcquisitionProfileId?.(),
		defaultProfileRevision: () => String(profileRevision),
		lockedCandidates: options.downloadStore.lockedCandidates.bind(
			options.downloadStore,
		),
		reservedEpisodes: options.downloadStore.reservedEpisodes.bind(
			options.downloadStore,
		),
		reusableSelection: (workKey, hash) => {
			const destination = options.downloadStore.destination();
			const transfer = options.downloadStore.ownedFileSelection(
				hash,
				torrentClients.api.connectionGeneration(),
			);
			return Boolean(
				destination &&
					transfer?.workKey === workKey &&
					transfer.destination.revision === destination.revision,
			);
		},
		downloadTarget: () => {
			const destination = options.downloadStore.destination();
			return destination
				? {
						...destination,
						validated:
							destination.validated &&
							destination.connectionGeneration ===
								torrentClients.api.connectionGeneration(),
					}
				: null;
		},
		anime: options.anime ?? {
			target: async () => {
				throw new DomainError(
					"METADATA_UNAVAILABLE",
					"Subscription metadata is unavailable.",
				);
			},
			assessReleaseTitle: () => {
				throw new DomainError(
					"METADATA_UNAVAILABLE",
					"Subscription metadata is unavailable.",
				);
			},
		},
		sources: sources.api,
		...(manifestPreview ? { manifestPreview } : {}),
		downloads: torrentClients.api.activeTasks,
		logger: options.logger,
		...(options.now ? { now: options.now } : {}),
	});
	watching = new WatchingApplication({
		store: options.store.watching,
		hasCapacity: subscriptions.hasCapacity.bind(subscriptions),
		renewManaged: subscriptions.renewManaged.bind(subscriptions),
		transaction: options.store.transaction.bind(options.store),
		...(options.watching ? { tracking: options.watching } : {}),
		sources: sources.api,
		subscriptions,
		subscription: options.store.subscription.bind(options.store),
		allSubscriptions: options.store.subscriptions.bind(options.store),
		removeManaged: subscriptions.removeManaged.bind(subscriptions),
		admit: subscriptions.saveAtomically.bind(subscriptions),
		target: () => {
			const target = options.downloadStore.destination();
			return target
				? {
						...target,
						validated:
							target.validated &&
							target.connectionGeneration ===
								torrentClients.api.connectionGeneration(),
					}
				: null;
		},
		logger: options.logger,
		...(options.now ? { now: options.now } : {}),
	});
	const profileYaml = new ProfileYamlEditor({
		path: join(options.dataDir, acquisitionProfilesFilename),
		filename: acquisitionProfilesFilename,
		initialContent: "version: 1\nprofiles: []\n",
		parse: (source) =>
			freeze([
				...builtinAcquisitionProfiles,
				...parseAcquisitionProfiles(source),
			]),
		prepareApply: (profiles) => () => {
			const selectedRevision = (catalog: typeof profileCatalog) => {
				const selected = catalog.profiles.find(
					(profile) => profile.id === defaultProfile,
				);
				return selected ? acquisitionProfileFingerprint(selected) : null;
			};
			const previous = selectedRevision(profileCatalog);
			profileCatalog = { profiles };
			if (previous === selectedRevision(profileCatalog)) return;
			profileRevision++;
			try {
				subscriptions.defaultProfileChanged("profile_file_applied");
			} catch (error) {
				options.logger.warn(
					{ event: "acquisition.profile_retry_reset_failed", err: error },
					"Could not reset Watching retry schedules after applying profiles.",
				);
			}
		},
	});
	const downloads =
		options.resources && options.anime && options.ingestion
			? createDownloadsModule({
					store: options.downloadStore,
					selection: subscriptions.selection(),
					sources: sources.api,
					get profiles() {
						return profileCatalog.profiles;
					},
					defaultProfileId: () => options.defaultAcquisitionProfileId?.(),
					resources: options.resources,
					anime: options.anime,
					...(manifestPreview ? { manifestPreview } : {}),
					ingestion: options.ingestion,
					reader: {
						read: sources.api.readContent,
						isCurrent: sources.api.isContentCurrent,
					},
					connectionGeneration: torrentClients.api.connectionGeneration,
					initializeBundled: torrentClients.runtime.initializeBundled,
					withClient: torrentClients.api.withClient,
					logger: options.logger,
					...(options.now ? { now: options.now } : {}),
				})
			: undefined;
	const unsubscribe = options.onSettingsChanged?.(() => {
		const next =
			options.defaultAcquisitionProfileId?.() ?? defaultAcquisitionProfileId;
		if (next === defaultProfile) return;
		defaultProfile = next;
		profileRevision++;
		subscriptions.defaultProfileChanged();
	});
	let started = false;
	const start = () => {
		if (started || closing) return;
		started = true;
		watching?.start();
		subscriptions.start();
		sources.runtime.start(
			() => subscriptions.activeSourceIds(),
			(source) => subscriptions.refreshSource(source.id),
			(source) => subscriptions.sourceNextCheckAt(source),
		);
		downloads?.runtime.start();
	};
	const api: AcquisitionApi = {
		watching,
		sources: sources.api,

		...(downloads ? { downloads: downloads.api } : {}),
		subscriptions: {
			list: subscriptions.list.bind(subscriptions),
			profiles: subscriptions.profiles.bind(subscriptions),
			get: subscriptions.get.bind(subscriptions),
			save: ({ destinationRevision, connectionGeneration, ...input }) =>
				subscriptions.save({
					...input,
					target: { destinationRevision, connectionGeneration },
				}),
			setEnabled: subscriptions.setEnabled.bind(subscriptions),
			remove: subscriptions.remove.bind(subscriptions),
			refresh: subscriptions.refresh.bind(subscriptions),
		},
	};
	let closing: Promise<void> | undefined;
	return {
		start,
		api,
		registerHttp: (app: Parameters<typeof registerAcquisitionHttp>[0]) => {
			registerProfileYamlRoutes(
				app,
				"/api/acquisition/profiles/yaml",
				profileYaml,
			);
			registerAcquisitionHttp(app, api, sources.registerHttp);
		},
		close: () => {
			closing ??= (async () => {
				await using cleanup = new AsyncDisposableStack();
				cleanup.defer(() => torrentClients.runtime.close());
				cleanup.defer(() => watching?.close());
				cleanup.defer(async () => {
					// Abort subscription requests before releasing the source transport they use.
					const pending = subscriptions.close();
					try {
						await sources.runtime.close();
					} finally {
						await pending;
					}
				});
				cleanup.defer(() => downloads?.runtime.close());
				cleanup.defer(() => manifestPreview?.close());
				cleanup.defer(() => watching?.stop());
				cleanup.defer(() => unsubscribe?.());
			})();
			return closing;
		},
	};
}

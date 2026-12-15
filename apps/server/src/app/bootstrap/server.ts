import type { MediaTools } from "@anishelf/media-tools";
import type { Logger } from "pino";

import { createMediaModule } from "../../modules/media/create.js";
import { createPlaybackModule } from "../../modules/playback/create.js";
import type {
	HistoryAnimeInfo,
	PlaybackResumeTarget,
} from "../../modules/playback/public.js";
import { createResourcesModule } from "../../modules/resources/create.js";
import { createAuthenticationModule } from "../../modules/system/create.js";
import { registerSystemHttp } from "../../modules/system/http.js";
import type { SystemApi } from "../../modules/system/public.js";

import { createAcquisitionModule } from "../composition/acquisition.js";
import { createWorkRuntime } from "../composition/work-runtime.js";
import { closeModules } from "../lifecycle.js";
import type { ApplicationDatabase } from "./database.js";
import { createHttpApp } from "./http.js";
export async function createServer(
	system: SystemApi,
	logger: Logger,
	database: ApplicationDatabase,
	tools: MediaTools,
	{
		localDeviceToken,
		cacheReady,
	}: { localDeviceToken: string | undefined; cacheReady: boolean },
) {
	const localOnly = localDeviceToken !== undefined;
	const owners: Parameters<typeof closeModules>[0] = { database };
	try {
		const authentication = await createAuthenticationModule({
			logger,
			dataDir: system.deployment.dataDir,
			store: database.authentication,
			localDeviceToken,
			sources: {
				version: async (id) =>
					(await resources.api.sources.resolveSource(id)).identity
						.sourceVersion,
			},
		});
		const resources = await createResourcesModule({
			system,
			logger,
		});
		owners.resources = resources;
		const media = await createMediaModule({
			system,
			cacheReady,
			resources: resources.api,
			database,
			tools,
			logger,
		});
		owners.media = media;
		const works = await createWorkRuntime({
			system,
			cacheReady,
			resources: resources.api,
			database,
			logger,
			latestResume: (): Promise<PlaybackResumeTarget | null> =>
				playback.api.latestResume(),
		});
		owners.works = works;
		const playback = createPlaybackModule({
			completionObserver: works.completionObserver,
			historyContext: {
				async resolveAnime(fileIds) {
					const result = new Map<string, HistoryAnimeInfo>();
					if (!works.fileReviews) return result;
					const unique = [...new Set(fileIds)];
					for (let i = 0; i < unique.length; i += 100) {
						const reviews = await works.fileReviews(unique.slice(i, i + 100));
						for (const review of reviews) {
							const association = review.associations[0];
							if (!association) continue;
							result.set(review.fileId, {
								workId: association.workId,
								workTitle: association.workTitle,
								coverUrl: `/api/catalog/works/${encodeURIComponent(association.workId)}/artwork/cover`,
								episodeId: association.episodeId,
								kind: association.kind,
								number: association.number,
								label: association.label,
							});
						}
					}
					return result;
				},
			},
			resources: resources.api,
			media: media.api,
			database,
			logger,
		});
		owners.playback = playback;
		const acquisition = await createAcquisitionModule({
			...works.acquisition,
			autoStart: false,
			...(system.deployment.bundledJackettConfigFile
				? {
						bundledSourcesConfigFile:
							system.deployment.bundledJackettConfigFile,
					}
				: {}),
			...(system.onSettingsChanged
				? { onSettingsChanged: system.onSettingsChanged.bind(system) }
				: {}),
			defaultAcquisitionProfileId: () =>
				system.settings.defaultAcquisitionProfileId,
			dataDir: system.deployment.dataDir,
			logger,
			store: database.acquisition,
			downloadStore: database.acquisitionDownloads,
			...(resources.api.acquisition
				? { resources: resources.api.acquisition }
				: {}),
			...(system.deployment.bundledQbittorrentConnectionFile
				? {
						bundledConnectionFile:
							system.deployment.bundledQbittorrentConnectionFile,
					}
				: {}),
			...(system.deployment.qbittorrentApiUrl
				? { suggestedApiUrl: system.deployment.qbittorrentApiUrl }
				: {}),
		});
		owners.acquisition = acquisition;
		const app = createHttpApp({
			configure: authentication.registerHttp,
			config: localOnly
				? { ...system.deployment, trustedProxies: [] }
				: system.deployment,
			logger,
			development: system.environment.development,
			...(system.deployment.frontendDir
				? { frontendRoot: system.deployment.frontendDir }
				: {}),
			registrations: [
				(app) =>
					registerSystemHttp(app, system, resources.api, works.metadataKeys),
				resources.registerHttp,
				media.registerHttp,
				playback.registerHttp,
				(app) => works.registerHttp(app, acquisition.api),
				acquisition.registerHttp,
			],
			closeDependencies: () => closeModules(owners),
		});
		if (!localOnly && authentication.initialPassword)
			app.addHook("onListen", async () => {
				process.stdout.write(
					`\nAnishelf authentication initialized.\nInitial password: ${authentication.initialPassword}\nThis password will not be displayed again. You can change it in Settings.\n\n`,
				);
				authentication.initialPassword = undefined;
			});
		app.addHook("onReady", async () => {
			works.start();
			playback.start();
			acquisition.start();
			logger.debug(
				{ event: "application.workflows_started" },
				"Workflows activated after route registration.",
			);
		});
		return app;
	} catch (error) {
		try {
			await closeModules(owners);
		} catch (cleanupError) {
			throw new AggregateError(
				[error, cleanupError],
				"Server assembly and cleanup failed.",
			);
		}
		throw error;
	}
}

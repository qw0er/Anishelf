import type { Logger } from "pino";
import { QbittorrentConfigurationFile } from "../../integrations/qbittorrent/configuration.js";
import { QbittorrentConfiguration } from "../../integrations/qbittorrent/connection.js";
import { createQbittorrentClient } from "../../integrations/qbittorrent/create.js";
import { registerConnectionRoutes } from "../../integrations/qbittorrent/http.js";
import type { QbittorrentConnectionApi } from "../../integrations/qbittorrent/public.js";
import { createTorrentClientsModule as createConnections } from "../../modules/acquisition/torrent-clients/create.js";

export interface TorrentClientsModuleOptions {
	dataDir: string;
	logger: Logger;
	createClient?: typeof createQbittorrentClient;
	suggestedApiUrl?: string;
	bundledConnectionFile?: string;
}

/** Provider selection, private configuration and connection lifetime stay here. */
export async function createTorrentClientsModule(
	options: TorrentClientsModuleOptions,
) {
	const logger = options.logger.child({ component: "torrent-clients" });
	const configuration = new QbittorrentConfiguration(
		new QbittorrentConfigurationFile(options.dataDir),
		options.createClient ?? createQbittorrentClient,
		logger,
		() => connection.invalidate(),
		options.suggestedApiUrl,
		options.bundledConnectionFile,
	);
	const connection = createConnections(configuration, logger);
	await configuration.initialize();
	const settings: QbittorrentConnectionApi = {
		settings: configuration.settings.bind(configuration),
		credentials: configuration.credentials.bind(configuration),
		save: configuration.save.bind(configuration),
		activateBundled: configuration.activateBundled.bind(configuration),
		bundledAvailable: configuration.bundledAvailable.bind(configuration),
		clear: configuration.clear.bind(configuration),
		probe: connection.probe,
	};
	logger.info(
		{ event: "torrent_clients.initialized", clientType: "qbittorrent" },
		"Torrent clients module initialized.",
	);
	let closing: Promise<void> | undefined;
	return {
		api: connection.api,
		connection: settings,
		registerHttp: (app: Parameters<typeof registerConnectionRoutes>[0]) =>
			registerConnectionRoutes(app, settings),
		runtime: {
			initializeBundled: async () => {
				await configuration.initializeBundled();
				return Boolean(configuration.settings().bundled);
			},
			close: () => {
				closing ??= Promise.all([
					configuration.close(),
					connection.close(),
				]).then(() => {});
				return closing;
			},
		},
	};
}

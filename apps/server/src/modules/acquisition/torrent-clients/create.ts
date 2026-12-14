import type { Logger } from "pino";
import { TorrentClientConnection } from "./application/connection.js";
import type { TorrentConfiguration } from "./ports.js";
import type { TorrentClientsApi } from "./public.js";

export function createTorrentClientsModule(
	configuration: TorrentConfiguration,
	logger: Logger,
) {
	const connection = new TorrentClientConnection(configuration, logger);
	const api: TorrentClientsApi = {
		connectionGeneration: connection.connectionGeneration.bind(connection),
		withClient: connection.withClient.bind(connection),
		activeTasks: connection.activeTasks.bind(connection),
	};
	return {
		api,
		probe: connection.probe.bind(connection),
		invalidate: connection.invalidate.bind(connection),
		close: connection.close.bind(connection),
	};
}

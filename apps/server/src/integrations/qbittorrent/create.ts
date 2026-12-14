import type { TorrentClient } from "../../modules/acquisition/torrent-clients/public.js";
import { QbittorrentClient } from "./client.js";
import type { QbittorrentOptions } from "./public.js";
/** Standalone adapter for SDK tests and tools; starts no acquisition workers. */
export function createQbittorrentClient(
	options: QbittorrentOptions,
): TorrentClient {
	return new QbittorrentClient(options);
}

import type { Logger } from "pino";

import {
	BangumiTrackingProvider,
	bangumiTracking,
} from "./bangumi-provider.js";
import { BangumiProvider } from "./metadata.js";
import { BangumiClient } from "./public.js";

export function createBangumiSource(logger: Logger) {
	const client = new BangumiClient({ logger });
	const tracking = new BangumiTrackingProvider(client);
	return {
		key: "bangumi",
		mappingBridge: true,
		metadata: {
			provider: new BangumiProvider(client),
			artworkHosts: ["lain.bgm.tv"],
		},
		tracking: {
			descriptor: bangumiTracking,
			accountProvider: tracking,
			listProvider: tracking,
			updateProvider: tracking,
			supportsMovie: (mediaId: string, signal: AbortSignal) =>
				tracking.supportsMovie(mediaId, signal),
		},
		close: () => client.close(),
	};
}

import type { Logger } from "pino";
import { BangumiClient } from "../bangumi/public.js";
import { BangumiProvider } from "../metadata/infrastructure/bangumi.js";
import type { ExternalWorkSource } from "../sources.js";
import {
	BangumiTrackingProvider,
	bangumiTracking,
} from "../tracking/infrastructure/bangumi-provider.js";

export function createBangumiSource(logger: Logger): ExternalWorkSource {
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
			supportsMovie: (mediaId, signal) =>
				tracking.supportsMovie(mediaId, signal),
		},
		close: () => client.close(),
	};
}

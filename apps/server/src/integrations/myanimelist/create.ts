import type { Logger } from "pino";
import { JikanProvider } from "./metadata.js";
import { MalTracking, malTracking } from "./tracking.js";
export function createMalSource(logger: Logger, baseUrl?: string) {
	const provider = new JikanProvider(logger, baseUrl);
	const tracking = new MalTracking();
	return {
		key: "mal",
		mappingBridge: true,
		metadata: { provider, artworkHosts: ["cdn.myanimelist.net"] },
		tracking: {
			descriptor: malTracking,
			accountProvider: tracking,
			listProvider: tracking,
			updateProvider: tracking,
		},
		close: () => provider.close(),
	};
}

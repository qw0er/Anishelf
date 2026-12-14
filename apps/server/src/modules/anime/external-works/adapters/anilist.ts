import type { Logger } from "pino";
import { AniListAccountClient } from "../anilist/infrastructure/account-client.js";
import { AniListListsClient } from "../anilist/infrastructure/lists-client.js";
import { AniListMetadataClient } from "../anilist/infrastructure/metadata-client.js";
import { readAniListSchedule } from "../anilist/infrastructure/schedule-client.js";
import { AniListUpdatesClient } from "../anilist/infrastructure/updates-client.js";
import { type AniListClient, AniListWrapper } from "../anilist/public.js";
import { AniListProvider } from "../metadata/infrastructure/anilist.js";
import type { ExternalWorkSource } from "../sources.js";
import { AniListAccountProvider } from "../tracking/infrastructure/account-provider.js";
import { AniListListProvider } from "../tracking/infrastructure/list-provider.js";
import {
	aniListId,
	aniListTracking,
	aniListWork,
} from "../tracking/infrastructure/provider-mapping.js";
import { AniListUpdateProvider } from "../tracking/infrastructure/update-provider.js";
export function createAniListTracking(client: AniListClient) {
	return {
		descriptor: aniListTracking,
		accountProvider: new AniListAccountProvider(
			new AniListAccountClient(client),
		),
		listProvider: new AniListListProvider(new AniListListsClient(client)),
		updateProvider: new AniListUpdateProvider(new AniListUpdatesClient(client)),
	};
}

export function createAniListMetadata(client: AniListClient) {
	return {
		providers: [new AniListProvider(new AniListMetadataClient(client))],
		defaultProvider: "anilist",
		artworkHosts: ["s4.anilist.co"],
	};
}

export function createAniListSource(logger: Logger): ExternalWorkSource {
	const client = new AniListWrapper({ logger });
	return {
		key: "anilist",
		mappingBridge: true,
		async schedule(keys, start, end, signal) {
			const rows = await readAniListSchedule(
				client,
				keys.map((key) => aniListId(key, true)),
				start,
				end,
				signal,
			);
			return rows.map((row) => ({ ...row, mediaId: aniListWork(row.mediaId) }));
		},
		metadata: {
			provider: new AniListProvider(new AniListMetadataClient(client)),
			artworkHosts: ["s4.anilist.co"],
		},
		tracking: createAniListTracking(client),
		close: () => client.close(),
	};
}

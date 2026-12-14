import type { Logger } from "pino";
import type { ExternalWorkSource } from "../../modules/anime/external-works/sources.js";
import { AniListAccountProvider } from "./account-provider.js";
import { AniListAccountClient } from "./infrastructure/account-client.js";
import { AniListListsClient } from "./infrastructure/lists-client.js";
import { AniListMetadataClient } from "./infrastructure/metadata-client.js";
import { readAniListSchedule } from "./infrastructure/schedule-client.js";
import { AniListUpdatesClient } from "./infrastructure/updates-client.js";
import { AniListListProvider } from "./list-provider.js";
import { AniListProvider } from "./metadata.js";
import { aniListId, aniListTracking, aniListWork } from "./provider-mapping.js";
import { type AniListClient, AniListWrapper } from "./public.js";
import { AniListUpdateProvider } from "./update-provider.js";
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

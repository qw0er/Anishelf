export const idMappingDefaults = {
	anibridgeUrl:
		"https://github.com/anibridge/anibridge-mappings/releases/latest/download/mappings.min.json",
	bangumiExtLinkerUrl:
		"https://rhilip.github.io/BangumiExtLinker/data/anime_map.json",
	refreshIntervalMs: 24 * 60 * 60 * 1000,
	initialSyncDelayMs: 5_000,
	retryBaseMs: 15 * 60 * 1000,
	requestTimeoutMs: 30_000,
	maximumPayloadBytes: 64 * 1024 * 1024,
	insertBatchSize: 500,
} as const;

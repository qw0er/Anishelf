import type { Logger } from "pino";
import { IdMappingSyncService } from "./application/sync.js";
import { idMappingDefaults } from "./defaults.js";
import {
	parseAniBridgeMappings,
	parseBangumiExtLinker,
} from "./domain/parsers.js";
import type { IdMappingDatasetDefinition, IdMappingStore } from "./ports.js";

export function createMappingAdapter(options: {
	store: IdMappingStore;
	logger: Logger;
	cacheReady?: boolean | undefined;
	syncEnabled?: boolean | undefined;
	fetch?: typeof fetch | undefined;
}) {
	if (options.cacheReady === false) {
		options.logger.debug(
			{ event: "id_mapping.cache_unavailable" },
			"Offline mapping cache unavailable. Skipping dataset reads and synchronization.",
		);
		return { findEdges: () => [], close: async () => {} };
	}
	const datasets: readonly IdMappingDatasetDefinition[] = [
		{
			id: "anibridge-mappings",
			url: idMappingDefaults.anibridgeUrl,
			parse: (payload) => parseAniBridgeMappings(payload, "anibridge-mappings"),
		},
		{
			id: "bangumi-ext-linker",
			url: idMappingDefaults.bangumiExtLinkerUrl,
			parse: (payload) => parseBangumiExtLinker(payload, "bangumi-ext-linker"),
		},
	];

	const sync = new IdMappingSyncService({
		store: options.store,
		datasets,
		logger: options.logger,
		...(options.fetch ? { fetch: options.fetch } : {}),
	});

	if (options.syncEnabled !== false) {
		sync.start();
	}

	return {
		findEdges: options.store.findEdges.bind(options.store),
		close: () => sync.close(),
	};
}

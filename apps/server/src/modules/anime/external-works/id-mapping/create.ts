import type { Logger } from "pino";
import { IdMappingResolver } from "./application/resolver.js";
import { IdMappingSyncService } from "./application/sync.js";
import { idMappingDefaults } from "./defaults.js";
import {
	parseAniBridgeMappings,
	parseBangumiExtLinker,
} from "./domain/parsers.js";
import { IdMappingRepository } from "./infrastructure/repository.js";
import type { IdMappingDatasetDefinition, IdMappingStore } from "./ports.js";
import type { IdMappingApi } from "./public.js";

export type { IdMappingStore };
export { IdMappingRepository };

export function createIdMappingModule(options: {
	store: IdMappingStore;
	bridgeProviders: readonly string[];
	logger: Logger;
	cacheReady?: boolean | undefined;
	syncEnabled?: boolean | undefined;
	fetch?: typeof fetch | undefined;
}): IdMappingApi {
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

	const resolver = new IdMappingResolver(
		options.store,
		new Set(["mal", "anidb", ...options.bridgeProviders]),
	);
	const sync = new IdMappingSyncService({
		store: options.store,
		datasets,
		logger: options.logger,
		...(options.fetch ? { fetch: options.fetch } : {}),
	});

	if (options.cacheReady !== false && options.syncEnabled !== false) {
		sync.start();
	}

	return {
		lookup: (source, targetProvider) => resolver.lookup(source, targetProvider),
		syncNow: (datasetId) => sync.syncNow(datasetId),
		close: () => sync.close(),
	};
}

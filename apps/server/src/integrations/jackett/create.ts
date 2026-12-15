import type { Logger } from "pino";
import {
	SourceError,
	sourcePolicy,
} from "../../modules/acquisition/sources/domain/model.js";
import type {
	PublicTorrentReader,
	SourceRequestBudget,
} from "../../modules/acquisition/sources/ports.js";
import type { SourceConnectorApi } from "../../modules/acquisition/sources/public.js";
import { BundledJackett } from "./bundled.js";
import { JackettClient } from "./client.js";
import { JackettConfigurationFile } from "./configuration.js";
import { JackettConnection } from "./connection.js";
import { jackettPolicy } from "./policy.js";
import { JackettTransport } from "./transport.js";
export function minimumIntervalForKey(key: string) {
	return key.startsWith("jackett:") || key.startsWith("jackett-indexer:")
		? jackettPolicy.requestIntervalMs
		: sourcePolicy.requestIntervalMs;
}
export async function createJackett(
	options: { dataDir: string; bundledConfigFile?: string; logger: Logger },
	gate: SourceRequestBudget,
	createPublicReader: () => PublicTorrentReader,
) {
	const connection = new JackettConnection(
		new JackettConfigurationFile(options.dataDir),
		(configuration) => {
			const saved = configuration.connection;
			if (!saved?.apiKey) throw new SourceError("source_unconfigured");
			return new JackettClient(
				new JackettTransport(
					saved.url,
					saved.apiKey,
					configuration.generation,
					options.logger,
					gate,
					createPublicReader(),
				),
				{ logger: options.logger },
			);
		},
		options.logger,
	);
	await connection.initialize();
	const bundled = new BundledJackett({
		...(options.bundledConfigFile ? { path: options.bundledConfigFile } : {}),
		dataDir: options.dataDir,
		gate,
		connection,
		logger: options.logger,
	});
	bundled.start();
	const settings = () => {
		const { indexers, ...value } = connection.settings();
		return {
			...value,
			providers: indexers,
			bundledAvailable: bundled.available,
			...(options.bundledConfigFile ? { bundledSetup: bundled.setup } : {}),
		};
	};
	return {
		connection,
		close: () => bundled.close(),
		connector: Object.freeze<SourceConnectorApi>({
			settings,
			useBundled: async (generation, initializeSite) => {
				await bundled.activate(generation, initializeSite);
				return settings();
			},
			save: async (input) => {
				const { providers, ...value } = input;
				await connection.save({ ...value, indexers: providers });
				return settings();
			},
			clear: async (generation) => {
				await connection.clear(generation);
				return settings();
			},
			providers: (generation) => connection.indexers(generation),
			probe: async (generation, providerId) => {
				const result = await connection.probe(generation, providerId);
				return {
					generation: result.generation,
					providerId: result.indexerId,
					searchSupported: result.capabilities.search,
					searchVerified: false as const,
				};
			},
		}),
	};
}

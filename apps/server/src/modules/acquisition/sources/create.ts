import type { Logger } from "pino";
import { DomainError } from "../../../shared/errors.js";
import { SourcesApplication } from "./application/application.js";
import type { SourceTorrentTransport } from "./application/content.js";
import { SourceError, sourcePolicy } from "./domain/model.js";
import { publicSourceUrl } from "./domain/public-url.js";
import { registerSourceRoutes } from "./http/routes.js";
import { PublicSourceTransport } from "./infrastructure/public-transport.js";
import { SourceRequestGate } from "./infrastructure/request-gate.js";
import type { SourceLifecycleStore } from "./infrastructure/store.js";
import type { SourcesRuntime } from "./integration.js";
import type {
	PublicTorrentReader,
	SourceConnection,
	SourceRequestBudget,
} from "./ports.js";
import type { SourceConnectorApi, SourcesApi } from "./public.js";
import { parseRss } from "./rss/parser.js";
import type { FeedTransport, SourceStore } from "./rss/ports.js";

export interface SourcesModuleOptions {
	minimumIntervalForKey: (key: string) => number;
	connect: (
		gate: SourceRequestBudget,
		createPublicReader: () => PublicTorrentReader,
	) => Promise<{
		connection: SourceConnection;
		connector: SourceConnectorApi;
		close(): Promise<void>;
	}>;
	logger: Logger;
	store: SourceStore & SourceLifecycleStore;
	transport?: FeedTransport;
	torrentTransport?: SourceTorrentTransport;
	now?: () => number;
}

function sourceError(error: unknown): never {
	if (!(error instanceof SourceError)) throw error;
	throw new DomainError(
		error.code === "source_conflict"
			? "ACQUISITION_CONFLICT"
			: error.code.startsWith("invalid_")
				? "INVALID_REQUEST"
				: "ACQUISITION_UNAVAILABLE",
		error.code === "invalid_source_url"
			? "Enter a public HTTP(S) feed URL."
			: error.code,
	);
}
function command<T>(operation: () => T): T {
	try {
		return operation();
	} catch (error) {
		return sourceError(error);
	}
}
async function asyncCommand<T>(operation: () => Promise<T>): Promise<T> {
	try {
		return await operation();
	} catch (error) {
		return sourceError(error);
	}
}

/** The only production construction boundary; protocol implementations never escape. */
export async function createSourcesModule(options: SourcesModuleOptions) {
	const gate = new SourceRequestGate(
		sourcePolicy.requestIntervalMs,
		options.now ?? Date.now,
		{
			minimumIntervalForKey: options.minimumIntervalForKey,
			logger: options.logger,
		},
	);
	const adapter = await options.connect(
		gate,
		() => new PublicSourceTransport(undefined, gate),
	);
	const application = new SourcesApplication({
		store: options.store,
		rss: {
			gate,
			store: options.store,
			transport:
				options.transport ?? new PublicSourceTransport(undefined, gate),
			parse: parseRss,
			normalizeUrl: publicSourceUrl,
			logger: options.logger,
		},
		connection: adapter.connection,
		logger: options.logger,
		torrentTransport:
			options.torrentTransport ?? new PublicSourceTransport(undefined, gate),
		...(options.now ? { now: options.now } : {}),
	});
	const runtime: SourcesRuntime = Object.freeze<SourcesRuntime>({
		start: application.start.bind(application),
		close: async () => {
			await Promise.allSettled([adapter.close(), application.close()]);
		},
	});
	const api: SourcesApi = Object.freeze<SourcesApi>({
		snapshot: (input) => command(() => application.snapshot(input)),
		fetch: application.fetch.bind(application),
		readContent: application.readDownload.bind(application),
		isContentCurrent: application.isDownloadCurrent.bind(application),
		connector: Object.freeze<SourceConnectorApi>({
			settings: adapter.connector.settings,
			useBundled: (...args) =>
				asyncCommand(() => adapter.connector.useBundled(...args)),
			save: (input) => asyncCommand(() => adapter.connector.save(input)),
			clear: (generation) =>
				asyncCommand(() => adapter.connector.clear(generation)),
			providers: (generation) =>
				asyncCommand(() => adapter.connector.providers(generation)),
			probe: (...args) => asyncCommand(() => adapter.connector.probe(...args)),
		}),
		test: (input) =>
			asyncCommand(async () => {
				const result = await application.collect(
					typeof input === "string"
						? application.reference(input)
						: application.referenceFor(input),
				);
				if (!application.isCurrent(result))
					throw new SourceError("source_conflict");
				return {
					source: result.label,
					outcome: result.entries.length
						? ("matches" as const)
						: ("no_match" as const),
					...(result.coverage ? { coverage: result.coverage } : {}),
					entries: result.entries.map((entry) => ({
						id: entry.id,
						title: entry.title,
						publishedAt: entry.publishedAt,
						size: entry.size ?? null,
						seeders: entry.seeders ?? null,
						peers: entry.peers ?? null,
						downloadAvailable: Boolean(entry.download),
					})),
				};
			}),
	});
	return {
		api,
		runtime,
		registerHttp: (app: Parameters<typeof registerSourceRoutes>[0]) =>
			registerSourceRoutes(app, api),
	};
}

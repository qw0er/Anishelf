import { createAcquisitionModule as createAcquisition } from "../../modules/acquisition/create.js";
import { createSourcesModule } from "./sources.js";
import {
	createTorrentClientsModule,
	type TorrentClientsModuleOptions,
} from "./torrent-clients.js";

type AcquisitionOptions = Omit<
	Parameters<typeof createAcquisition>[0],
	"sources" | "torrentClients"
> &
	TorrentClientsModuleOptions &
	Pick<
		Parameters<typeof createSourcesModule>[0],
		"transport" | "torrentTransport"
	> & { bundledSourcesConfigFile?: string; autoStart?: boolean };

export async function createAcquisitionModule(options: AcquisitionOptions) {
	const {
		autoStart = true,
		bundledSourcesConfigFile,
		transport,
		torrentTransport,
		createClient,
		suggestedApiUrl,
		bundledConnectionFile,
		...business
	} = options;
	const { dataDir, logger, store, now } = business;
	const torrentClients = await createTorrentClientsModule({
		dataDir,
		logger: logger.child({ module: "acquisition" }),
		...(createClient ? { createClient } : {}),
		...(suggestedApiUrl ? { suggestedApiUrl } : {}),
		...(bundledConnectionFile ? { bundledConnectionFile } : {}),
	});
	let module: Awaited<ReturnType<typeof createAcquisition>> | undefined;
	let sources: Awaited<ReturnType<typeof createSourcesModule>> | undefined;
	try {
		sources = await createSourcesModule({
			dataDir,
			logger,
			store,
			...(bundledSourcesConfigFile
				? { bundledConfigFile: bundledSourcesConfigFile }
				: {}),
			...(transport ? { transport } : {}),
			...(torrentTransport ? { torrentTransport } : {}),
			...(now ? { now } : {}),
		});
		const acquired = await createAcquisition({
			...business,
			torrentClients: {
				api: torrentClients.api,
				runtime: torrentClients.runtime,
			},
			sources,
		});
		module = acquired;
		if (autoStart) acquired.start();
		return {
			...acquired,
			connection: torrentClients.connection,
			registerHttp(app: Parameters<typeof acquired.registerHttp>[0]) {
				torrentClients.registerHttp(app);
				acquired.registerHttp(app);
			},
		};
	} catch (error) {
		logger.warn(
			{ event: "acquisition.initialization_failed" },
			"Closing acquisition adapters after startup failure.",
		);
		if (module) await module.close();
		else
			await Promise.allSettled([
				sources?.runtime.close(),
				torrentClients.runtime.close(),
			]);
		throw error;
	}
}

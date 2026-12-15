import {
	createJackett,
	minimumIntervalForKey,
} from "../../integrations/jackett/create.js";
import {
	createSourcesModule as createSources,
	type SourcesModuleOptions,
} from "../../modules/acquisition/sources/create.js";
export function createSourcesModule(
	options: Omit<SourcesModuleOptions, "connect" | "minimumIntervalForKey"> & {
		dataDir: string;
		bundledConfigFile?: string;
	},
) {
	return createSources({
		...options,
		minimumIntervalForKey,
		connect: (gate, createPublicReader) =>
			createJackett(options, gate, createPublicReader),
	});
}

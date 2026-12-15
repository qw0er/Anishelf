import type { IdentificationResult } from "@anishelf/anime-identification";
import type { Logger } from "pino";
import type { AnimeCatalogApi } from "../../modules/catalog/public.js";
import { createIdentificationApplication } from "../../modules/identification/create.js";
import type { IdentificationMetadata } from "../../modules/identification/public.js";
import type {
	LibraryApi,
	ResourceAccessApi,
} from "../../modules/resources/public.js";
import { AutomaticIdentificationCoordinator } from "../workflows/automatic-identification.js";

/** Recognition needs neither database availability nor an HTTP entry point. */
export function createIdentificationModule(options: {
	library: LibraryApi;
	sources: ResourceAccessApi;
	logger: Logger;
	metadataContext?: () => string;
	metadata?: IdentificationMetadata;
	catalog?: Pick<AnimeCatalogApi, "reviews" | "review"> &
		Partial<
			Pick<AnimeCatalogApi, "reusableAcquisitions" | "reusableIdentification">
		>;
	onPublication?: (
		results: readonly IdentificationResult[],
		scopeIds: readonly string[],
		signal: AbortSignal,
		fileIds?: readonly string[],
		identificationFingerprints?: ReadonlyMap<string, string>,
	) => void | Promise<void>;
}): AutomaticIdentificationCoordinator {
	const identification = createIdentificationApplication(options.metadata);
	return new AutomaticIdentificationCoordinator({
		library: options.library,
		sources: options.sources,
		identification,
		logger: options.logger,
		...(options.metadataContext
			? { metadataContext: options.metadataContext }
			: {}),
		...(options.catalog ? { catalog: options.catalog } : {}),
		...(options.onPublication ? { onPublication: options.onPublication } : {}),
	});
}

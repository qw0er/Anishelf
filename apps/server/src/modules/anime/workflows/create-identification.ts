import type { IdentificationResult } from "@anishelf/anime-identification";
import type { Logger } from "pino";
import type { AnimeCatalogApi } from "../../catalog/public.js";
import type {
	IdentificationApi,
	IdentificationMetadata,
} from "../../identification/public.js";
import type { LibraryApi, ResourceAccessApi } from "../../resources/public.js";
import { AutomaticIdentificationCoordinator } from "./automatic-identification.js";

/** Recognition needs neither database availability nor an HTTP entry point. */
export function createIdentificationModule(options: {
	library: LibraryApi;
	sources: ResourceAccessApi;
	logger: Logger;
	metadataContext?: () => string;
	metadata?: IdentificationMetadata;
	createIdentificationApplication(
		metadata?: IdentificationMetadata,
	): IdentificationApi;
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
	const identification = options.createIdentificationApplication(
		options.metadata,
	);
	const coordinator = new AutomaticIdentificationCoordinator({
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
	coordinator.start();
	return coordinator;
}

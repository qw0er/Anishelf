import type { Logger } from "pino";
import { ReferenceRegistry } from "./application/registry.js";
import { IdMappingResolver } from "./application/resolver.js";
import { WorkCorrespondenceService } from "./application/work-correspondence.js";
import type { MappingLookup, ReferenceStore } from "./ports.js";
import type { BindIdentity } from "./public.js";

export function createIdentityModule(
	store: ReferenceStore,
	logger?: Logger,
): BindIdentity {
	return (source, offlineMappings) => {
		const identities = new ReferenceRegistry(source, store, logger);
		const correspondence = new WorkCorrespondenceService(
			source,
			logger,
			offlineMappings ? { offlineMappings } : {},
		);
		logger?.debug(
			{ event: "identity.ready", offlineMappings: Boolean(offlineMappings) },
			"Work identity and correspondence readers initialized.",
		);
		return { identities, correspondence };
	};
}
export function createOfflineCandidates(
	mapping: MappingLookup,
	bridgeProviders: readonly string[],
) {
	return new IdMappingResolver(
		mapping,
		new Set(["mal", "anidb", ...bridgeProviders]),
	);
}

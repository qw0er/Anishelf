import { MetadataProviderKeySchema } from "@anishelf/contracts/schemas/common";
import { Check } from "typebox/value";
import { DomainError } from "../../../shared/errors.js";
import type { MetadataProvider } from "./metadata/ports.js";
import type { TrackingProvider } from "./tracking/ports.js";

/** Self-contained external anime database source bundle. */
export interface ExternalWorkSource {
	readonly key: string;
	schedule?(
		keys: readonly string[],
		start: number,
		end: number,
		signal: AbortSignal,
	): Promise<{ mediaId: string; episode: number; airingAt: number }[]>;
	/** Allow this identity namespace as an intermediate hop in offline mappings. */
	readonly mappingBridge?: boolean;
	readonly metadata?: {
		readonly provider: MetadataProvider;
		readonly artworkHosts: readonly string[];
	};
	readonly tracking?: TrackingProvider;
	close(): Promise<void>;
}

export function indexExternalSources(
	sources: readonly ExternalWorkSource[],
	configured: string | undefined,
) {
	const keys = new Set<string>();
	for (const source of sources) {
		if (
			!Check(MetadataProviderKeySchema, source.key) ||
			keys.has(source.key) ||
			(source.metadata &&
				source.metadata.provider.capabilities.key !== source.key) ||
			(source.tracking && source.tracking.descriptor.key !== source.key)
		)
			throw new Error(`Invalid or duplicate external source: ${source.key}`);
		keys.add(source.key);
	}
	const trackingProviders = sources.flatMap((source) =>
		source.tracking ? [source.tracking] : [],
	);
	const metadataSources = sources.flatMap((source) =>
		source.metadata ? [source.metadata] : [],
	);
	if (!trackingProviders.length)
		throw new Error("At least one tracking source is required.");
	const defaultMetadata = metadataSources[0];
	if (!defaultMetadata)
		throw new Error("At least one metadata source is required.");

	const metadataKeys = metadataSources.map(
		({ provider }) => provider.capabilities.key,
	);

	if (configured !== undefined && !metadataKeys.includes(configured)) {
		throw new DomainError(
			"CONFIG_INVALID",
			"Unknown default metadata provider.",
		);
	}
	const defaultProvider = defaultMetadata.provider.capabilities.key;
	const bridgeProviders = sources
		.filter((source) => source.mappingBridge)
		.map((source) => source.key);
	return {
		metadataSources,
		metadataKeys,
		trackingProviders,
		bridgeProviders,
		defaultProvider,
	};
}

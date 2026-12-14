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

export function indexCapabilities(sources: readonly ExternalWorkSource[]) {
	const keys = new Set<string>();
	const schedules = new Map<
		string,
		NonNullable<ExternalWorkSource["schedule"]>
	>();
	const trackingProviders: TrackingProvider[] = [];
	const metadataSources: NonNullable<ExternalWorkSource["metadata"]>[] = [];
	const bridgeProviders: string[] = [];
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
		if (source.schedule)
			schedules.set(source.key, source.schedule.bind(source));
		if (source.tracking) trackingProviders.push(source.tracking);
		if (source.metadata) metadataSources.push(source.metadata);
		if (source.mappingBridge) bridgeProviders.push(source.key);
	}
	return { schedules, trackingProviders, metadataSources, bridgeProviders };
}

export function indexExternalSources(
	sources: readonly ExternalWorkSource[],
	configured: string | undefined,
) {
	const capabilities = indexCapabilities(sources);
	const { trackingProviders, metadataSources } = capabilities;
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
	return { ...capabilities, metadataKeys, defaultProvider };
}

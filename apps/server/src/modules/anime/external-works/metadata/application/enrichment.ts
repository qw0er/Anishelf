import type { VerifiedCorrespondence } from "../../../../identity/public.js";
import type {
	CachedMetadata,
	ReadOptions,
	TitleDisplayPreference,
} from "../domain/model.js";
import type {
	EnrichmentCapability,
	MetadataCapabilities,
	ProviderCapabilities,
	WorkSummary,
} from "../domain/source-model.js";
import type { SupplementPlan } from "../ports.js";

export interface EnrichmentRequest {
	titles?: readonly TitleDisplayPreference[];
}

/** Readers own cache placement. Identity resolution can be deferred until a cache load. */
export type CapabilityReader<K extends EnrichmentCapability> = (
	plan: SupplementPlan,
	options: ReadOptions,
) => Promise<CachedMetadata<MetadataCapabilities[K]> | null>;

export interface MetadataEnricher<K extends EnrichmentCapability> {
	capability: K;
	reader: CapabilityReader<K>;
	/** A work query already has the primary provider's result. */
	basis?: CachedMetadata<WorkSummary>;
	canSupply(provider: ProviderCapabilities): boolean;
	needs(provider: ProviderCapabilities, work: WorkSummary | undefined): boolean;
	eligible?(work: WorkSummary): boolean;
	accepts?(match: VerifiedCorrespondence): boolean;
	validate?(
		data: MetadataCapabilities[K],
		match: VerifiedCorrespondence,
	): boolean;
	merge(data: MetadataCapabilities[K], snapshotId: string): void;
}

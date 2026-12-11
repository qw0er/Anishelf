import type {
	CachedMetadata,
	ReadOptions,
	TitleDisplayPreference,
} from "../domain/model.js";
import type { CollaborationEvidence } from "../domain/project-document.js";
import type { WorkDetails, WorkSummary } from "../domain/source-model.js";
import type { CorrespondenceVerificationOptions } from "./work-correspondence.js";

export interface EnrichmentRequest {
	/** Title categories needed by this read; omit when titles do not need enrichment. */
	titles?: readonly TitleDisplayPreference[];
}

export interface MetadataEnricher {
	readonly capability: string;
	readonly policyVersion: string;
	handles(request: EnrichmentRequest): boolean;
	cached<T extends WorkSummary>(value: CachedMetadata<T>): CachedMetadata<T>;
	enrich<T extends WorkSummary>(
		value: CachedMetadata<T>,
		options?: ReadOptions,
		verification?: CorrespondenceVerificationOptions,
		request?: EnrichmentRequest,
	): Promise<CachedMetadata<T>>;
	proof(value: CachedMetadata<WorkDetails>): CollaborationEvidence | undefined;
}

/** Applies registered cross-source enrichers and collects their snapshot proofs. */
export class MetadataEnrichmentPipeline {
	private readonly policies: Map<string, string>;

	constructor(private readonly enrichers: readonly MetadataEnricher[]) {
		this.policies = new Map(
			enrichers.map((enricher) => [
				enricher.capability,
				enricher.policyVersion,
			]),
		);
	}

	policyVersion(capability: string): string | undefined {
		return this.policies.get(capability);
	}

	cached<T extends WorkSummary>(value: CachedMetadata<T>): CachedMetadata<T> {
		return this.enrichers.reduce(
			(current, enricher) => enricher.cached(current),
			value,
		);
	}

	async enrich<T extends WorkSummary>(
		value: CachedMetadata<T>,
		options: ReadOptions = {},
		verification: CorrespondenceVerificationOptions = {},
		request?: EnrichmentRequest,
	): Promise<CachedMetadata<T>> {
		let current = value;
		for (const enricher of this.enrichers) {
			if (request && !enricher.handles(request))
				current = enricher.cached(current);
			else
				current = await enricher.enrich(
					current,
					options,
					verification,
					request,
				);
		}
		return current;
	}

	proofs(value: CachedMetadata<WorkDetails>): CollaborationEvidence[] {
		return this.enrichers.flatMap((enricher) => {
			const proof = enricher.proof(value);
			return proof ? [proof] : [];
		});
	}
}

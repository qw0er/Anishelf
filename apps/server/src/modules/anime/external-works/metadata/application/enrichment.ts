import type { CachedMetadata, ReadOptions } from "../domain/model.js";
import type { CollaborationEvidence } from "../domain/project-document.js";
import type { WorkDetails, WorkSummary } from "../domain/source-model.js";
import type { CorrespondenceVerificationOptions } from "./work-correspondence.js";

export interface EnrichmentContext {
	surface: "search" | "detail";
}

export interface MetadataEnricher {
	readonly capability: string;
	readonly policyVersion: string;
	cached<T extends WorkSummary>(value: CachedMetadata<T>): CachedMetadata<T>;
	enrich<T extends WorkSummary>(
		value: CachedMetadata<T>,
		options?: ReadOptions,
		verification?: CorrespondenceVerificationOptions,
		context?: EnrichmentContext,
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
		context?: EnrichmentContext,
	): Promise<CachedMetadata<T>> {
		let current = value;
		for (const enricher of this.enrichers)
			current = await enricher.enrich(current, options, verification, context);
		return current;
	}

	proofs(value: CachedMetadata<WorkDetails>): CollaborationEvidence[] {
		return this.enrichers.flatMap((enricher) => {
			const proof = enricher.proof(value);
			return proof ? [proof] : [];
		});
	}
}

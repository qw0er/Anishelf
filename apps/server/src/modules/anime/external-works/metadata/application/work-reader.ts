import {
	type AiringEpisode,
	type CachedMetadata,
	MetadataError,
	type Page,
	type ReadOptions,
	type TitleDisplayPreference,
	type WorkDetails,
	type WorkReference,
	type WorkRelation,
} from "../domain/model.js";
import type { ProjectDocument } from "../domain/project-document.js";
import { projectDetails, projectSummary } from "../domain/projection.js";
import type * as Source from "../domain/source-model.js";
import type { SourceMetadataApi } from "../ports.js";
import type { EnrichmentRequest } from "./enrichment.js";
import type { MetadataIdentities } from "./identities.js";
import type { MetadataNameEnrichment } from "./name-enrichment.js";
import { readMetadata } from "./operations.js";
import { combineResults, projectEnvelope, projectPage } from "./results.js";
import type { MetadataSnapshots } from "./snapshots.js";
import type { CorrespondenceVerificationOptions } from "./work-correspondence.js";

const DETAIL_TITLE_NEEDS: readonly TitleDisplayPreference[] = [
	"native",
	"romaji",
	"english",
	"chinese",
];

export class MetadataWorkReader {
	constructor(
		private readonly source: Pick<
			SourceMetadataApi,
			"get" | "current" | "providers" | "relations" | "airing"
		>,
		private readonly identities: Pick<
			MetadataIdentities,
			"references" | "referenceForExternal"
		>,
		private readonly snapshots: Pick<
			MetadataSnapshots,
			"save" | "currentDetail" | "reuseDetail"
		>,
		private readonly enrichments?: Pick<
			MetadataNameEnrichment,
			"cached" | "enrich" | "proof"
		>,
	) {}
	private sourceReference(reference: WorkReference) {
		const [source] = this.identities.references(reference);
		if (!source)
			throw new MetadataError({
				code: "not-found",
				message: "Work not found.",
				retryAt: null,
			});
		return source;
	}

	private project(
		value: CachedMetadata<Source.WorkDetails>,
		previous: ProjectDocument | null,
	): CachedMetadata<WorkDetails> {
		const proof = this.enrichments?.proof(value);
		const proofs = proof ? [proof] : [];
		if (!proofs.length) {
			const reused = this.snapshots.reuseDetail(previous, value);
			if (reused) return reused;
		}
		return this.snapshots.save(
			"detail",
			projectEnvelope(value, (work) =>
				projectDetails(
					work,
					this.identities.referenceForExternal(work.reference),
				),
			),
			{ cover: value.data, banner: value.data },
			proofs,
		);
	}
	async get(
		reference: WorkReference,
		options: ReadOptions = {},
		verification: CorrespondenceVerificationOptions = {},
		enrichment: EnrichmentRequest = { titles: DETAIL_TITLE_NEEDS },
	): Promise<CachedMetadata<WorkDetails>> {
		const previous = this.snapshots.currentDetail(reference);
		const value = await readMetadata(() =>
			this.source.get(this.sourceReference(reference), options),
		);
		return this.project(
			this.enrichments
				? await this.enrichments.enrich(
						value,
						{ ...options, refresh: false },
						verification,
						enrichment,
					)
				: value,
			previous,
		);
	}
	current(reference: WorkReference): CachedMetadata<WorkDetails> | null {
		const previous = this.snapshots.currentDetail(reference);
		const value = this.source.current(this.sourceReference(reference));
		return value
			? this.project(this.enrichments?.cached(value) ?? value, previous)
			: null;
	}

	private relatedReference(
		kind: "relations" | "airing",
		reference: WorkReference,
		page: number,
		perPage: number,
	) {
		if (
			!Number.isSafeInteger(page) ||
			page < 1 ||
			!Number.isSafeInteger(perPage) ||
			perPage < 1 ||
			perPage > 25
		)
			throw new MetadataError({
				code: "invalid-request",
				message: "Invalid metadata pagination.",
				retryAt: null,
			});
		const capabilities = this.source.providers();
		return this.identities
			.references(reference)
			.find((ref) =>
				capabilities.some(
					(provider) => provider.key === ref.provider && provider[kind],
				),
			);
	}
	relations(
		reference: WorkReference,
		page = 1,
		perPage = 25,
		options: ReadOptions = {},
	): Promise<CachedMetadata<Page<WorkRelation>>> {
		return readMetadata(async () => {
			const ref = this.relatedReference("relations", reference, page, perPage);
			if (!ref)
				return this.snapshots.save(
					"relations",
					combineResults([], {
						unavailable: true,
						items: [] as WorkRelation[],
						page,
						perPage,
						total: 0,
						hasNextPage: false,
					}),
				);
			const result = await this.source.relations(ref, page, perPage, options);
			return this.snapshots.save(
				"relations",
				projectEnvelope(result, (data) =>
					projectPage(data, (item) => {
						if ("external" in item) return item;
						return {
							type: item.type,
							work: projectSummary(
								item.work,
								this.identities.referenceForExternal(item.work.reference),
							),
						};
					}),
				),
			);
		});
	}
	airing(
		reference: WorkReference,
		page = 1,
		perPage = 25,
		options: ReadOptions = {},
	): Promise<CachedMetadata<Page<AiringEpisode>>> {
		return readMetadata(async () => {
			const ref = this.relatedReference("airing", reference, page, perPage);
			if (!ref)
				return this.snapshots.save(
					"airing",
					combineResults([], {
						unavailable: true,
						items: [] as AiringEpisode[],
						page,
						perPage,
						hasNextPage: false,
					}),
				);
			const result = await this.source.airing(ref, page, perPage, options);
			return this.snapshots.save(
				"airing",
				projectEnvelope(result, (data) =>
					projectPage(data, (item) => ({ ...item, id: String(item.episode) })),
				),
			);
		});
	}
}

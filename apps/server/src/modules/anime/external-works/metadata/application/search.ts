import type { Logger } from "pino";
import type { ReferenceRegistry } from "../../../../identity/public.js";
import type {
	ReadOptions,
	SearchRequest,
	TitleDisplayPreference,
} from "../domain/model.js";
import { projectSummary } from "../domain/projection.js";
import type { SourceMetadataApi } from "../ports.js";
import type { EnrichmentRequest } from "./enrichment.js";
import type { MetadataNameEnrichment } from "./name-enrichment.js";
import { projectEnvelope, projectPage } from "./results.js";
import type { MetadataSnapshots } from "./snapshots.js";
export class MetadataSearch {
	constructor(
		private readonly source: Pick<SourceMetadataApi, "providers" | "search">,
		private readonly identities: Pick<
			ReferenceRegistry,
			"referenceForExternal"
		>,
		private readonly snapshots: Pick<MetadataSnapshots, "save">,
		private readonly logger?: Logger,
		private readonly defaultProvider: () => string = () =>
			this.source.providers()[0]?.key ?? "",
		private readonly enrichments?: Pick<MetadataNameEnrichment, "enrich">,
		private readonly titleDisplayPreference: () => TitleDisplayPreference = () =>
			"native",
	) {}
	async search(request: SearchRequest, options: ReadOptions = {}) {
		const provider = request.provider ?? this.defaultProvider();
		const result = await this.source.search({ ...request, provider }, options);
		const enrichmentRequest: EnrichmentRequest = {
			titles: [this.titleDisplayPreference()],
		};
		const items = await Promise.all(
			result.data.items.map(async (work) =>
				this.enrichments
					? (
							await this.enrichments.enrich(
								{ ...result, data: work },
								options,
								undefined,
								enrichmentRequest,
							)
						).data
					: work,
			),
		);
		this.logger?.debug(
			{
				event: "metadata.search_completed",
				provider,
				page: result.data.page,
				results: result.data.items.length,
				...(result.data.total !== undefined
					? { total: result.data.total }
					: {}),
			},
			"Single-source metadata search completed.",
		);
		return this.snapshots.save(
			"search",
			projectEnvelope({ ...result, data: { ...result.data, items } }, (data) =>
				projectPage(data, (work) =>
					projectSummary(
						work,
						this.identities.referenceForExternal(work.reference),
					),
				),
			),
		);
	}
}

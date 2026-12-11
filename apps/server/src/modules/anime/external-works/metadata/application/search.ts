import type { Logger } from "pino";
import type { ReadOptions, SearchRequest } from "../domain/model.js";
import { projectSummary } from "../domain/projection.js";
import type { SourceMetadataApi } from "../ports.js";
import type { MetadataEnrichmentPipeline } from "./enrichment.js";
import type { MetadataIdentities } from "./identities.js";
import { projectEnvelope, projectPage } from "./results.js";
import type { MetadataSnapshots } from "./snapshots.js";
export class MetadataSearch {
	constructor(
		private readonly source: Pick<SourceMetadataApi, "providers" | "search">,
		private readonly identities: Pick<
			MetadataIdentities,
			"referenceForExternal"
		>,
		private readonly snapshots: Pick<MetadataSnapshots, "save">,
		private readonly logger?: Logger,
		private readonly defaultProvider: () => string = () =>
			this.source.providers()[0]?.key ?? "",
		private readonly enrichments?: Pick<MetadataEnrichmentPipeline, "enrich">,
	) {}
	async search(request: SearchRequest, options: ReadOptions = {}) {
		const provider = request.provider ?? this.defaultProvider();
		const result = await this.source.search({ ...request, provider }, options);
		const items = await Promise.all(
			result.data.items.map(async (work) =>
				this.enrichments
					? (
							await this.enrichments.enrich(
								{ ...result, data: work },
								options,
								undefined,
								{ surface: "search" },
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

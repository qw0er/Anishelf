import {
	type CachedMetadata,
	type EpisodeCatalog,
	type ReadOptions,
	type TitleDisplayPreference,
	type WorkReference,
	workTitle,
} from "../domain/model.js";
import type { SourceMetadataApi } from "../ports.js";
import type { EnrichmentCoordinator } from "./enrichment-coordinator.js";
import type { MetadataIdentities } from "./identities.js";
import { readMetadata } from "./operations.js";
import { combineResults, projectEnvelope } from "./results.js";

export class MetadataEpisodes {
	constructor(
		private readonly source: Pick<SourceMetadataApi, "episodes">,
		private readonly identities: Pick<MetadataIdentities, "references">,
		private readonly coordinator: Pick<EnrichmentCoordinator, "plan">,
		private readonly preference: () => TitleDisplayPreference,
	) {}

	async read(
		reference: WorkReference,
		options: ReadOptions = {},
	): Promise<CachedMetadata<EpisodeCatalog>> {
		const [origin] = this.identities.references(reference);
		const unavailable = { unavailable: true, items: [] };
		if (!origin) return combineResults([], unavailable);
		const plan = this.coordinator.plan(origin, {
			capability: "episodes",
			canSupply: (provider) => provider.canonicalEpisodes,
			eligible: (work) => Boolean(work.episodeCount) && work.format !== "MOVIE",
			alignedEpisodes: true,
		});
		if (!plan) return combineResults([], unavailable);
		const result = await readMetadata(() =>
			this.source.episodes(plan, options),
		);
		const preference = this.preference();
		return projectEnvelope(result, ({ source, items }) => {
			if (
				!source ||
				!plan.accepts(source, (work) =>
					items.every((item) => item.number <= (work.episodeCount ?? 0)),
				)
			)
				return unavailable;
			return {
				unavailable: false,
				items: items.map(
					({ number, titles, description, durationSeconds, airDate }) => ({
						number,
						title: workTitle(titles, "", preference) || null,
						originalTitle:
							titles.find((title) => title.kind === "native")?.value ?? null,
						description,
						durationSeconds,
						airDate,
					}),
				),
			};
		});
	}
}

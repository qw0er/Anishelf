import { metadataDefaults } from "../defaults.js";
import { EpisodeSelection } from "../domain/episode-selection.js";
import type {
	CachedMetadata,
	EpisodeCatalog,
	ReadOptions,
	TitleDisplayPreference,
	WorkReference,
} from "../domain/model.js";
import type { CapabilityReader } from "./enrichment.js";
import type { EnrichmentCoordinator } from "./enrichment-coordinator.js";
import type { MetadataIdentities } from "./identities.js";
import { readMetadata } from "./operations.js";
import { combineResults } from "./results.js";
import type { WorkCorrespondenceService } from "./work-correspondence.js";

export class MetadataEpisodes {
	constructor(
		private readonly reader: CapabilityReader<"episodes">,
		private readonly identities: Pick<MetadataIdentities, "references">,
		private readonly coordinator: Pick<EnrichmentCoordinator, "enrich">,
		private readonly correspondence: Pick<
			WorkCorrespondenceService,
			"alignedPeer"
		>,
		private readonly preference: () => TitleDisplayPreference,
	) {}

	async read(
		reference: WorkReference,
		options: ReadOptions = {},
	): Promise<CachedMetadata<EpisodeCatalog>> {
		const [origin] = this.identities.references(reference);
		const selection = new EpisodeSelection(this.preference());
		if (!origin) return combineResults([], selection.project());
		const { snapshots, failures } = await readMetadata(() =>
			this.coordinator.enrich(
				origin,
				options,
				{
					capability: "episodes",
					reader: this.reader,
					canSupply: (provider) => provider.canonicalEpisodes,
					needs: (provider, work) =>
						selection.needs(work?.episodeCount, provider.episodeTitleRoles),
					eligible: (work) =>
						Boolean(work.episodeCount) && work.format !== "MOVIE",
					accepts: (match) => !!this.correspondence.alignedPeer(match),
					validate: (data, match) =>
						data.items.every(
							(item) => item.number <= (match.episodeCount ?? 0),
						),
					merge: (data) => selection.add(data),
				},
				{ timeoutMs: metadataDefaults.nameVerificationTimeoutMs },
			),
		);
		return combineResults(snapshots, selection.project(), failures.length > 0);
	}
}

import type { Logger } from "pino";
import { metadataDefaults } from "../defaults.js";
import {
	type CachedMetadata,
	type EpisodeCatalog,
	MetadataError,
	type ReadOptions,
	type TitleDisplayPreference,
	type WorkReference,
	workTitle,
} from "../domain/model.js";
import { nameFingerprint } from "../domain/name-correspondence.js";
import type {
	EpisodeSource,
	ProviderReference,
	WorkDetails,
} from "../domain/source-model.js";
import type { SourceMetadataApi } from "../ports.js";
import type { MetadataIdentities } from "./identities.js";
import { readMetadata } from "./operations.js";
import { combineResults, projectEnvelope } from "./results.js";
import type { WorkCorrespondenceService } from "./work-correspondence.js";

function signature(own: WorkDetails, peer: WorkDetails) {
	return JSON.stringify([nameFingerprint(own), nameFingerprint(peer)]);
}

export class MetadataEpisodes {
	constructor(
		private readonly source: Pick<
			SourceMetadataApi,
			"episodes" | "providers" | "current" | "get"
		>,
		private readonly identities: Pick<MetadataIdentities, "references">,
		private readonly correspondence: Pick<
			WorkCorrespondenceService,
			"verify" | "alignedPeer"
		>,
		private readonly preference: () => TitleDisplayPreference,
		private readonly logger?: Logger,
	) {}

	async read(
		reference: WorkReference,
		options: ReadOptions = {},
	): Promise<CachedMetadata<EpisodeCatalog>> {
		const [origin] = this.identities.references(reference);
		const unavailable = { unavailable: true, items: [] };
		if (!origin) return combineResults([], unavailable);
		const providers = this.source
			.providers()
			.filter((provider) => provider.canonicalEpisodes);
		const target =
			providers.find((provider) => provider.key === origin.provider) ??
			(providers.length === 1 ? providers[0] : undefined);
		if (!target) return combineResults([], unavailable);
		const result = await readMetadata(() =>
			this.source.episodes(
				origin,
				target.key,
				(signal) => this.resolve(origin, target.key, signal),
				options,
			),
		);
		const preference = this.preference();
		return projectEnvelope(result, ({ source, items }) => {
			if (!source) return unavailable;
			if (source.reference.provider !== origin.provider) {
				const own = this.source.current(origin);
				const peer = this.source.current(source.reference);
				if (
					!own ||
					!peer ||
					source.signature !== signature(own.data, peer.data) ||
					!this.correspondence.alignedPeer({ own, peer })
				) {
					this.logger?.debug(
						{
							event: "metadata.episodes_unresolved",
							reason: "changed-evidence",
						},
						"Ignoring episode titles with outdated correspondence.",
					);
					return unavailable;
				}
				const count = own.data.episodeCount;
				if (!count || items.some((item) => item.number > count))
					return unavailable;
			}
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

	private async resolve(
		origin: ProviderReference,
		target: string,
		signal: AbortSignal,
	): Promise<EpisodeSource | null> {
		if (origin.provider === target)
			return { reference: origin, signature: null };
		const current = this.source.current(origin);
		if (
			current?.refreshError?.retryAt &&
			current.refreshError.retryAt > Date.now()
		)
			throw new MetadataError(current.refreshError);
		const own =
			current && !current.stale && !current.refreshError && !current.refreshing
				? current
				: await this.source.get(origin, { signal, refresh: !!current });
		if (own.refreshError) throw new MetadataError(own.refreshError);
		if (!own.data.episodeCount || own.data.format === "MOVIE") return null;
		const [match] = await this.correspondence.verify(
			own,
			{ signal },
			{
				throwOnFailure: true,
				timeoutMs: metadataDefaults.nameVerificationTimeoutMs,
			},
			[target],
		);
		const reference = this.correspondence.alignedPeer(match);
		if (!match || !reference) {
			this.logger?.debug(
				{
					event: "metadata.episodes_unresolved",
					reason: "unverified-numbering",
					provider: origin.provider,
					target,
				},
				"No verified episode correspondence.",
			);
			return null;
		}
		return { reference, signature: signature(match.own.data, match.peer.data) };
	}
}

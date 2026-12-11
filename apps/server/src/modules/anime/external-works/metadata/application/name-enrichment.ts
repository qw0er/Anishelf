import type { Logger } from "pino";
import { metadataDefaults } from "../defaults.js";
import {
	type CachedMetadata,
	type MetadataTitle,
	preferredWorkTitle,
	type ReadOptions,
	type TitleDisplayPreference,
} from "../domain/model.js";
import type { CollaborationEvidence } from "../domain/project-document.js";
import type { WorkDetails, WorkSummary } from "../domain/source-model.js";
import type { EnrichmentContext, MetadataEnricher } from "./enrichment.js";
import {
	type CorrespondenceSource,
	type CorrespondenceVerificationOptions,
	type VerifiedCorrespondence,
	type WorkCorrespondenceOptions,
	WorkCorrespondenceService,
} from "./work-correspondence.js";

interface MetadataNameEnrichmentOptions extends WorkCorrespondenceOptions {
	titleDisplayPreference?: () => TitleDisplayPreference;
}

function hasCoreDetailTitles(titles: readonly MetadataTitle[]): boolean {
	return (
		Boolean(preferredWorkTitle(titles, "native")) &&
		Boolean(preferredWorkTitle(titles, "romaji")) &&
		Boolean(preferredWorkTitle(titles, "english")) &&
		Boolean(preferredWorkTitle(titles, "chinese"))
	);
}

/** Names-only enricher. Never associates identities, fields, episodes or Tracking targets. */
export class MetadataNameEnrichment implements MetadataEnricher {
	readonly capability = "titles";
	readonly policyVersion = metadataDefaults.nameVerificationVersion;
	private readonly correspondence: WorkCorrespondenceService;
	private readonly logger: Logger | undefined;
	private readonly titleDisplayPreference:
		| (() => TitleDisplayPreference)
		| undefined;

	constructor(
		source: WorkCorrespondenceService | CorrespondenceSource,
		logger?: Logger,
		options: MetadataNameEnrichmentOptions = {},
	) {
		this.correspondence =
			source instanceof WorkCorrespondenceService
				? source
				: new WorkCorrespondenceService(source, logger, options);
		this.logger = logger;
		this.titleDisplayPreference = options.titleDisplayPreference;
	}

	cached<T extends WorkSummary>(value: CachedMetadata<T>): CachedMetadata<T> {
		const matches = this.correspondence.cached(value);
		return matches.length ? this.mergeTitles(value, matches) : value;
	}

	/** Persist only a currently valid names-only proof, never just a copied alias list. */
	proof(value: CachedMetadata<WorkDetails>): CollaborationEvidence | undefined {
		const matches = this.correspondence.cached(value);
		const first = matches[0];
		if (!first) return undefined;
		return {
			capability: this.capability,
			verificationVersion: this.policyVersion,
			originSnapshotId: first.own.snapshotId,
			peers: matches.map((match) => ({
				peer: match.peer.data.reference,
				snapshotId: match.peer.snapshotId,
			})),
		};
	}

	async enrich<T extends WorkSummary>(
		value: CachedMetadata<T>,
		options: ReadOptions = {},
		verification: CorrespondenceVerificationOptions = {},
		context?: EnrichmentContext,
	): Promise<CachedMetadata<T>> {
		const cached = this.cached(value);
		if (this.isSatisfied(cached.data.titles, context)) {
			this.logger?.debug(
				{
					event: "metadata.name_enrichment_skipped",
					provider: value.data.reference.provider,
					reason: "already-satisfied",
					surface: context?.surface,
				},
				"Cross-source name enrichment skipped because required titles are already present.",
			);
			return cached;
		}
		await this.correspondence.verify(value, options, verification);
		return this.cached(value);
	}

	private isSatisfied(
		titles: readonly MetadataTitle[],
		context?: EnrichmentContext,
	): boolean {
		if (!context) return false;
		if (context.surface === "search")
			return Boolean(
				this.titleDisplayPreference &&
					preferredWorkTitle(titles, this.titleDisplayPreference()),
			);
		return (
			hasCoreDetailTitles(titles) &&
			(!this.titleDisplayPreference ||
				Boolean(preferredWorkTitle(titles, this.titleDisplayPreference())))
		);
	}

	private mergeTitles<T extends WorkSummary>(
		value: CachedMetadata<T>,
		matches: readonly VerifiedCorrespondence[],
	): CachedMetadata<T> {
		const titles = [...value.data.titles];
		for (const match of matches) {
			for (const title of match.peer.data.titles) {
				const index = titles.findIndex(
					(existing) => existing.value === title.value,
				);
				const searchKind =
					title.kind === "romaji" || title.kind === "english"
						? title.kind
						: undefined;
				const existing = titles[index];
				if (!existing)
					titles.push({
						...title,
						kind: "alias",
						...(searchKind ? { searchKind } : {}),
					});
				else if (
					existing.kind === "alias" &&
					!existing.searchKind &&
					searchKind
				)
					titles[index] = { ...existing, searchKind };
			}
		}
		return { ...value, data: { ...value.data, titles } };
	}
}

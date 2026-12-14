import type { CorrespondenceVerificationOptions } from "../../../../identity/public.js";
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
import type { EnrichmentRequest } from "./enrichment.js";
import type { EnrichmentCoordinator } from "./enrichment-coordinator.js";
import type { createTitleReader } from "./title-reader.js";

function missingTitleRoles(
	titles: readonly MetadataTitle[],
	requested: readonly TitleDisplayPreference[],
): TitleDisplayPreference[] {
	return [...new Set(requested)].filter(
		(role) => !preferredWorkTitle(titles, role),
	);
}

function canSupplyAny(
	supported: readonly TitleDisplayPreference[] | undefined,
	missing: readonly TitleDisplayPreference[],
): boolean {
	if (!supported) return true;
	return missing.some((role) => supported.includes(role));
}

/** Names-only enricher. Never associates identities, fields, episodes or Tracking targets. */
export class MetadataNameEnrichment {
	readonly capability = "titles";
	readonly policyVersion = metadataDefaults.nameVerificationVersion;
	constructor(
		private readonly coordinator: Pick<
			EnrichmentCoordinator,
			"cachedPeers" | "enrich"
		>,
		private readonly reader: ReturnType<typeof createTitleReader>,
	) {}

	cached<T extends WorkSummary>(value: CachedMetadata<T>): CachedMetadata<T> {
		let result = value;
		for (const match of this.coordinator.cachedPeers(value, this.capability)) {
			const snapshot = this.reader.current({
				reference: match.target,
				signature: match.signature,
			});
			if (snapshot?.snapshotId === match.targetSnapshotId)
				result = this.mergeTitles(result, snapshot.data.titles);
		}
		return result;
	}
	/** Persist only a currently valid names-only proof, never just a copied alias list. */
	proof(value: CachedMetadata<WorkDetails>): CollaborationEvidence | undefined {
		const matches = this.coordinator.cachedPeers(value, this.capability);
		const first = matches[0];
		if (!first) return undefined;
		return {
			capability: this.capability,
			verificationVersion: this.policyVersion,
			originSnapshotId: first.originSnapshotId,
			peers: matches.map((match) => ({
				peer: match.target,
				snapshotId: match.targetSnapshotId,
			})),
		};
	}

	async enrich<T extends WorkSummary>(
		value: CachedMetadata<T>,
		options: ReadOptions = {},
		verification: CorrespondenceVerificationOptions = {},
		request?: EnrichmentRequest,
	): Promise<CachedMetadata<T>> {
		const requested = request?.titles;
		if (request && !requested?.length) return this.cached(value);
		let projected = value;
		const merged = new Map<string, string>();
		const missing = () =>
			requested
				? missingTitleRoles(projected.data.titles, requested)
				: undefined;
		const { failures } = await this.coordinator.enrich(
			value.data.reference,
			options,
			{
				capability: this.capability,
				basis: value,
				reader: this.reader.read,
				canSupply: (provider) => provider.search && provider.details,
				needs: (provider) => {
					const roles = missing();
					return (
						!roles ||
						(roles.length > 0 && canSupplyAny(provider.titleRoles, roles))
					);
				},
				merge: (data, snapshotId) => {
					merged.set(data.source.reference.provider, snapshotId);
					projected = this.mergeTitles(projected, data.titles);
				},
			},
			verification,
		);
		if (
			failures.length &&
			verification.throwOnFailure &&
			(!requested || missing()?.length)
		)
			throw failures[0];
		// Reconcile only if verification changed while awaiting another source or there are additional cached aliases.
		const matches = this.coordinator.cachedPeers(value, this.capability);
		if (
			matches.length === merged.size &&
			matches.every(
				(match) => merged.get(match.target.provider) === match.targetSnapshotId,
			)
		)
			return projected;
		return this.cached(value);
	}

	private mergeTitles<T extends WorkSummary>(
		value: CachedMetadata<T>,
		incoming: readonly MetadataTitle[],
	): CachedMetadata<T> {
		const titles = [...value.data.titles];
		for (const title of incoming) {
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
			else if (existing.kind === "alias" && !existing.searchKind && searchKind)
				titles[index] = { ...existing, searchKind };
		}
		return { ...value, data: { ...value.data, titles } };
	}
}

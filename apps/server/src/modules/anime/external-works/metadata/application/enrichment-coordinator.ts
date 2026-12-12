import { workKey } from "@anishelf/contracts/references";
import type { Logger } from "pino";
import { metadataDefaults } from "../defaults.js";
import {
	type CachedMetadata,
	MetadataError,
	type ReadOptions,
} from "../domain/model.js";
import { nameFingerprint } from "../domain/name-correspondence.js";
import type {
	ProviderCapabilities,
	ProviderReference,
	SupplementSource,
	WorkDetails,
	WorkSummary,
} from "../domain/source-model.js";
import type { SupplementPlan } from "../ports.js";
import {
	type CorrespondenceSource,
	type CorrespondenceVerificationOptions,
	type VerifiedCorrespondence,
	type WorkCorrespondenceOptions,
	WorkCorrespondenceService,
} from "./work-correspondence.js";

interface PeerStrategy<T> {
	capability: string;
	missing(): readonly T[];
	canSupply(provider: ProviderCapabilities, missing: readonly T[]): boolean;
	onPeerVerified?(match: VerifiedCorrespondence): Promise<void> | void;
}

interface VerifiedSupplementPlan extends SupplementPlan {
	accepts(
		source: SupplementSource,
		validate: (origin: WorkDetails) => boolean,
	): boolean;
}

interface SupplementPolicy {
	capability: string;
	canSupply(provider: ProviderCapabilities): boolean;
	eligible(work: WorkDetails): boolean;
	alignedEpisodes: boolean;
}

function signature(own: WorkDetails, peer: WorkDetails) {
	return JSON.stringify([nameFingerprint(own), nameFingerprint(peer)]);
}

/** Share verification evidence across independent readers without sharing their refresh lifetimes. */
export class EnrichmentCoordinator {
	readonly correspondence: WorkCorrespondenceService;

	constructor(
		private readonly source: CorrespondenceSource,
		private readonly logger?: Logger,
		options: WorkCorrespondenceOptions = {},
	) {
		this.correspondence = new WorkCorrespondenceService(
			source,
			logger,
			options,
		);
	}

	async resolvePeers<T>(
		value: CachedMetadata<WorkSummary>,
		options: ReadOptions,
		verification: CorrespondenceVerificationOptions,
		strategy?: PeerStrategy<T>,
	): Promise<void> {
		options.signal?.throwIfAborted();
		if (!strategy) {
			await this.correspondence.verify(value, options, verification);
			return;
		}
		const provider = value.data.reference.provider;
		const context = { provider, capability: strategy.capability };
		let missing = strategy.missing();
		if (!missing.length) {
			this.logger?.debug(
				{
					...context,
					event: "metadata.enrichment_skipped",
					reason: "already-satisfied",
				},
				"Requested metadata is already available.",
			);
			return;
		}
		const cached = new Map(
			this.correspondence
				.cached(value)
				.map((match) => [match.peer.data.reference.provider, match]),
		);
		const peers = this.source
			.providers()
			.filter((peer) => peer.key !== provider && peer.search && peer.details);
		// Consume verified peers first. Preserve registration order within each group.
		const ordered = peers.sort(
			(a, b) => Number(cached.has(b.key)) - Number(cached.has(a.key)),
		);
		let firstError: unknown;
		for (const peer of ordered) {
			options.signal?.throwIfAborted();

			if (!strategy.canSupply(peer, missing)) continue;
			const existing = cached.get(peer.key);
			if (existing && !strategy.onPeerVerified) continue;
			if (!existing && options.cachedOnly) continue;
			try {
				const match =
					existing ??
					(
						await this.correspondence.verify(
							value,
							options,
							{ ...verification, throwOnFailure: true },
							[peer.key],
						)
					)[0];
				if (!match) continue;
				await strategy.onPeerVerified?.(match);
				options.signal?.throwIfAborted();
				missing = strategy.missing();
				if (!missing.length) {
					this.logger?.debug(
						{
							...context,
							event: "metadata.enrichment_satisfied",
							matchedPeer: peer.key,
							fromCache: !!existing,
						},
						"Verified peer supplied requested metadata.",
					);
					return;
				}
			} catch (error) {
				options.signal?.throwIfAborted();
				firstError ??= error;
				missing = strategy.missing();
				if (!missing.length) return;
			}
		}
		if (firstError !== undefined && verification.throwOnFailure)
			throw firstError;
		this.logger?.debug(
			{
				...context,
				event: "metadata.enrichment_unresolved",
				missingCount: missing.length,
			},
			"No remaining peer could supply requested metadata.",
		);
	}

	/** Select a single provider before cache lookup. Resolve its identity only on cache miss or refresh. */
	plan(
		origin: ProviderReference,
		policy: SupplementPolicy,
	): VerifiedSupplementPlan | null {
		const candidates = this.source
			.providers()
			.filter((provider) => policy.canSupply(provider));
		const primary = candidates.find(
			(provider) => provider.key === origin.provider,
		);
		const target =
			primary ?? (candidates.length === 1 ? candidates[0] : undefined);
		if (!target) {
			this.logger?.debug(
				{
					event: "metadata.enrichment_skipped",
					capability: policy.capability,
					provider: origin.provider,
					reason: candidates.length ? "ambiguous-providers" : "no-capable-peer",
				},
				"No unique metadata provider selected.",
			);
			return null;
		}
		return {
			origin,
			verificationVersion: metadataDefaults.nameVerificationVersion,
			providerKey: target.key,
			resolve: async (
				signal: AbortSignal,
			): Promise<SupplementSource | null> => {
				signal.throwIfAborted();
				if (primary) return { reference: origin, signature: null };
				const own = await this.freshOrigin(origin, signal);
				if (!policy.eligible(own.data)) return null;
				let resolved: SupplementSource | null = null;
				await this.resolvePeers(
					own,
					{ signal },
					{
						throwOnFailure: true,
						timeoutMs: metadataDefaults.nameVerificationTimeoutMs,
					},
					{
						capability: policy.capability,
						missing: () => (resolved ? [] : [policy.capability]),
						canSupply: (provider) => provider.key === target.key,
						onPeerVerified: (match) => {
							if (
								policy.alignedEpisodes &&
								!this.correspondence.alignedPeer(match)
							)
								return;
							resolved = {
								reference: match.peer.data.reference,
								signature: signature(match.own.data, match.peer.data),
							};
						},
					},
				);
				return resolved;
			},
			accepts: (
				source: SupplementSource,
				validate: (origin: WorkDetails) => boolean,
			): boolean => {
				if (source.reference.provider !== target.key) return false;
				if (primary) return workKey(source.reference) === workKey(origin);
				const own = this.source.current(origin);
				const peer = this.source.current(source.reference);
				// Stale but unchanged evidence remains useful during outages and after restart.
				const valid =
					!!own &&
					!!peer &&
					source.signature === signature(own.data, peer.data) &&
					policy.eligible(own.data) &&
					(!policy.alignedEpisodes ||
						!!this.correspondence.alignedPeer({ own, peer })) &&
					validate(own.data);
				if (!valid)
					this.logger?.debug(
						{
							event: "metadata.enrichment_rejected",
							capability: policy.capability,
							provider: origin.provider,
							target: target.key,
							reason: "changed-evidence",
						},
						"Ignoring supplemental data with invalid evidence.",
					);
				return valid;
			},
		};
	}

	private async freshOrigin(origin: ProviderReference, signal: AbortSignal) {
		const current = this.source.current(origin);
		if (
			current?.refreshError?.retryAt &&
			current.refreshError.retryAt > Date.now()
		)
			throw new MetadataError(current.refreshError);
		if (
			current &&
			!current.stale &&
			!current.refreshError &&
			!current.refreshing
		)
			return current;
		const own = await this.source.get(origin, { signal, refresh: !!current });
		if (own.refreshError) throw new MetadataError(own.refreshError);
		return own;
	}
}

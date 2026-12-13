import { workKey } from "@anishelf/contracts/references";
import type { Logger } from "pino";
import { metadataDefaults } from "../defaults.js";
import {
	type CachedMetadata,
	MetadataError,
	type ReadOptions,
} from "../domain/model.js";
import type {
	EnrichmentCapability,
	MetadataCapabilities,
	ProviderCapabilities,
	ProviderReference,
	WorkSummary,
} from "../domain/source-model.js";
import type { SupplementPlan } from "../ports.js";
import type { MetadataEnricher } from "./enrichment.js";
import type {
	CorrespondenceSource,
	CorrespondenceVerificationOptions,
	WorkCorrespondenceService,
} from "./work-correspondence.js";

/** Share verification evidence across independent readers without sharing their refresh lifetimes. */
export class EnrichmentCoordinator {
	constructor(
		private readonly source: Pick<
			CorrespondenceSource,
			"providers" | "current" | "get"
		>,
		private readonly correspondence: Pick<
			WorkCorrespondenceService,
			"verify" | "restore" | "cached"
		>,
		private readonly logger?: Logger,
	) {}

	cachedPeers(
		value: CachedMetadata<WorkSummary>,
		capability: EnrichmentCapability,
	) {
		const matches = this.correspondence.cached(value);
		if (matches.length < 2) return matches;
		const order = this.ordered(capability, value.data.reference.provider).map(
			(p) => p.key,
		);
		return matches.sort(
			(a, b) =>
				order.indexOf(a.target.provider) - order.indexOf(b.target.provider),
		);
	}

	async enrich<K extends EnrichmentCapability>(
		origin: ProviderReference,
		options: ReadOptions,
		policy: MetadataEnricher<K>,
		verification: CorrespondenceVerificationOptions = {},
	) {
		const snapshots: CachedMetadata<MetadataCapabilities[K]>[] = [];
		const failures: unknown[] = [];
		let merged = false;
		const { capability, basis } = policy;
		for (const provider of this.ordered(capability, origin.provider)) {
			options.signal?.throwIfAborted();
			const primary = provider.key === origin.provider;
			if (primary && basis) continue;
			if (!policy.canSupply(provider)) continue;
			if (
				!primary &&
				!policy.needs(
					provider,
					basis?.data ?? this.source.current(origin)?.data,
				)
			)
				continue;
			const plan = this.plan(
				origin,
				provider.key,
				policy,
				options,
				verification,
			);
			let result: CachedMetadata<MetadataCapabilities[K]> | null;
			try {
				result = await policy.reader(plan, options);
			} catch (error) {
				options.signal?.throwIfAborted();
				if (
					error instanceof MetadataError &&
					(error.failure.code === "storage-unavailable" ||
						error.failure.code === "invalid-request")
				)
					throw error;
				failures.push(error);
				this.logger?.debug(
					{
						event: "metadata.enrichment_candidate_failed",
						capability,
						provider: provider.key,
						cachedOnly: !!options.cachedOnly,
					},
					"Continuing with remaining metadata providers.",
				);
				continue;
			}
			options.signal?.throwIfAborted();
			if (!result) continue;
			snapshots.push(result);
			const { data } = result;
			const { source } = data;
			if (!source || source.reference.provider !== provider.key) continue;
			if (primary) {
				if (workKey(source.reference) !== workKey(origin)) continue;
			} else {
				const match = this.correspondence.restore(
					origin,
					source.reference,
					source.signature,
				);
				if (
					!match ||
					(policy.accepts && !policy.accepts(match)) ||
					(policy.validate && !policy.validate(data, match))
				) {
					this.logger?.debug(
						{
							event: "metadata.enrichment_rejected",
							capability,
							provider: provider.key,
						},
						"Ignoring unverified supplemental metadata.",
					);
					continue;
				}
			}
			policy.merge(data, result.snapshotId);
			merged = true;
			this.logger?.trace(
				{
					event: "metadata.enrichment_merged",
					capability,
					provider: provider.key,
					primary,
				},
				"Merged metadata capability.",
			);
		}
		options.signal?.throwIfAborted();
		if (!basis && !merged && failures.length) throw failures[0];
		return { snapshots, failures };
	}

	private ordered(capability: EnrichmentCapability, origin: string) {
		const priority = (p: ProviderCapabilities) =>
			p.enrichmentPriority?.[capability] ?? 0;
		return [...this.source.providers()].sort(
			(a, b) =>
				Number(b.key === origin) - Number(a.key === origin) ||
				priority(b) - priority(a),
		);
	}

	private plan<K extends EnrichmentCapability>(
		origin: ProviderReference,
		providerKey: string,
		policy: MetadataEnricher<K>,
		options: ReadOptions,
		verification: CorrespondenceVerificationOptions,
	): SupplementPlan {
		return {
			origin,
			providerKey,
			verificationVersion: metadataDefaults.nameVerificationVersion,
			resolve: async (signal) => {
				signal.throwIfAborted();
				if (origin.provider === providerKey)
					return { reference: origin, signature: null };
				const own =
					policy.basis ??
					(options.cachedOnly
						? this.source.current(origin)
						: await this.freshOrigin(origin, signal));
				if (!own) return null;
				if (policy.eligible && !policy.eligible(own.data)) return null;
				const [match] = await this.correspondence.verify(
					own,
					{ ...options, signal },
					{ ...verification, throwOnFailure: true },
					[providerKey],
				);
				if (!match || (policy.accepts && !policy.accepts(match))) return null;
				return { reference: match.target, signature: match.signature };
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

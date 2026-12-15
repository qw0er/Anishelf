import {
	type ExternalWorkReference,
	workKey,
	workReference,
} from "@anishelf/contracts/references";

import { LRUCache } from "lru-cache";
import type { Logger } from "pino";
import { DomainError } from "../../../shared/errors.js";
import type { TrackingStatus } from "../domain/model.js";
import type {
	TrackingBindingRecord,
	TrackingBindingStore,
	TrackingCorrespondencePort,
	TrackingOfflineCandidatePort,
	TrackingTargetMetadataPort,
} from "../ports.js";
import type {
	TrackingBindingInspection,
	TrackingBindingRecommendation,
	TrackingBindingSummary,
	TrackingBindingsApi,
} from "../public.js";

const MIN_OFFSET = -5000;
const MAX_OFFSET = 5000;
const MAX_RECOMMENDATIONS = 5;
const MAX_WARM_PENDING = 6;
const WARM_RETRY_MS = 15 * 60_000;

function parseSourceReference(sourceKey: string): ExternalWorkReference {
	try {
		return workReference(sourceKey);
	} catch {
		throw new DomainError("INVALID_REQUEST", "Invalid anime work identity.");
	}
}

function validateOffset(offset: number | undefined): number {
	const value = offset ?? 0;
	if (
		!Number.isSafeInteger(value) ||
		value < MIN_OFFSET ||
		value > MAX_OFFSET
	) {
		throw new DomainError(
			"INVALID_REQUEST",
			`Episode offset must be an integer between ${MIN_OFFSET} and ${MAX_OFFSET}.`,
		);
	}
	return value;
}

export interface TrackingBindingServiceOptions {
	store: TrackingBindingStore;
	status: () => TrackingStatus;
	accountSignal?: () => AbortSignal;
	correspondence?: TrackingCorrespondencePort | undefined;
	offlineCandidates?: TrackingOfflineCandidatePort | undefined;
	targetMetadata?: TrackingTargetMetadataPort | undefined;
	logger?: Logger | undefined;
	now?: () => number;
}

export class TrackingBindingService implements TrackingBindingsApi {
	private readonly warming = new Set<string>();
	private readonly warmMisses = new LRUCache<string, true>({
		max: 5_000,
		ttl: WARM_RETRY_MS,
	});

	constructor(private readonly options: TrackingBindingServiceOptions) {}

	private bindingProvider(targetProvider?: string): string {
		const { key: provider, capabilities } = this.options.status().provider;
		if (!capabilities.supportsBinding)
			throw new DomainError(
				"INVALID_REQUEST",
				"This backend does not support cross-provider bindings.",
			);
		if (targetProvider !== undefined && targetProvider !== provider)
			throw new DomainError(
				"TRACKING_CONFLICT",
				"Tracking backend changed. Retry.",
			);
		return provider;
	}

	private signal(request?: AbortSignal): AbortSignal | undefined {
		const account = this.options.accountSignal?.();
		return request && account
			? AbortSignal.any([request, account])
			: (request ?? account);
	}

	resolveSync(
		sourceKey: string,
		targetProvider?: string,
	): TrackingBindingSummary {
		const provider = this.bindingProvider(targetProvider);
		return this.project(sourceKey, provider, () =>
			this.options.store.get(sourceKey, provider),
		);
	}
	resolveMany(keys: readonly string[], targetProvider: string) {
		const provider = this.bindingProvider(targetProvider);
		let manual: ReadonlyMap<string, TrackingBindingRecord> | undefined;
		return new Map(
			keys.map((key) => [
				key,
				this.project(key, provider, () => {
					manual ??= this.options.store.forProvider(provider);
					return manual.get(key) ?? null;
				}),
			]),
		);
	}
	private project(
		sourceKey: string,
		provider: string,
		readManual: () => TrackingBindingRecord | null,
	): TrackingBindingSummary {
		const sourceRef = parseSourceReference(sourceKey);
		if (sourceRef.provider === provider) {
			return {
				mode: "same-provider",
				sourceKey,
				targetProvider: provider,
				targetMediaId: sourceKey,
				targetTitle: null,
				episodeOffset: 0,
			};
		}

		const manual = readManual();
		if (manual) {
			return {
				mode: "manual",
				sourceKey,
				targetProvider: provider,
				targetMediaId: manual.targetMediaId,
				targetTitle: null,
				episodeOffset: manual.episodeOffset,
			};
		}

		const autoPeer = this.options.correspondence?.cachedPeer(
			sourceRef,
			provider,
		);
		if (autoPeer) {
			return {
				mode: "automatic",
				sourceKey,
				targetProvider: provider,
				targetMediaId: workKey(autoPeer),
				targetTitle: null,
				episodeOffset: 0,
			};
		}

		return {
			mode: "unmapped",
			sourceKey,
			targetProvider: provider,
			targetMediaId: null,
			targetTitle: null,
			episodeOffset: 0,
		};
	}

	async resolve(
		sourceKey: string,
		options?: {
			targetProvider?: string | undefined;
			signal?: AbortSignal | undefined;
			timeoutMs?: number | undefined;
		},
	): Promise<TrackingBindingSummary> {
		const provider = this.bindingProvider(options?.targetProvider);
		const signal = this.signal(options?.signal);
		const syncResult = this.resolveSync(sourceKey, provider);
		if (syncResult.mode !== "unmapped") {
			return await this.withCachedTitle(syncResult);
		}

		const sourceRef = parseSourceReference(sourceKey);
		const verified = await this.options.correspondence?.verifyPeer(
			sourceRef,
			provider,
			{
				...(signal ? { signal } : {}),
				...(options?.timeoutMs !== undefined
					? { timeoutMs: options.timeoutMs }
					: {}),
			},
		);
		signal?.throwIfAborted();
		const latest = this.resolveSync(sourceKey, provider);
		if (latest.mode === "manual") return await this.withCachedTitle(latest);
		if (verified) {
			const targetMediaId = workKey(verified);
			this.options.logger?.debug(
				{
					event: "tracking.cross_provider_auto_resolved",
					sourceKey,
					targetProvider: provider,
					targetMediaId,
				},
				"Cross-provider tracking target resolved automatically.",
			);
			return await this.withCachedTitle({
				mode: "automatic",
				sourceKey,
				targetProvider: provider,
				targetMediaId,
				targetTitle: null,
				episodeOffset: 0,
			});
		}

		return latest;
	}

	warm(sourceKeys: readonly string[], targetProvider?: string): void {
		if (!this.options.correspondence || !sourceKeys.length) return;
		const provider = this.bindingProvider(targetProvider);
		const signal = this.signal();
		for (const sourceKey of sourceKeys) {
			if (this.warming.size >= MAX_WARM_PENDING) break;
			const warmKey = `${sourceKey}\0${provider}`;
			if (this.warming.has(warmKey) || this.warmMisses.has(warmKey)) continue;
			let sourceRef: ExternalWorkReference;
			try {
				sourceRef = workReference(sourceKey);
			} catch {
				continue;
			}
			if (sourceRef.provider === provider) continue;
			if (this.resolveSync(sourceKey, provider).mode !== "unmapped") continue;
			this.warming.add(warmKey);
			void this.options.correspondence
				.verifyPeer(sourceRef, provider, {
					timeoutMs: 4_000,
					...(signal ? { signal } : {}),
				})
				.catch((err: unknown) => {
					this.options.logger?.debug(
						{
							event: "tracking.binding_warm_failed",
							sourceKey,
							targetProvider: provider,
							err,
						},
						"Could not warm cross-provider tracking correspondence.",
					);
					return null;
				})
				.then((peer) => {
					if (!peer && !signal?.aborted) this.warmMisses.set(warmKey, true);
					this.warming.delete(warmKey);
				});
		}
	}

	async inspect(
		sourceKey: string,
		options?: { signal?: AbortSignal | undefined },
	): Promise<TrackingBindingInspection> {
		const sourceRef = parseSourceReference(sourceKey);
		const provider = this.bindingProvider();
		const signal = this.signal(options?.signal);
		let binding = await this.resolve(sourceKey, {
			targetProvider: provider,
			...(signal ? { signal } : {}),
		});
		signal?.throwIfAborted();
		if (binding.targetMediaId && !binding.targetTitle) {
			try {
				const summary = await this.options.targetMetadata?.summary(
					workReference(binding.targetMediaId),
					{ ...(signal ? { signal } : {}) },
				);
				if (summary?.title) {
					binding = { ...binding, targetTitle: summary.title };
				}
			} catch {
				/* Keep targetTitle null when metadata is temporarily unavailable. */
			}
		}
		signal?.throwIfAborted();

		const recommendations: TrackingBindingRecommendation[] = [];
		if (sourceRef.provider !== provider && this.options.offlineCandidates) {
			const lookup = this.options.offlineCandidates.lookup(sourceRef, provider);
			const seenIds = new Set<string>();
			const unique = lookup.candidates.filter((candidate) => {
				if (seenIds.has(candidate.id)) return false;
				seenIds.add(candidate.id);
				return true;
			});
			const limited = unique.slice(0, MAX_RECOMMENDATIONS);
			const summaries = await Promise.all(
				limited.map(async (candidate) => {
					const ref: ExternalWorkReference = {
						provider,
						mediaType: "anime",
						id: candidate.id,
					};
					const summary = await this.options.targetMetadata
						?.summary(ref, {
							...(signal ? { signal } : {}),
						})
						.catch(() => null);
					return { candidate, ref, summary: summary ?? null };
				}),
			);
			for (const { candidate, ref, summary } of summaries) {
				recommendations.push({
					mediaId: workKey(ref),
					provider,
					id: candidate.id,
					title: summary?.title ?? null,
					year: summary?.year ?? null,
					format: summary?.format ?? null,
					episodeCount: summary?.episodeCount ?? null,
					coverUrl: summary?.coverUrl ?? null,
					episodeOffset: validateRecommendationOffset(candidate.episodeOffset),
					datasets: [...candidate.datasets],
					hopCount: candidate.hopCount,
				});
			}
		}

		signal?.throwIfAborted();
		return { binding, recommendations };
	}

	async save(
		sourceKey: string,
		input: { target: string; episodeOffset?: number | undefined },
		options?: { signal?: AbortSignal | undefined },
	): Promise<TrackingBindingInspection> {
		const sourceRef = parseSourceReference(sourceKey);
		const provider = this.bindingProvider();
		if (sourceRef.provider === provider) {
			throw new DomainError(
				"INVALID_REQUEST",
				"Works from the active tracking provider do not need manual binding.",
			);
		}
		if (!this.options.targetMetadata) {
			throw new DomainError(
				"TRACKING_UNAVAILABLE",
				"Target metadata resolution is unavailable.",
			);
		}
		const targetRef = this.options.targetMetadata.resolveExternalReference(
			input.target,
			provider,
		);
		if (targetRef.provider !== provider) {
			throw new DomainError(
				"INVALID_REQUEST",
				`Target must belong to the active tracking provider (${provider}).`,
			);
		}
		const targetMediaId = workKey(targetRef);
		const episodeOffset = validateOffset(input.episodeOffset);
		const now = (this.options.now ?? Date.now)();
		const existing = this.options.store.get(sourceKey, provider);
		this.options.store.save({
			sourceKey,
			targetProvider: provider,
			targetMediaId,
			episodeOffset,
			createdAt: existing?.createdAt ?? now,
			updatedAt: now,
		});
		this.options.logger?.info(
			{
				event: "tracking.binding_saved",
				sourceKey,
				targetProvider: provider,
				targetMediaId,
				episodeOffset,
			},
			"Manual cross-provider tracking binding saved.",
		);
		return this.inspect(sourceKey, options);
	}

	async remove(
		sourceKey: string,
		options?: { signal?: AbortSignal | undefined },
	): Promise<TrackingBindingInspection> {
		parseSourceReference(sourceKey);
		const provider = this.bindingProvider();
		const removed = this.options.store.remove(sourceKey, provider);
		if (removed) {
			this.options.logger?.info(
				{
					event: "tracking.binding_removed",
					sourceKey,
					targetProvider: provider,
				},
				"Manual cross-provider tracking binding removed.",
			);
		}
		return this.inspect(sourceKey, options);
	}

	private async withCachedTitle(
		binding: TrackingBindingSummary,
	): Promise<TrackingBindingSummary> {
		if (
			!binding.targetMediaId ||
			binding.mode === "same-provider" ||
			!this.options.targetMetadata
		) {
			return binding;
		}
		try {
			const summary = await this.options.targetMetadata.summary(
				workReference(binding.targetMediaId),
				{ cachedOnly: true },
			);
			return summary?.title
				? { ...binding, targetTitle: summary.title }
				: binding;
		} catch {
			return binding;
		}
	}
}

function validateRecommendationOffset(offset: number | null): number {
	if (
		offset === null ||
		!Number.isSafeInteger(offset) ||
		offset < MIN_OFFSET ||
		offset > MAX_OFFSET
	) {
		return 0;
	}
	return offset;
}

import { workKey } from "@anishelf/contracts/references";
import { LRUCache } from "lru-cache";
import type { Logger } from "pino";
import { abortable } from "../../../../../shared/abortable.js";
import { metadataDefaults } from "../defaults.js";
import {
	type CachedMetadata,
	MetadataError,
	type ReadOptions,
} from "../domain/model.js";
import {
	nameCorrespondence,
	nameFingerprint,
	relatedNames,
} from "../domain/name-correspondence.js";
import type {
	ProviderCapabilities,
	WorkDetails,
	WorkSummary,
} from "../domain/source-model.js";
import type {
	OfflineCorrespondenceLookup,
	SourceMetadataApi,
} from "../ports.js";

const normalizeName = (value: string) =>
	value.normalize("NFKC").trim().replace(/\s+/gu, " ");
const native = (work: WorkSummary) =>
	normalizeName(
		work.titles.find((title) => title.kind === "native")?.value ?? "",
	);

/** Only source-declared primary title roles can establish correspondence. */
function explicitNames(work: WorkSummary): string[] {
	return [
		...new Set(
			work.titles
				.filter(
					(title) =>
						title.kind === "native" ||
						title.kind === "english" ||
						title.kind === "romaji",
				)
				.map((title) => normalizeName(title.value))
				.filter(Boolean),
		),
	];
}

const fresh = (value: CachedMetadata<unknown>) =>
	!value.stale && !value.refreshing && !value.refreshError;
const trackingVerificationTimeoutMs = 4_000;

function supportsAlignedEpisodes(
	lookup: ReturnType<OfflineCorrespondenceLookup["lookup"]> | undefined,
	targetId: string,
): boolean {
	if (!lookup) return true;
	return (
		!lookup.conflicted &&
		lookup.candidates.every(
			(candidate) =>
				candidate.id === targetId &&
				(candidate.episodeOffset == null || candidate.episodeOffset === 0) &&
				(!candidate.episodeRanges ||
					(candidate.episodeOffset === 0 &&
						Object.entries(candidate.episodeRanges).every(
							([from, to]) => from === to,
						))),
		)
	);
}

interface Evidence {
	ownSignature: string;
	peerSignature: string;
	peer: WorkDetails["reference"];
	expiresAt: number;
}

export type CorrespondenceSource = Pick<
	SourceMetadataApi,
	"get" | "current" | "search" | "providers"
>;

export interface WorkCorrespondenceOptions {
	freshMs?: number;
	maxEntries?: number;
	offlineMappings?: OfflineCorrespondenceLookup;
}

export interface CorrespondenceVerificationOptions {
	timeoutMs?: number;
	throwOnFailure?: boolean;
}

export interface VerifiedCorrespondence {
	own: CachedMetadata<WorkDetails>;
	peer: CachedMetadata<WorkDetails>;
	policyVersion: string;
}

/** Verifies bidirectional unique correspondence across registered metadata providers. */
export class WorkCorrespondenceService {
	private readonly freshMs: number;
	private readonly offlineMappings: OfflineCorrespondenceLookup | undefined;
	private readonly evidence: LRUCache<string, Evidence>;
	private readonly pending = new Map<string, Promise<void>>();

	constructor(
		private readonly source: CorrespondenceSource,
		private readonly logger?: Logger,
		options: WorkCorrespondenceOptions = {},
	) {
		this.freshMs = options.freshMs ?? metadataDefaults.nameEvidenceFreshMs;
		this.offlineMappings = options.offlineMappings;
		this.evidence = new LRUCache<string, Evidence>({
			max: options.maxEntries ?? metadataDefaults.nameEvidenceMaximumEntries,
			ttl: this.freshMs,
		});
	}

	async resolvePeers<TNeed>(
		value: CachedMetadata<WorkSummary>,
		options: ReadOptions,
		verification: CorrespondenceVerificationOptions,
		strategy: {
			capability: string;
			missing(): readonly TNeed[];
			canSupply(
				provider: ProviderCapabilities,
				missing: readonly TNeed[],
			): boolean;
			onPeerVerified?(match: VerifiedCorrespondence): Promise<void> | void;
		},
	): Promise<VerifiedCorrespondence[]> {
		let missing = strategy.missing();
		if (!missing.length) {
			this.logger?.debug(
				{
					event: "metadata.enrichment_skipped",
					capability: strategy.capability,
					provider: value.data.reference.provider,
					reason: "already-satisfied",
				},
				"Cross-source enrichment skipped because requested data is already present.",
			);
			return this.cached(value);
		}

		const providerList = this.source.providers();
		const providerByKey = new Map(
			providerList.map((provider) => [provider.key, provider]),
		);
		const cachedMatches = this.cached(value);
		let firstError: unknown;

		if (strategy.onPeerVerified) {
			for (const match of cachedMatches) {
				if (!missing.length) break;
				const peerProvider = providerByKey.get(
					match.peer.data.reference.provider,
				);
				if (!peerProvider || !strategy.canSupply(peerProvider, missing))
					continue;
				try {
					await strategy.onPeerVerified(match);
					missing = strategy.missing();
					if (!missing.length) {
						this.logger?.debug(
							{
								event: "metadata.enrichment_satisfied",
								capability: strategy.capability,
								provider: value.data.reference.provider,
								matchedPeer: peerProvider.key,
								fromCache: true,
							},
							"Cross-source enrichment satisfied from cached correspondence and stopped.",
						);
						return this.cached(value);
					}
				} catch (error) {
					if (options.signal?.aborted) throw error;
					firstError ??= error;
				}
			}
		}

		const cachedPeers = new Set(
			cachedMatches.map((match) => match.peer.data.reference.provider),
		);
		const capablePeers = providerList.filter(
			(provider) =>
				provider.key !== value.data.reference.provider &&
				provider.search &&
				provider.details &&
				!cachedPeers.has(provider.key) &&
				strategy.canSupply(provider, missing),
		);
		if (!capablePeers.length) {
			this.logger?.debug(
				{
					event: "metadata.enrichment_skipped",
					capability: strategy.capability,
					provider: value.data.reference.provider,
					reason: "no-capable-peer",
					missingCount: missing.length,
				},
				"Cross-source enrichment skipped because no eligible peer supplies missing data.",
			);
			if (firstError !== undefined && verification.throwOnFailure)
				throw firstError;
			return this.cached(value);
		}

		for (let index = 0; index < capablePeers.length; index++) {
			const peer = capablePeers[index];
			if (!peer || !missing.length) break;
			if (!strategy.canSupply(peer, missing)) continue;
			try {
				const matches = await this.verify(
					value,
					options,
					{ ...verification, throwOnFailure: true },
					[peer.key],
				);
				const match = matches[0];
				if (match && strategy.onPeerVerified)
					await strategy.onPeerVerified(match);
				missing = strategy.missing();
				if (!missing.length) {
					this.logger?.debug(
						{
							event: "metadata.enrichment_satisfied",
							capability: strategy.capability,
							provider: value.data.reference.provider,
							matchedPeer: peer.key,
							skippedPeers: capablePeers.length - index - 1,
						},
						"Cross-source enrichment satisfied requested data and stopped.",
					);
					break;
				}
			} catch (error) {
				if (options.signal?.aborted) throw error;
				firstError ??= error;
			}
		}

		if (
			missing.length > 0 &&
			firstError !== undefined &&
			verification.throwOnFailure
		)
			throw firstError;
		return this.cached(value);
	}

	cached(
		value: CachedMetadata<WorkSummary>,
		peerProviders?: readonly string[],
	): VerifiedCorrespondence[] {
		if (!fresh(value)) return [];
		const own = this.source.current(value.data.reference);
		if (
			!own ||
			!fresh(own) ||
			native(value.data) !== native(own.data) ||
			value.data.format !== own.data.format ||
			value.data.episodeCount !== own.data.episodeCount
		)
			return [];
		const ownSignature = nameFingerprint(own.data);
		if (!ownSignature) return [];

		const peers = this.eligiblePeers(
			value.data.reference.provider,
			peerProviders,
		);
		const now = Date.now();
		const matches: VerifiedCorrespondence[] = [];
		for (const peerProvider of peers) {
			const cacheKey = this.cacheKey(value.data.reference, peerProvider);
			const entry = this.evidence.get(cacheKey);
			if (!entry) continue;
			if (entry.expiresAt <= now) {
				this.evidence.delete(cacheKey);
				this.logger?.debug(
					{
						event: "metadata.name_evidence_expired",
						provider: value.data.reference.provider,
						peerProvider,
					},
					"Cached cross-source correspondence expired.",
				);
				continue;
			}
			const peer = this.source.current(entry.peer);
			if (
				!peer ||
				!fresh(peer) ||
				ownSignature !== entry.ownSignature ||
				nameFingerprint(peer.data) !== entry.peerSignature
			)
				continue;
			matches.push({
				own,
				peer,
				policyVersion: metadataDefaults.nameVerificationVersion,
			});
		}
		return matches;
	}

	async verify(
		value: CachedMetadata<WorkSummary>,
		options: ReadOptions = {},
		verification: CorrespondenceVerificationOptions = {},
		peerProviders?: readonly string[],
	): Promise<VerifiedCorrespondence[]> {
		const peers = this.eligiblePeers(
			value.data.reference.provider,
			peerProviders,
		);
		if (!peers.length || !explicitNames(value.data).length || !fresh(value))
			return [];
		const cached = this.cached(value, peers);
		const cachedProviders = new Set(
			cached.map((match) => match.peer.data.reference.provider),
		);
		const missingPeers = peers.filter((key) => !cachedProviders.has(key));
		if (!missingPeers.length || options.cachedOnly) return cached;

		options.signal?.throwIfAborted();
		const pendingKey = `${workKey(value.data.reference)}\0${missingPeers.join(",")}`;
		let task = this.pending.get(pendingKey);
		if (!task) {
			// A foreground subscriber must not shorten or cancel a shared background verification.
			task = this.verifyPeers(value.data, missingPeers, {
				signal: AbortSignal.timeout(metadataDefaults.nameVerificationTimeoutMs),
			}).finally(() => this.pending.delete(pendingKey));
			this.pending.set(pendingKey, task);
		}
		const signal = AbortSignal.any([
			AbortSignal.timeout(verification.timeoutMs ?? 5000),
			...(options.signal ? [options.signal] : []),
		]);
		try {
			await abortable(task, signal);
		} catch (error) {
			this.logger?.debug(
				{
					event: "metadata.name_enrichment_skipped",
					provider: value.data.reference.provider,
					reason: signal.aborted ? "cancelled-or-timeout" : "source-failure",
					err: error,
				},
				"Optional cross-source correspondence verification did not complete.",
			);
			options.signal?.throwIfAborted();
			if (verification.throwOnFailure) throw error;
		}
		options.signal?.throwIfAborted();
		return this.cached(value, peers);
	}

	cachedTrackingPeer(
		reference: WorkDetails["reference"],
		targetProvider: string,
	): WorkDetails["reference"] | null {
		const current = this.source.current(reference);
		return current
			? this.trackingPeer(this.cached(current, [targetProvider])[0])
			: null;
	}

	async verifyTrackingPeer(
		reference: WorkDetails["reference"],
		targetProvider: string,
		options?: {
			signal?: AbortSignal | undefined;
			timeoutMs?: number | undefined;
		},
	): Promise<WorkDetails["reference"] | null> {
		const timeoutMs = options?.timeoutMs ?? trackingVerificationTimeoutMs;
		const timeout = AbortSignal.timeout(timeoutMs);
		const signal = options?.signal
			? AbortSignal.any([options.signal, timeout])
			: timeout;
		try {
			signal.throwIfAborted();
			const current = this.source.current(reference);
			const retryAt = current?.refreshError?.retryAt;
			if (retryAt && retryAt > Date.now()) return null;
			const work =
				current && fresh(current)
					? current
					: await this.source.get(reference, {
							signal,
							refresh: current !== null,
						});
			const matches = await this.verify(work, { signal }, { timeoutMs }, [
				targetProvider,
			]);
			return this.trackingPeer(matches[0]);
		} catch (err) {
			options?.signal?.throwIfAborted();
			this.logger?.debug(
				{
					event: "metadata.tracking_verification_failed",
					source: workKey(reference),
					targetProvider,
					err,
				},
				"Could not verify cross-provider tracking correspondence.",
			);
			return null;
		}
	}

	/** A verified work match can still use different episode numbering. */
	private trackingPeer(
		match: VerifiedCorrespondence | undefined,
	): WorkDetails["reference"] | null {
		if (!match) return null;
		const { reference: own, episodeCount } = match.own.data;
		const { reference: peer, episodeCount: peerCount } = match.peer.data;
		if (
			episodeCount === null ||
			episodeCount <= 0 ||
			episodeCount !== peerCount ||
			!supportsAlignedEpisodes(
				this.offlineMappings?.lookup(own, peer.provider),
				peer.id,
			) ||
			!supportsAlignedEpisodes(
				this.offlineMappings?.lookup(peer, own.provider),
				own.id,
			)
		) {
			this.logger?.trace(
				{
					event: "metadata.tracking_episode_numbering_unverified",
					source: workKey(own),
					target: workKey(peer),
				},
				"Verified metadata match needs a manual tracking binding for episode numbering.",
			);
			return null;
		}
		return peer;
	}

	private cacheKey(
		reference: WorkSummary["reference"],
		peerProvider: string,
	): string {
		return `${workKey(reference)}\0${peerProvider}`;
	}

	private eligiblePeers(
		originProvider: string,
		requested?: readonly string[],
	): string[] {
		const allowed = requested ? new Set(requested) : null;
		return this.source
			.providers()
			.filter(
				(provider) =>
					provider.key !== originProvider &&
					provider.search &&
					provider.details &&
					(!allowed || allowed.has(provider.key)),
			)
			.map((provider) => provider.key);
	}

	private async candidates(
		provider: string,
		origin: WorkDetails,
		options: ReadOptions,
		read: Pick<SourceMetadataApi, "search" | "get">,
	): Promise<WorkDetails[] | null> {
		const results = await Promise.all(
			explicitNames(origin).map(async (query) => {
				const request = { provider, query, page: 1, perPage: 50 };
				const value = await read.search(request, options);
				return !fresh(value) && !value.refreshError && !options.cachedOnly
					? read.search(request, { ...options, refresh: true })
					: value;
			}),
		);
		const searchFailure = results.find(
			(result) => result.refreshError,
		)?.refreshError;
		if (searchFailure) throw new MetadataError(searchFailure);
		// A partial search cannot establish that the correspondence is unique.
		if (results.some((result) => !fresh(result) || result.data.hasNextPage))
			return null;
		const unique = new Map(
			results
				.flatMap((result) => result.data.items)
				.filter((work) => relatedNames(work, origin))
				.map((work) => [workKey(work.reference), work]),
		);
		if (unique.size > 5) return null;
		const details = await Promise.all(
			[...unique.values()].map(async (work) => {
				const value = await read.get(work.reference, options);
				return !fresh(value) && !value.refreshError && !options.cachedOnly
					? read.get(work.reference, { ...options, refresh: true })
					: value;
			}),
		);
		const detailFailure = details.find(
			(detail) => detail.refreshError,
		)?.refreshError;
		if (detailFailure) throw new MetadataError(detailFailure);
		// An unreadable/incomplete candidate cannot be ruled out as another match.
		if (details.some((detail) => !fresh(detail))) return null;
		const decisions = details.map((detail) => ({
			detail,
			decision: nameCorrespondence(origin, detail.data),
		}));
		for (const { detail, decision } of decisions)
			this.logger?.debug(
				{
					event: "metadata.name_candidate_assessed",
					originId: origin.reference.id,
					provider,
					providerId: detail.data.reference.id,
					...decision,
				},
				"Names-only candidate evidence assessed.",
			);
		// Insufficient evidence is still a plausible competitor, not evidence of uniqueness.
		if (decisions.some(({ decision }) => decision.state === "insufficient"))
			return null;
		return decisions
			.filter(({ decision }) => decision.state === "confirmed")
			.map(({ detail }) => detail.data);
	}

	private async verifyPeerFromOfflineMappings(
		origin: WorkDetails,
		basis: string,
		peerProvider: string,
		options: ReadOptions,
		read: Pick<SourceMetadataApi, "get">,
	): Promise<boolean> {
		const lookup = this.offlineMappings?.lookup(origin.reference, peerProvider);
		if (!lookup?.candidates.length) return false;

		const byId = new Map<string, (typeof lookup.candidates)[number]>();
		for (const candidate of lookup.candidates) {
			if (!byId.has(candidate.id)) byId.set(candidate.id, candidate);
		}
		const uniqueCandidates = [...byId.values()];
		if (uniqueCandidates.length > 5) return false;

		const details = await Promise.all(
			uniqueCandidates.map(async (candidate) => {
				const reference = {
					provider: peerProvider,
					mediaType: origin.reference.mediaType,
					id: candidate.id,
				};
				const value = await read.get(reference, options);
				return !fresh(value) && !value.refreshError && !options.cachedOnly
					? read.get(reference, { ...options, refresh: true })
					: value;
			}),
		);
		const detailFailure = details.find(
			(detail) => detail.refreshError,
		)?.refreshError;
		if (detailFailure || details.some((detail) => !fresh(detail))) {
			this.logger?.debug(
				{
					event: "metadata.offline_correspondence_skipped",
					provider: origin.reference.provider,
					peerProvider,
					reason: "candidate-detail-unavailable",
				},
				"Offline mapping verification could not load fresh candidate details; falling back to search.",
			);
			return false;
		}

		const assessments = details.map((detail, index) => ({
			detail,
			candidate: uniqueCandidates[index],
			decision: nameCorrespondence(origin, detail.data),
		}));
		for (const { detail, decision } of assessments) {
			this.logger?.debug(
				{
					event: "metadata.offline_candidate_assessed",
					originId: origin.reference.id,
					provider: peerProvider,
					providerId: detail.data.reference.id,
					...decision,
				},
				"Offline mapping candidate evidence assessed.",
			);
		}
		if (assessments.some(({ decision }) => decision.state === "insufficient")) {
			return false;
		}
		const confirmed = assessments.filter(
			({ decision }) => decision.state === "confirmed",
		);
		if (confirmed.length !== 1) return false;

		const match = confirmed[0];
		if (!match) return false;
		const other = match.detail.data;
		const reverse = this.offlineMappings?.lookup(
			other.reference,
			origin.reference.provider,
		);
		if (
			!reverse?.candidates.length ||
			reverse.conflicted ||
			reverse.candidates.some(
				(candidate) => candidate.id !== origin.reference.id,
			)
		) {
			this.logger?.debug(
				{
					event: "metadata.offline_correspondence_skipped",
					provider: origin.reference.provider,
					peerProvider,
					reason: "reverse-mapping-incomplete-or-ambiguous",
				},
				"Offline mapping does not uniquely resolve back to the source work.",
			);
			return false;
		}
		const otherBasis = nameFingerprint(other);
		if (!otherBasis) return false;

		const now = Date.now();
		this.evidence.set(this.cacheKey(origin.reference, peerProvider), {
			ownSignature: basis,
			peerSignature: otherBasis,
			peer: other.reference,
			expiresAt: now + this.freshMs,
		});
		this.evidence.set(
			this.cacheKey(other.reference, origin.reference.provider),
			{
				ownSignature: otherBasis,
				peerSignature: basis,
				peer: origin.reference,
				expiresAt: now + this.freshMs,
			},
		);
		this.logger?.debug(
			{
				event: "metadata.offline_correspondence_verified",
				provider: origin.reference.provider,
				peerProvider,
				datasets: match.candidate?.datasets ?? [],
				hopCount: match.candidate?.hopCount ?? 1,
				ttlMs: this.freshMs,
			},
			"Cross-source correspondence verified via offline ID mapping.",
		);
		return true;
	}

	private async verifyPeers(
		work: WorkSummary,
		missingPeers: readonly string[],
		options: ReadOptions,
	): Promise<void> {
		const origin = await this.source.get(work.reference, options);
		if (origin.refreshError) throw new MetadataError(origin.refreshError);
		const basis = nameFingerprint(origin.data);
		if (
			!fresh(origin) ||
			!basis ||
			native(work) !== native(origin.data) ||
			work.format !== origin.data.format ||
			work.episodeCount !== origin.data.episodeCount
		) {
			this.logger?.debug(
				{
					event: "metadata.name_enrichment_rejected",
					provider: work.reference.provider,
					reason: "origin-evidence-incomplete-or-changed",
				},
				"Name verification requires current source identity evidence.",
			);
			return;
		}
		const searches = new Map<string, ReturnType<SourceMetadataApi["search"]>>();
		const details = new Map<string, ReturnType<SourceMetadataApi["get"]>>([
			[`${workKey(work.reference)}:false`, Promise.resolve(origin)],
		]);
		const read: Pick<SourceMetadataApi, "search" | "get"> = {
			search: (request, readOptions) => {
				const key = JSON.stringify([request, readOptions?.refresh === true]);
				let value = searches.get(key);
				if (!value) {
					value = this.source.search(request, readOptions);
					searches.set(key, value);
				}
				return value;
			},
			get: (reference, readOptions) => {
				const key = `${workKey(reference)}:${readOptions?.refresh === true}`;
				let value = details.get(key);
				if (!value) {
					value = this.source.get(reference, readOptions);
					details.set(key, value);
				}
				return value;
			},
		};
		const ownProvider = work.reference.provider;
		const remainingPeers: string[] = [];
		for (const peerProvider of missingPeers) {
			const resolvedOffline = await this.verifyPeerFromOfflineMappings(
				origin.data,
				basis,
				peerProvider,
				options,
				read,
			);
			if (!resolvedOffline) remainingPeers.push(peerProvider);
		}
		if (!remainingPeers.length) return;

		const forward = await Promise.allSettled([
			this.candidates(ownProvider, origin.data, options, read),
			...remainingPeers.map((peerProvider) =>
				this.candidates(peerProvider, origin.data, options, read),
			),
		]);
		const ownResult = forward[0];
		if (!ownResult || ownResult.status === "rejected")
			throw ownResult?.reason ?? new Error("Origin candidate check failed.");
		const own = ownResult.value;
		if (
			!own?.[0] ||
			own.length !== 1 ||
			workKey(own[0].reference) !== workKey(work.reference)
		) {
			this.logger?.debug(
				{
					event: "metadata.name_enrichment_rejected",
					provider: ownProvider,
					reason: "candidate-evidence-incomplete-or-ambiguous",
					state: own && own.length > 1 ? "ambiguous" : "insufficient",
					candidateCounts: [own?.length ?? null],
				},
				"Name evidence is incomplete or not unique in origin source.",
			);
			return;
		}

		let firstError: unknown;
		for (let index = 0; index < remainingPeers.length; index++) {
			const peerProvider = remainingPeers[index];
			const peerResult = forward[index + 1];
			if (!peerProvider || !peerResult) continue;
			if (peerResult.status === "rejected") {
				firstError ??= peerResult.reason;
				continue;
			}
			const peer = peerResult.value;
			if (peer?.length !== 1) {
				this.logger?.debug(
					{
						event: "metadata.name_enrichment_rejected",
						provider: ownProvider,
						peerProvider,
						reason: "candidate-evidence-incomplete-or-ambiguous",
						state: peer && peer.length > 1 ? "ambiguous" : "insufficient",
						candidateCounts: [own.length, peer?.length ?? null],
					},
					"Name evidence is incomplete or not unique in both sources.",
				);
				continue;
			}
			const other = peer[0];
			if (!other) continue;
			try {
				// The peer may declare another primary spelling; it must uniquely resolve back too.
				const [reverseOwn, reversePeer] = await Promise.all([
					this.candidates(ownProvider, other, options, read),
					this.candidates(peerProvider, other, options, read),
				]);
				const reverseOrigin = reverseOwn?.[0];
				const reverseOther = reversePeer?.[0];
				if (
					!reverseOrigin ||
					!reverseOther ||
					reverseOwn?.length !== 1 ||
					reversePeer?.length !== 1 ||
					workKey(reverseOrigin.reference) !== workKey(work.reference) ||
					workKey(reverseOther.reference) !== workKey(other.reference)
				) {
					this.logger?.debug(
						{
							event: "metadata.name_enrichment_rejected",
							provider: ownProvider,
							peerProvider,
							reason: "reverse-evidence-incomplete-or-ambiguous",
							state:
								(reverseOwn && reverseOwn.length > 1) ||
								(reversePeer && reversePeer.length > 1)
									? "ambiguous"
									: "insufficient",
							candidateCounts: [
								reverseOwn?.length ?? null,
								reversePeer?.length ?? null,
							],
						},
						"Name evidence must uniquely resolve back to the originating work.",
					);
					continue;
				}
				const otherBasis = nameFingerprint(other);
				if (!otherBasis) continue;
				const now = Date.now();
				this.evidence.set(this.cacheKey(work.reference, peerProvider), {
					ownSignature: basis,
					peerSignature: otherBasis,
					peer: other.reference,
					expiresAt: now + this.freshMs,
				});
				this.evidence.set(this.cacheKey(other.reference, ownProvider), {
					ownSignature: otherBasis,
					peerSignature: basis,
					peer: work.reference,
					expiresAt: now + this.freshMs,
				});
				this.logger?.debug(
					{
						event: "metadata.names_verified",
						provider: ownProvider,
						peerProvider,
						matchedTitleCount: explicitNames(origin.data).filter((name) =>
							explicitNames(other).includes(name),
						).length,
						ttlMs: this.freshMs,
					},
					"Unique names-only correspondence verified with corroborated titles and release-scope safeguards.",
				);
			} catch (error) {
				firstError ??= error;
			}
		}
		if (firstError !== undefined) throw firstError;
	}
}

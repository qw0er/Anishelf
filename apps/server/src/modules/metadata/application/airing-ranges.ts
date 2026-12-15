import { workReference } from "@anishelf/contracts/references";
import type { Logger } from "pino";
import { metadataDefaults as policy } from "../defaults.js";
import type {
	AiringCoverage,
	AiringObservation,
	AiringPageReader,
	AiringRanges,
	AiringRequest,
	Broadcast,
} from "../domain/airing.js";
import { MetadataError } from "../domain/model.js";

interface Group {
	provider: string;
	ids: string[];
	key: string;
}
interface Snapshot {
	revision: number | null;
	rows?: ReadonlyMap<string, readonly Broadcast[]>;
	fetchedAt?: number;
	retryAt?: number;
	pending?: Promise<void>;
}

function groups({ keys, start, end, scope }: AiringRequest): Group[] {
	if (
		!Number.isSafeInteger(start) ||
		!Number.isSafeInteger(end) ||
		start >= end
	)
		throw new RangeError("Invalid airing window.");
	const byProvider = new Map<string, string[]>();
	for (const id of [...new Set(keys)].sort()) {
		const provider = workReference(id).provider;
		const ids = byProvider.get(provider) ?? [];
		ids.push(id);
		byProvider.set(provider, ids);
	}
	return [...byProvider].map(([provider, ids]) => ({
		provider,
		ids,
		key: JSON.stringify([scope, start, end, ids]),
	}));
}

function fresh(snapshot: Snapshot, request: AiringRequest, now: number) {
	return (
		snapshot.fetchedAt !== undefined &&
		snapshot.revision === request.revision &&
		snapshot.retryAt === undefined &&
		now < snapshot.fetchedAt + policy.rangeFreshMs
	);
}

/** A source publishes its entire window atomically, independently of other sources and historical pages. */
export class MetadataAiringRanges implements AiringRanges {
	private readonly cache = new Map<string, Snapshot>();
	private readonly cooldown = new Map<string, number>();
	private readonly lifetime = new AbortController();
	constructor(
		private readonly readers: ReadonlyMap<string, AiringPageReader>,
		private readonly logger?: Logger,
	) {}
	supports(provider: string) {
		return this.readers.has(provider);
	}
	readMany(request: AiringRequest) {
		const now = Date.now();
		const rows = new Map<string, readonly Broadcast[]>();
		const coverage = new Map<string, AiringCoverage>();
		let refreshing = false,
			failed = false;
		let fetchedAt: number | undefined;
		for (const { provider, key } of groups(request)) {
			if (!this.supports(provider)) {
				coverage.set(provider, {
					state: "unsupported",
					refreshing: false,
					failed: false,
				});
				continue;
			}
			const entry = this.cache.get(key);
			const pending = Boolean(entry?.pending);
			const complete = entry?.fetchedAt !== undefined;
			const current = entry && fresh(entry, request, now);
			const retryAt =
				entry?.retryAt ?? (!current ? this.cooldown.get(provider) : undefined);
			const error = retryAt !== undefined;
			refreshing ||= pending;
			failed ||= error;
			coverage.set(provider, {
				state: !complete ? "missing" : current ? "complete" : "stale",
				refreshing: pending,
				failed: error,
				...(retryAt !== undefined ? { retryAt } : {}),
				...(complete ? { fetchedAt: entry.fetchedAt } : {}),
			});
			if (entry?.fetchedAt !== undefined)
				fetchedAt = Math.min(fetchedAt ?? Infinity, entry.fetchedAt);
			if (entry?.rows)
				for (const [id, items] of entry.rows) rows.set(id, items);
		}
		return {
			rows,
			coverage,
			refreshing,
			failed,
			...(fetchedAt !== undefined ? { fetchedAt } : {}),
		};
	}
	async requestRefresh(
		request: AiringRequest,
		signal: AbortSignal,
		force = false,
	) {
		if (signal.aborted || this.lifetime.signal.aborted) return;
		const now = Date.now();
		const tasks: Promise<void>[] = [];
		for (const group of groups(request)) {
			const { provider, key } = group;
			const reader = this.readers.get(provider);
			if (!reader) continue;
			let entry = this.cache.get(key);
			if (entry?.pending) {
				tasks.push(entry.pending);
				continue;
			}
			if (!force && entry && fresh(entry, request, now)) {
				this.logger?.debug(
					{
						event: "metadata.airing_range_hit",
						provider,
						works: group.ids.length,
					},
					"Reused complete airing range.",
				);
				continue;
			}
			if (now < Math.max(entry?.retryAt ?? 0, this.cooldown.get(provider) ?? 0))
				continue;
			this.cooldown.delete(provider);
			if (!entry) {
				if (this.cache.size >= policy.rangeCacheEntries) {
					const oldest = [...this.cache].find(([, item]) => !item.pending);
					if (!oldest) continue;
					this.cache.delete(oldest[0]);
				}
				entry = { revision: request.revision };
				this.cache.set(key, entry);
			}
			const active = entry;
			const cancellation = AbortSignal.any([signal, this.lifetime.signal]);
			active.pending = this.refresh(
				group,
				request,
				reader,
				active,
				cancellation,
			).finally(() => {
				delete active.pending;
			});
			tasks.push(active.pending);
		}
		await Promise.all(tasks);
	}
	private async refresh(
		group: Group,
		request: AiringRequest,
		reader: AiringPageReader,
		entry: Snapshot,
		signal: AbortSignal,
	) {
		const { provider, ids } = group;
		const { start, end, revision } = request;
		const started = Date.now();
		let pages = 0;
		try {
			const observations = new Map<string, AiringObservation>();
			for (
				let offset = 0;
				offset < ids.length;
				offset += policy.rangeBatchSize
			) {
				const batch = ids.slice(offset, offset + policy.rangeBatchSize);
				const allowed = new Set(batch);
				for (let page = 1; ; page++) {
					signal.throwIfAborted();
					if (page > policy.rangeMaximumPages)
						throw new Error("Airing range page limit exceeded.");
					const result = await reader(batch, { start, end }, page, signal);
					signal.throwIfAborted();
					pages++;
					if (
						result.page !== page ||
						typeof result.hasNextPage !== "boolean" ||
						result.items.length > policy.rangePageSize
					)
						throw new Error("Invalid airing page.");
					const previous = observations.size;
					for (const item of result.items) {
						if (
							!allowed.has(item.mediaId) ||
							!Number.isSafeInteger(item.episode) ||
							item.episode < 1 ||
							!Number.isSafeInteger(item.airingAt) ||
							item.airingAt < start ||
							item.airingAt >= end
						)
							throw new Error("Invalid airing observation.");
						observations.set(
							JSON.stringify([item.mediaId, item.episode]),
							item,
						);
					}
					if (!result.hasNextPage) break;
					if (previous === observations.size)
						throw new Error("Airing pagination did not advance.");
				}
			}
			const fetchedAt = Date.now();
			const rows = new Map<string, Broadcast[]>();
			for (const { mediaId, episode, airingAt } of observations.values()) {
				const items = rows.get(mediaId) ?? [];
				items.push({ episode, airingAt, fetchedAt });
				rows.set(mediaId, items);
			}
			for (const items of rows.values())
				items.sort((a, b) => a.airingAt - b.airingAt || a.episode - b.episode);
			entry.rows = rows;
			entry.fetchedAt = fetchedAt;
			entry.revision = revision;
			delete entry.retryAt;
			this.logger?.debug(
				{
					event: "metadata.airing_range_loaded",
					provider,
					works: ids.length,
					pages,
					broadcasts: observations.size,
					durationMs: fetchedAt - started,
				},
				"Published complete airing range.",
			);
		} catch (error) {
			if (signal.aborted) {
				this.logger?.debug(
					{ event: "metadata.airing_range_cancelled", provider, pages },
					"Cancelled airing range refresh.",
				);
				return;
			}
			const deadline =
				error instanceof MetadataError ? error.failure.retryAt : null;
			entry.retryAt = Math.max(Date.now() + policy.rangeRetryMs, deadline ?? 0);
			if (deadline)
				this.cooldown.set(
					provider,
					Math.max(deadline, this.cooldown.get(provider) ?? 0),
				);
			this.logger?.warn(
				{
					event: "metadata.airing_range_failed",
					provider,
					pages,
					cached: Boolean(entry.rows),
					retryAt: entry.retryAt,
					durationMs: Date.now() - started,
				},
				"Could not refresh airing range.",
			);
		}
	}
	async close() {
		this.lifetime.abort();
		await Promise.allSettled(
			[...this.cache.values()].map((entry) => entry.pending),
		);
		this.cache.clear();
		this.cooldown.clear();
	}
}

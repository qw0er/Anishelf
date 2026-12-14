import type { Logger } from "pino";
import type { SourceQuery } from "../../modules/acquisition/sources/domain/binding.js";
import type { ReleaseDownload } from "../../modules/acquisition/sources/domain/download.js";
import {
	type HistoryCursor,
	type SearchCursor,
	type SourceEntry,
	SourceError,
} from "../../modules/acquisition/sources/domain/model.js";
import { sourceRequestObservation } from "../../modules/acquisition/sources/infrastructure/request-observation.js";
import { readHistory } from "./history.js";
import type { JackettCapabilities, SearchCoverage } from "./model.js";
import { jackettPolicy } from "./policy.js";
import { JackettQueryCache } from "./query-cache.js";
import { readSearch } from "./search.js";
import type { JackettTransport } from "./transport.js";
import { indexerId, titleQueries } from "./validation.js";
import { capabilities, indexers, releases } from "./xml.js";

export class JackettClient {
	private readonly caps: JackettQueryCache<JackettCapabilities>;
	private readonly pages: JackettQueryCache<ReturnType<typeof releases>>;
	private readonly now: () => number;
	constructor(
		private readonly transport: JackettTransport,
		private readonly options: { now?: () => number; logger?: Logger } = {},
	) {
		this.now = options.now ?? Date.now;
		this.caps = new JackettQueryCache(128, 128, this.now);
		this.pages = new JackettQueryCache(128, 10 * 1024 * 1024, this.now);
	}
	async indexers(signal: AbortSignal) {
		const { value: rows } = await this.response(
			null,
			{ t: "indexers", configured: "true" },
			signal,
			indexers,
		);
		return rows.map((row) => ({
			...row,
			name: this.transport.redact(row.name),
		}));
	}
	async capabilities(id: string, signal: AbortSignal) {
		indexerId(id);
		const key = JSON.stringify([this.transport.generation, id]);
		const result = await this.caps.read(key, signal, async (shared) => ({
			value: (await this.response(id, { t: "caps" }, shared, capabilities))
				.value,
			ttlMs: jackettPolicy.capabilitiesTtlMs,
			weight: 1,
		}));
		this.cacheLog(id, "capabilities", result.cache);
		return { ...result.value };
	}
	private async response<T>(
		id: string | null,
		parameters: Record<string, string>,
		signal: AbortSignal,
		parse: (xml: string) => T,
	): Promise<{ value: T; durationMs: number }> {
		const response = await this.transport.api(id, parameters, signal);
		return { value: parse(response.xml), durationMs: response.durationMs };
	}
	private cacheLog(
		id: string,
		operation: string,
		cache: "hit" | "shared" | "miss",
	) {
		const observation = sourceRequestObservation.getStore();
		if (observation && cache !== "miss") observation.cacheHits++;
		this.options.logger?.debug(
			{
				event: "acquisition.jackett_query_cache",
				indexerId: id,
				generation: this.transport.generation,
				operation,
				cache,
			},
			"Jackett request cache checked.",
		);
	}
	private async page(
		id: string,
		title: string,
		limit: number,
		offset: number,
		signal: AbortSignal,
		options: { refresh?: boolean; bypassJackettCache?: boolean } = {},
	) {
		const key = JSON.stringify([
			this.transport.generation,
			id,
			title.toLowerCase(),
			limit,
			offset,
		]);
		const result = await this.pages.read(
			key,
			signal,
			async (shared) => {
				let weight = 0;
				const { value: parsed, durationMs } = await this.response(
					id,
					{
						t: "search",
						q: title,
						limit: String(limit),
						offset: String(offset),
						...(options.bypassJackettCache ? { cache: "false" } : {}),
					},
					shared,
					(xml) => {
						weight = Buffer.byteLength(xml);
						return releases(
							xml,
							{ id, generation: this.transport.generation },
							(url) => this.transport.download(url, id),
						);
					},
				);
				const observedAt = this.now();
				const level =
					durationMs >= jackettPolicy.slowSearchMs ? "info" : "debug";
				this.options.logger?.[level](
					{
						event: "acquisition.jackett_search_request_completed",
						indexerId: id,
						generation: this.transport.generation,
						durationMs,
						count: parsed.count,
						offset,
					},
					"Jackett returned a search page.",
				);
				return {
					value: {
						...parsed,
						entries: parsed.entries.map((entry) => ({
							...entry,
							title: this.transport.redact(entry.title),
							guid: this.transport.redact(entry.guid ?? ""),
							observedAt,
							seedersObservedAt: entry.seeders == null ? null : observedAt,
						})),
					},
					ttlMs: parsed.count
						? jackettPolicy.pageTtlMs
						: jackettPolicy.emptyPageTtlMs,
					weight,
				};
			},
			{ refresh: options.refresh ?? false },
		);
		this.cacheLog(id, "search_page", result.cache);
		return result.value;
	}
	async search(
		plan: SourceQuery,
		signal: AbortSignal,
		scan?: HistoryCursor,
		resume?: SearchCursor,
		freshLatest = false,
	): Promise<{
		entries: SourceEntry[];
		coverage: SearchCoverage;
		outcome: "matches" | "no_match";
		scan?: HistoryCursor;
		resume?: SearchCursor;
		failure?: SourceError;
	}> {
		if (plan.generation !== this.transport.generation)
			throw new SourceError("source_conflict");
		const titles = titleQueries(plan.titles),
			id = indexerId(plan.indexerId);
		const caps = await this.capabilities(id, signal);
		if (!caps.search) throw new SourceError("unsupported_capability");
		if (scan)
			return readHistory(
				titles,
				(title, offset) =>
					this.page(id, title, caps.limit, offset, signal, {
						refresh: offset === 0 && !scan.interrupted,
					}),
				scan,
			);
		return readSearch(
			titles,
			(title, offset) => {
				const freshPage = freshLatest && offset === 0;
				return this.page(id, title, caps.limit, offset, signal, {
					refresh: freshPage,
					bypassJackettCache: freshPage,
				});
			},
			resume,
		);
	}
	readTorrent(descriptor: ReleaseDownload, signal: AbortSignal) {
		return this.transport.readTorrent(descriptor, signal);
	}
	close() {
		this.caps.close();
		this.pages.close();
		return this.transport.close();
	}
}

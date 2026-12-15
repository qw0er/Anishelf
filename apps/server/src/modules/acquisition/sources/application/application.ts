import { randomUUID } from "node:crypto";
import type { Logger } from "pino";
import { sourceRequestObservation } from "../../../../platform/network/request-observation.js";
import type { SourceRead } from "../domain/adapter.js";
import { SourceError } from "../domain/model.js";
import type { SourceReference } from "../domain/reference.js";
import { SourceEvidence } from "../infrastructure/evidence.js";
import { PublicSourceTransport } from "../infrastructure/public-transport.js";
import type { SourceLifecycleStore } from "../infrastructure/store.js";
import type { SourceConnection } from "../ports.js";
import type {
	SourceFetchOptions,
	SourceInput,
	SourcePublication,
	SourceSnapshot,
} from "../public.js";
import { RssSource } from "../rss/application.js";
import type { RssSourceOptions } from "../rss/ports.js";
import { SourceContent, type SourceTorrentTransport } from "./content.js";
import { SourceContext } from "./context.js";
import { SourceScheduler } from "./scheduler.js";
import { SearchSource } from "./search.js";

export interface SourcesApplicationOptions {
	rss: RssSourceOptions;
	store: SourceLifecycleStore;
	torrentTransport?: SourceTorrentTransport;
	connection?: SourceConnection;
	logger: Logger;
	now?: () => number;
}

function needsHistoryCollection(record: SourceRead["record"]) {
	// Bounded previews can already cover the available pages on smaller sites.
	return (
		record.coverage?.resumable === true ||
		record.coverage?.reason === "page_limit" ||
		record.coverage?.reason === "item_limit"
	);
}

/** Private implementation. Consumers receive the unified API from createSourcesModule. */
export class SourcesApplication {
	private readonly context: SourceContext;
	private readonly rss: RssSource;
	private readonly query: SearchSource;
	private readonly downloads: SourceContent;
	private readonly evidence: SourceEvidence;
	private readonly prepared = new WeakMap<
		SourceSnapshot,
		{ read: SourceRead; previousRevision: string | null }
	>();
	private readonly fetching = new Map<string, Promise<SourceSnapshot>>();
	private readonly reusable = new Map<
		string,
		{
			read: SourceRead;
			previousRevision: string | null;
			history: SourceFetchOptions["history"];
		}
	>();
	private scheduler: SourceScheduler | undefined;
	private closing: Promise<void> | undefined;
	constructor(private readonly options: SourcesApplicationOptions) {
		this.context = new SourceContext(options);
		this.rss = new RssSource(this.context, options.rss, options.store);
		this.query = new SearchSource(
			this.context,
			options.store,
			options.connection,
		);
		this.evidence = new SourceEvidence(
			options.store,
			options.rss.store,
			this.context,
		);
		this.downloads = new SourceContent(
			options.store,
			options.torrentTransport ?? new PublicSourceTransport(),
			options.connection,
			this.context.signal,
			options.logger,
			(id) => this.evidence.read(id),
			() => this.context.now(),
		);
	}
	snapshot(input: SourceInput | string): SourceSnapshot | null {
		const reference =
			typeof input === "string" ? null : this.referenceFor(input);
		const record = this.evidence.read(reference?.id ?? (input as string));
		return record
			? this.project(record)
			: reference
				? this.pending(reference)
				: null;
	}
	private pending(reference: SourceReference): SourceSnapshot {
		const plan = this.query.plan(reference);
		return Object.freeze({
			id: reference.id,
			revision: `pending:${reference.id}`,
			label: plan
				? plan.indexerId
				: new URL(this.rss.configuration(reference)).origin,
			entries: Object.freeze([]),
			checkedAt: null,
			nextAttemptAt: 0,
			error: null,
		});
	}
	private project(record: SourceRead["record"]): SourceSnapshot {
		const {
			jackettHistory: _jackettHistory,
			jackettSearchResume: _resume,
			...evidence
		} = record;
		return Object.freeze({
			...evidence,
			...(record.coverage
				? { coverage: Object.freeze({ ...record.coverage }) }
				: {}),
			entries: Object.freeze(
				record.entries.map((entry) => this.downloads.project(record.id, entry)),
			),
		});
	}
	referenceFor(input: SourceInput): SourceReference {
		this.context.open();
		return input.kind === "feed"
			? this.rss.createReference(input.url)
			: this.query.reference({
					generation: input.connectionRevision,
					indexerId: input.providerId,
					titles: input.titles,
				});
	}
	bind(reference: SourceReference) {
		this.context.open();
		const plan = this.query.plan(reference);
		const binding = plan
			? { kind: "jackett" as const, plan }
			: { kind: "rss" as const, url: this.rss.configuration(reference) };
		if (this.options.store.source(reference.id)) return;
		this.options.store.saveSource({
			id: reference.id,
			binding,
			enabled: false,
			failures: 0,
			snapshot: {
				id: reference.id,
				revision: randomUUID(),
				label:
					binding.kind === "jackett"
						? binding.plan.indexerId
						: new URL(binding.url).origin,
				entries: [],
				checkedAt: null,
				nextAttemptAt: 0,
				error: null,
			},
		});
		this.options.logger.debug(
			{ event: "acquisition.source_bound", sourceId: reference.id },
			"Source binding saved without network access.",
		);
	}
	reference(id: string): SourceReference {
		this.context.open();
		const binding = this.options.store.source(id)?.binding;
		if (!binding) return this.rss.reference(id);
		return binding.kind === "rss"
			? this.rss.createReference(binding.url)
			: this.query.reference(binding.plan);
	}
	private prepare(
		read: SourceRead,
		previousRevision = this.evidence.read(read.record.id)?.revision ?? null,
	): SourceSnapshot {
		const result = this.project(read.record);
		this.prepared.set(result, { read, previousRevision });
		return result;
	}
	private usable(
		record: SourceRead["record"],
		history?: SourceFetchOptions["history"],
	) {
		const age = record.entries.length
			? this.context.refreshIntervalMs()
			: Math.min(this.context.refreshIntervalMs(), 5 * 60_000);
		if (
			record.checkedAt === null ||
			record.error ||
			record.coverage?.interruption ||
			// Old business-accepted snapshots may omit later keywords.
			record.coverage?.reason === "accepted" ||
			record.checkedAt + age <= this.context.now()
		)
			return false;
		if (history === "continue")
			return record.jackettHistory
				? record.nextAttemptAt > this.context.now()
				: !needsHistoryCollection(record);
		if (history === "hold" && record.jackettHistory?.active) return false;
		return true;
	}
	private remember(
		read: SourceRead,
		previousRevision: string | null,
		history: SourceFetchOptions["history"],
	) {
		this.reusable.delete(read.record.id);
		this.reusable.set(read.record.id, { read, previousRevision, history });
		let entries = [...this.reusable.values()].reduce(
			(count, value) => count + value.read.record.entries.length,
			0,
		);
		while (this.reusable.size > 64 || entries > 10_000) {
			const first = this.reusable.entries().next().value;
			if (!first) break;
			this.reusable.delete(first[0]);
			entries -= first[1].read.record.entries.length;
		}
	}
	/** Collection cache never grants permission: every consumer must still commit its own candidate transaction. */
	async collect(
		reference: SourceReference,
		refresh = false,
		history?: SourceFetchOptions["history"],
		freshLatest = false,
	): Promise<SourceSnapshot> {
		this.context.open();
		const plan = this.query.plan(reference);
		if (!plan) this.rss.configuration(reference);
		const mode = plan ? history : undefined;
		const saved = this.evidence.read(reference.id);
		const unavailable = saved?.error ?? saved?.coverage?.interruption;
		if (saved && unavailable && saved.nextAttemptAt > this.context.now())
			throw new SourceError(unavailable, saved.nextAttemptAt);
		if (refresh || freshLatest)
			return this.refresh(reference, mode, freshLatest);
		const cached = this.reusable.get(reference.id);
		const cachedCurrent =
			cached &&
			(saved?.revision === cached.previousRevision ||
				saved?.revision === cached.read.record.revision ||
				(cached.previousRevision === null &&
					(!saved || (saved.checkedAt === null && !saved.error))));
		const cachedUsable =
			cachedCurrent &&
			(mode === cached.history ||
				saved?.revision === cached.read.record.revision ||
				(!cached.history && !needsHistoryCollection(cached.read.record))) &&
			cached.read.valid() &&
			this.usable(cached.read.record, mode);
		if (
			cached &&
			cachedUsable &&
			(cached.read.record.checkedAt ?? 0) >= (saved?.checkedAt ?? 0)
		) {
			this.options.logger.debug(
				{
					event: "acquisition.source_cache_hit",
					sourceId: reference.id,
					prepared: true,
				},
				"Prepared source evidence reused.",
			);
			return this.prepare(cached.read);
		}
		if (cached && !cachedUsable) this.reusable.delete(reference.id);
		if (saved && this.usable(saved, mode)) {
			const read: SourceRead = {
				record: saved,
				generation: plan?.generation ?? null,
				valid: () =>
					!this.context.signal.aborted &&
					(!plan || this.query.current(plan.generation)) &&
					this.evidence.read(saved.id)?.revision === saved.revision,
				persist: () => {},
			};
			this.options.logger.debug(
				{
					event: "acquisition.source_cache_hit",
					sourceId: reference.id,
					prepared: false,
				},
				"Published source evidence reused.",
			);
			return this.prepare(read);
		}
		return this.refresh(reference, mode);
	}
	async refresh(
		reference: SourceReference,
		history?: SourceFetchOptions["history"],
		freshLatest = false,
	): Promise<SourceSnapshot> {
		this.context.open();
		// Validate provenance before coalescing: another instance cannot borrow an in-flight reference.
		const query = Boolean(this.query.plan(reference));
		if (!query) this.rss.configuration(reference);
		const key = JSON.stringify([reference.id, history, freshLatest]);
		const current = this.fetching.get(key);
		if (current) return current;
		if (this.fetching.size >= 32) throw new SourceError("source_busy");
		const previousRevision = this.evidence.read(reference.id)?.revision ?? null;
		const attemptId = randomUUID();
		const observation = {
			sourceId: reference.id,
			httpRequests: 0,
			pageRequests: 0,
			cacheHits: 0,
			queueWaitMs: 0,
			httpDurationMs: 0,
		};
		const task = sourceRequestObservation.run(observation, async () => {
			let outcome: string = "source_conflict";
			let record: SourceRead["record"] | undefined;
			try {
				const read = await (query
					? this.query.refresh(reference, history, freshLatest)
					: this.rss.refresh(reference));
				this.context.open();
				record = read.record;
				outcome =
					record.error ??
					record.coverage?.interruption ??
					record.outcome ??
					"success";
				const observed = { ...read, attemptId };
				this.remember(observed, previousRevision, history);
				return this.prepare(observed, previousRevision);
			} catch (error) {
				outcome =
					error instanceof SourceError ? error.code : "upstream_failure";
				throw error;
			} finally {
				this.options.logger.info(
					{
						event: "acquisition.source_refresh_completed",
						attemptId,
						provider: query ? "jackett" : "rss",
						...observation,
						outcome,
						coverage: record?.coverage,
						nextAttemptAt: record?.nextAttemptAt,
					},
					"Source refresh finished.",
				);
			}
		});
		this.fetching.set(key, task);
		void task.finally(() => this.fetching.delete(key)).catch(() => {});
		return task;
	}
	isCurrent(result: SourceSnapshot) {
		const prepared = this.prepared.get(result);
		if (this.context.signal.aborted || !prepared || !prepared.read.valid())
			return false;
		const revision = this.evidence.read(result.id)?.revision ?? null;
		return (
			revision === prepared.previousRevision || revision === result.revision
		);
	}
	/** Private publication primitive; the collection capability supplies the shared transaction. */
	publish(result: SourceSnapshot, writeCandidates: () => void = () => {}) {
		this.context.open();
		const prepared = this.prepared.get(result);
		if (!prepared || !this.isCurrent(result))
			throw new SourceError("source_conflict");
		const before = this.evidence.read(result.id)?.jackettHistory;
		this.options.store.transaction(() => {
			if (!this.isCurrent(result)) throw new SourceError("source_conflict");
			prepared.read.persist();
			this.downloads.publish(prepared.read.record, prepared.read.generation);
			writeCandidates();
		});
		const after = prepared.read.record.jackettHistory;
		if (after && JSON.stringify(before) !== JSON.stringify(after)) {
			const action = after.active
				? before?.active
					? "advanced"
					: "started"
				: "stopped";
			this.options.logger.info(
				{
					event: "acquisition.jackett_history",
					sourceId: result.id,
					action,
					keywords: after.scan.keywords.map(
						(cursor) =>
							cursor &&
							("offset" in cursor ? { offset: cursor.offset } : cursor),
					),
				},
				"Jackett history progress published.",
			);
		}
		this.options.logger.debug(
			{
				event: "acquisition.source_published",
				sourceId: result.id,
				revision: result.revision,
			},
			"Source evidence published.",
		);
	}
	async fetch(
		input: SourceInput | string,
		options: SourceFetchOptions = {},
	): Promise<SourcePublication> {
		const reference =
			typeof input === "string"
				? this.reference(input)
				: this.referenceFor(input);
		// Register private cache/backoff state on demand; callers never register sources.
		this.bind(reference);
		const previous = this.snapshot(reference.id);
		try {
			const result = await this.collect(
				reference,
				options.refresh,
				options.history,
				options.freshLatest,
			);
			const prepared = this.prepared.get(result);
			if (!prepared) throw new SourceError("source_conflict");
			return Object.freeze({
				snapshot: result,
				...(prepared.read.attemptId
					? { attemptId: prepared.read.attemptId }
					: {}),
				content: this.downloads.publication(prepared.read.record, () =>
					this.isCurrent(result),
				),
				commit: (writeCandidates: () => void) =>
					this.publish(result, writeCandidates),
			});
		} catch (error) {
			if (
				previous &&
				!this.context.signal.aborted &&
				!(
					error instanceof SourceError &&
					["source_conflict", "source_busy", "request_cancelled"].includes(
						error.code,
					)
				) &&
				!(
					(previous.error || previous.coverage?.interruption) &&
					previous.nextAttemptAt > this.context.now()
				)
			)
				this.evidence.failed(
					previous,
					error instanceof SourceError ? error.code : "upstream_failure",
					error instanceof SourceError ? error.retryAt : undefined,
				);
			throw error;
		}
	}
	readDownload(reference: string, signal: AbortSignal) {
		return this.downloads.read(reference, signal);
	}
	isDownloadCurrent(reference: string) {
		return this.downloads.isCurrent(reference);
	}
	start(
		activeIds: () => string[],
		poll: (snapshot: SourceSnapshot) => Promise<void>,
		nextCheckAt?: (snapshot: SourceSnapshot) => number,
	) {
		this.context.open();
		if (this.scheduler) return;
		this.scheduler = new SourceScheduler(
			this.context,
			this.options.logger,
			activeIds,
			(id) => {
				const generation = this.evidence.generation(id);
				if (generation && !this.query.current(generation)) return null;
				const due = this.evidence.due(id) ?? { id, nextAttemptAt: 0 };
				const snapshot = this.snapshot(id);
				const requested = snapshot ? nextCheckAt?.(snapshot) : undefined;
				return {
					id,
					...(generation ? { connection: generation } : {}),
					nextAttemptAt:
						requested === undefined
							? due.nextAttemptAt
							: Math.max(
									snapshot?.error || snapshot?.coverage?.interruption
										? due.nextAttemptAt
										: 0,
									requested,
								),
				};
			},
			async (id) => {
				const snapshot = this.snapshot(id);
				await poll(
					snapshot ?? {
						id,
						revision: `pending:${id}`,
						label: "",
						entries: [],
						checkedAt: null,
						nextAttemptAt: 0,
						error: null,
					},
				);
			},
		);
		this.scheduler.start();
	}
	close() {
		this.closing ??= (async () => {
			this.context.shutdown.abort();
			this.reusable.clear();
			await Promise.allSettled([
				this.rss.close(),
				this.downloads.close(),
				this.scheduler?.close(),
				this.query.close(),
			]);
			await Promise.allSettled(this.fetching.values());
		})();
		return this.closing;
	}
}

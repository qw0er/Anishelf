import type { Logger } from "pino";
import { idMappingDefaults } from "../defaults.js";
import type { IdMappingDatasetState } from "../domain/model.js";
import type { IdMappingDatasetDefinition, IdMappingStore } from "../ports.js";

export interface IdMappingSyncOptions {
	store: IdMappingStore;
	datasets: readonly IdMappingDatasetDefinition[];
	logger: Logger;
	fetch?: typeof fetch;
	now?: () => number;
	initialDelayMs?: number;
	refreshIntervalMs?: number;
	retryBaseMs?: number;
	requestTimeoutMs?: number;
	maximumPayloadBytes?: number;
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export class IdMappingSyncService {
	private readonly store: IdMappingStore;
	private readonly datasets: readonly IdMappingDatasetDefinition[];
	private readonly logger: Logger;
	private readonly fetchFn: typeof fetch;
	private readonly now: () => number;
	private readonly initialDelayMs: number;
	private readonly refreshIntervalMs: number;
	private readonly retryBaseMs: number;
	private readonly requestTimeoutMs: number;
	private readonly maximumPayloadBytes: number;
	private timer: NodeJS.Timeout | undefined;
	private controller: AbortController | undefined;
	private inflight: Promise<void> | undefined;
	private closed = false;

	constructor(options: IdMappingSyncOptions) {
		this.store = options.store;
		this.datasets = options.datasets;
		this.logger = options.logger;
		this.fetchFn = options.fetch ?? globalThis.fetch;
		this.now = options.now ?? Date.now;
		this.initialDelayMs =
			options.initialDelayMs ?? idMappingDefaults.initialSyncDelayMs;
		this.refreshIntervalMs =
			options.refreshIntervalMs ?? idMappingDefaults.refreshIntervalMs;
		this.retryBaseMs = options.retryBaseMs ?? idMappingDefaults.retryBaseMs;
		this.requestTimeoutMs =
			options.requestTimeoutMs ?? idMappingDefaults.requestTimeoutMs;
		this.maximumPayloadBytes =
			options.maximumPayloadBytes ?? idMappingDefaults.maximumPayloadBytes;
	}

	start(): void {
		if (this.closed || this.timer) return;
		this.scheduleNext(this.initialDelayMs);
	}

	async syncNow(datasetId?: string): Promise<void> {
		if (this.closed) return;
		if (this.inflight) {
			await this.inflight;
			return;
		}
		const run = this.runSync(datasetId).finally(() => {
			if (this.inflight === run) this.inflight = undefined;
		});
		this.inflight = run;
		await run;
	}

	async close(): Promise<void> {
		this.closed = true;
		if (this.timer) {
			clearTimeout(this.timer);
			this.timer = undefined;
		}
		this.controller?.abort();
		if (this.inflight) {
			await this.inflight.catch(() => {});
		}
	}

	private scheduleNext(delayMs: number): void {
		if (this.closed) return;
		if (this.timer) clearTimeout(this.timer);
		this.timer = setTimeout(
			() => {
				this.timer = undefined;
				void this.syncNow().finally(() => {
					if (!this.closed) this.scheduleNext(this.computeNextDelay());
				});
			},
			Math.max(0, delayMs),
		);
		this.timer.unref();
	}

	private computeNextDelay(): number {
		const now = this.now();
		let earliest = this.refreshIntervalMs;
		for (const dataset of this.datasets) {
			const state = this.store.dataset(dataset.id);
			if (!state) return this.retryBaseMs;
			earliest = Math.min(earliest, Math.max(0, state.nextAttemptAt - now));
		}
		return earliest;
	}

	private async runSync(targetDatasetId?: string): Promise<void> {
		this.controller = new AbortController();
		const signal = this.controller.signal;
		try {
			const targets = targetDatasetId
				? this.datasets.filter((item) => item.id === targetDatasetId)
				: this.datasets;
			for (const dataset of targets) {
				if (signal.aborted || this.closed) break;
				const current = this.store.dataset(dataset.id);
				const now = this.now();
				if (!targetDatasetId && current && current.nextAttemptAt > now) {
					continue;
				}
				await this.syncDataset(dataset, current, signal);
			}
		} finally {
			this.controller = undefined;
		}
	}

	private async syncDataset(
		dataset: IdMappingDatasetDefinition,
		current: IdMappingDatasetState | null,
		shutdownSignal: AbortSignal,
	): Promise<void> {
		const now = this.now();
		const requestSignal = AbortSignal.any([
			shutdownSignal,
			AbortSignal.timeout(this.requestTimeoutMs),
		]);
		const headers = new Headers();
		if (current?.etag) headers.set("If-None-Match", current.etag);
		if (current?.lastModified)
			headers.set("If-Modified-Since", current.lastModified);

		try {
			const response = await this.fetchFn(dataset.url, {
				headers,
				signal: requestSignal,
			});
			if (response.status === 304) {
				this.store.saveDatasetState({
					datasetId: dataset.id,
					etag: response.headers.get("etag") ?? current?.etag ?? null,
					lastModified:
						response.headers.get("last-modified") ??
						current?.lastModified ??
						null,
					fetchedAt: now,
					nextAttemptAt: now + this.refreshIntervalMs,
					failures: 0,
					entryCount: current?.entryCount ?? 0,
					error: null,
				});
				this.logger.debug(
					{ event: "id_mapping.not_modified", datasetId: dataset.id },
					"Offline ID mapping dataset unchanged.",
				);
				return;
			}
			if (!response.ok) {
				throw new Error(
					`HTTP ${response.status} ${response.statusText}`.trim(),
				);
			}
			const contentLengthHeader = response.headers.get("content-length");
			if (contentLengthHeader) {
				const declaredBytes = Number(contentLengthHeader);
				if (
					Number.isFinite(declaredBytes) &&
					declaredBytes > this.maximumPayloadBytes
				) {
					throw new Error(
						`Payload size ${declaredBytes} exceeds limit ${this.maximumPayloadBytes}.`,
					);
				}
			}
			const text = await response.text();
			const byteLength = Buffer.byteLength(text, "utf8");
			if (byteLength > this.maximumPayloadBytes) {
				throw new Error(
					`Payload size ${byteLength} exceeds limit ${this.maximumPayloadBytes}.`,
				);
			}
			const payload: unknown = JSON.parse(text);
			const edges = dataset.parse(payload);
			this.store.replaceDataset(
				{
					datasetId: dataset.id,
					etag: response.headers.get("etag"),
					lastModified: response.headers.get("last-modified"),
					fetchedAt: now,
					nextAttemptAt: now + this.refreshIntervalMs,
					failures: 0,
					entryCount: edges.length,
					error: null,
				},
				edges,
			);
			this.logger.info(
				{
					event: "id_mapping.synced",
					datasetId: dataset.id,
					entryCount: edges.length,
				},
				"Offline ID mapping dataset synced.",
			);
		} catch (error) {
			if (shutdownSignal.aborted || this.closed) return;
			const failures = (current?.failures ?? 0) + 1;
			const backoffMs = Math.min(
				this.retryBaseMs * 2 ** (failures - 1),
				this.refreshIntervalMs,
			);
			const message = errorMessage(error);
			this.store.saveDatasetState({
				datasetId: dataset.id,
				etag: current?.etag ?? null,
				lastModified: current?.lastModified ?? null,
				fetchedAt: current?.fetchedAt ?? null,
				nextAttemptAt: now + backoffMs,
				failures,
				entryCount: current?.entryCount ?? 0,
				error: message,
			});
			this.logger.warn(
				{
					event: "id_mapping.sync_failed",
					datasetId: dataset.id,
					failures,
					nextAttemptAt: now + backoffMs,
					err: error,
				},
				"Offline ID mapping dataset sync failed; retaining existing cache.",
			);
		}
	}
}

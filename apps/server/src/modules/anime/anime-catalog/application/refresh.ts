import {
	MetadataError,
	type MetadataFailure,
} from "../../external-works/metadata/public.js";
import { catalogDefaults as policy } from "../defaults.js";
import type { CatalogContext } from "./context.js";
import type { WorkApplication } from "./work.js";

/** Bounded, rotating checks of associated works; Metadata owns provider pacing and retries. */
export class CatalogRefresh {
	private readonly lifetime = new AbortController();
	private readonly pending = new Map<string, Promise<void>>();
	private readonly failures = new Map<string, MetadataFailure>();
	constructor(
		private readonly context: CatalogContext,
		private readonly work: WorkApplication,
	) {}
	private snapshot(id: string) {
		const link = this.context.options.store.link(id);
		if (!link) return null;
		const current = this.context.options.metadata.current(link.reference);
		if (current) return current;
		try {
			const snapshot = this.context.options.metadata.snapshot(link.snapshotId);
			return snapshot.kind === "detail" ? snapshot : null;
		} catch {
			return null;
		}
	}
	request(id: string): boolean {
		if (this.lifetime.signal.aborted) return false;
		if (this.pending.has(id)) return true;
		if (this.pending.size >= policy.maximumRefreshes) return false;
		const link = this.context.options.store.link(id);
		if (!link) return false;
		const snapshot = this.snapshot(id);
		if (snapshot && !snapshot.stale) this.failures.delete(id);
		if (
			(snapshot && !snapshot.stale) ||
			(this.failures.get(id)?.retryAt ?? 0) > Date.now() ||
			(snapshot?.refreshError?.retryAt &&
				snapshot.refreshError.retryAt > Date.now())
		)
			return false;
		const started = performance.now();
		this.context.options.logger.debug(
			{ event: "catalog.background_refresh_started", workId: id },
			"Background catalog refresh started.",
		);
		const task = Promise.resolve()
			.then(() => this.work.revalidate(id, this.lifetime.signal))
			.then((failure) => {
				if (failure) this.fail(id, failure);
				else this.failures.delete(id);
				this.context.options.logger.debug(
					{
						event: "catalog.background_refresh_completed",
						workId: id,
						retained: Boolean(failure),
						code: failure?.code,
						retryAt: failure?.retryAt,
						elapsedMs: Math.round(performance.now() - started),
					},
					"Background catalog refresh completed.",
				);
			})
			.catch((err: unknown) => {
				if (!this.lifetime.signal.aborted) {
					this.fail(
						id,
						err instanceof MetadataError
							? err.failure
							: {
									code: "unavailable",
									message: "Metadata could not be refreshed. Retry shortly.",
									retryAt: null,
								},
					);
					this.context.options.logger.warn(
						{ event: "catalog.refresh_failed", workId: id, err },
						"Catalog refresh failed; the retained snapshot remains usable.",
					);
				}
			})
			.finally(() => this.pending.delete(id));
		this.pending.set(id, task);
		return true;
	}
	failure(id: string): MetadataFailure | null {
		return this.failures.get(id) ?? null;
	}
	private fail(id: string, failure: MetadataFailure): void {
		this.failures.delete(id);
		this.failures.set(id, {
			...failure,
			retryAt: failure.retryAt ?? Date.now() + 60_000,
		});
		if (this.failures.size > policy.maximumRefreshFailures) {
			const oldest = this.failures.keys().next().value;
			if (oldest !== undefined) this.failures.delete(oldest);
		}
	}
	close(): void {
		this.lifetime.abort();
	}
	async quiesce(): Promise<void> {
		this.close();
		await Promise.allSettled(this.pending.values());
	}
}

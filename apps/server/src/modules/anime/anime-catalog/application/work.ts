import {
	type CachedMetadata,
	MetadataError,
	type MetadataFailure,
	type WorkDetails,
} from "../../external-works/metadata/public.js";
import { conflict } from "../domain/mapping.js";
import type { LocalWorkDetail } from "../domain/model.js";
import type { CatalogContext } from "./context.js";
import type { CatalogQueries } from "./queries.js";

export class WorkApplication {
	constructor(
		private readonly context: CatalogContext,
		private readonly queries: CatalogQueries,
	) {}
	async refresh(id: string, revision: number): Promise<LocalWorkDetail> {
		const started = performance.now();
		const scope = await this.context.scope();
		const work = this.context.requireWork(id, scope.ids);
		if (work.revision !== revision) conflict();
		this.context.options.logger.debug(
			{ event: "catalog.refresh_requested", workId: id, revision },
			"Manual catalog refresh requested.",
		);
		const link = this.context.options.store.link(id);
		if (!link) throw new Error("Provider link is missing.");
		const metadata = await this.context.options.metadata.get(link.reference, {
			refresh: true,
		});
		this.context.options.sources.assertAccessRevision(scope.revision);
		this.context.open();
		if (this.context.options.store.work(id)?.revision !== work.revision)
			conflict();
		this.context.options.logger.info(
			{
				event: "catalog.refresh_completed",
				workId: id,
				retained: Boolean(metadata.refreshError),
				code: metadata.refreshError?.code,
				elapsedMs: Math.round(performance.now() - started),
			},
			"Manual catalog refresh completed.",
		);

		return this.queries.getLocalWorkDetail(id);
	}
	async revalidate(
		id: string,
		signal: AbortSignal,
	): Promise<MetadataFailure | null> {
		this.context.open();
		const work = this.context.options.store.work(id);
		const link = this.context.options.store.link(id);
		if (!work || !link) return null;
		let metadata: CachedMetadata<WorkDetails>;
		try {
			metadata = await this.context.options.metadata.get(link.reference, {
				cachedOnly: true,
				signal,
			});
		} catch (error) {
			if (
				!(error instanceof MetadataError) ||
				error.failure.code !== "not-found"
			)
				throw error;
			// A retained snapshot may use an older adapter/projection cache key after an upgrade.
			metadata = await this.context.options.metadata.get(link.reference, {
				refresh: true,
				signal,
			});
		}
		if (metadata.stale) {
			if (
				metadata.refreshError?.retryAt &&
				metadata.refreshError.retryAt > Date.now()
			)
				return metadata.refreshError;
			metadata = await this.context.options.metadata.get(link.reference, {
				refresh: true,
				signal,
			});
		}
		signal.throwIfAborted();
		this.context.open();
		if (metadata.refreshError) return metadata.refreshError;
		return null;
	}
}

import type { Logger } from "pino";
import { SourceError } from "../../modules/acquisition/sources/domain/model.js";
import { jackettPolicy } from "./policy.js";

interface IndexerFailures {
	startedAt: number;
	sources: Set<string>;
	retryAt?: number;
}

/** A search that reaches the indexer after cooldown holds the request gate for the probe. */
export class JackettIndexerHealth {
	private readonly failures = new Map<string, IndexerFailures>();

	constructor(
		private readonly logger: Logger,
		private readonly now = Date.now,
	) {}

	check(indexer: string) {
		const retryAt = this.failures.get(indexer)?.retryAt;
		if (retryAt !== undefined && retryAt > this.now())
			throw new SourceError("upstream_failure", retryAt);
	}

	succeeded(indexer: string) {
		if (this.failures.get(indexer)?.retryAt !== undefined)
			this.logger.info(
				{ event: "acquisition.jackett_indexer_recovered", indexerId: indexer },
				"Jackett indexer search recovered.",
			);
		this.failures.delete(indexer);
	}

	failed(indexer: string, sourceId: string | undefined, error: unknown) {
		if (
			!(error instanceof SourceError) ||
			(error.code !== "upstream_failure" && error.code !== "request_timeout")
		)
			return;

		const now = this.now();
		let state = this.failures.get(indexer);
		if (!sourceId && state?.retryAt === undefined) return;
		if (
			!state ||
			(state.retryAt === undefined &&
				now - state.startedAt >= jackettPolicy.indexerFailureWindowMs)
		) {
			state = { startedAt: now, sources: new Set() };
			this.failures.set(indexer, state);
		}
		if (sourceId) state.sources.add(sourceId);
		if (
			state.retryAt === undefined &&
			state.sources.size < jackettPolicy.indexerFailureThreshold
		)
			return;

		state.retryAt = now + jackettPolicy.indexerCooldownMs;
		this.logger.warn(
			{
				event: "acquisition.jackett_indexer_cooldown",
				indexerId: indexer,
				retryAt: state.retryAt,
				code: error.code,
			},
			"Jackett indexer searches are cooling down.",
		);
		return new SourceError(error.code, state.retryAt);
	}
}

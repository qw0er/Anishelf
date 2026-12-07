import { createHash, randomUUID } from "node:crypto";
import type { SourceContext } from "../application/context.js";
import type { SourceRead } from "../domain/adapter.js";
import type { SourceQuery } from "../domain/binding.js";
import {
	SourceError,
	type SourceRecord,
	sourcePolicy,
} from "../domain/model.js";
import type { SourceReference } from "../domain/reference.js";
import type { SourceLifecycleStore } from "../infrastructure/store.js";
import type { SourceFetchOptions } from "../public.js";
import type { JackettConnection } from "./connection.js";
import { hasMoreHistory } from "./history.js";
import { jackettPolicy } from "./policy.js";

/** Private query adapter. It owns plans and connection validity, not the consumer API. */
export class JackettSource {
	private readonly references = new WeakMap<SourceReference, SourceQuery>();
	constructor(
		private readonly context: SourceContext,
		private readonly store: SourceLifecycleStore,
		private readonly connection?: JackettConnection,
	) {}
	reference(input: SourceQuery): SourceReference {
		this.context.open();
		if (!this.connection) throw new SourceError("source_unconfigured");
		const plan = this.connection.plan(input);
		const id = createHash("sha256")
			.update(
				JSON.stringify([
					"jackett",
					plan.generation,
					plan.indexerId,
					plan.titles,
				]),
			)
			.digest("hex");
		const reference = Object.freeze({ id });
		this.references.set(reference, plan);
		return reference;
	}
	plan(reference: SourceReference) {
		return this.references.get(reference);
	}
	current(generation: string) {
		return this.connection?.current(generation) ?? false;
	}
	async refresh(
		reference: SourceReference,
		mode: SourceFetchOptions["history"],
		freshLatest = false,
	): Promise<SourceRead> {
		const plan = this.references.get(reference);
		if (!plan) throw new SourceError("invalid_source_reference");
		if (!this.connection) throw new SourceError("source_unconfigured");
		const savedSource = this.store.source(reference.id);
		const saved = savedSource?.snapshot;
		const history = saved?.jackettHistory;
		const scan = history?.scan ?? {
			keywords: plan.titles.map(() => null),
			firstKeyword: 0,
		};
		const result =
			!freshLatest &&
			(scan.interrupted ||
				(!saved?.jackettSearchResume &&
					mode === "continue" &&
					hasMoreHistory(scan)))
				? await this.connection.search(plan, scan)
				: await this.connection.search(
						plan,
						undefined,
						freshLatest ? undefined : saved?.jackettSearchResume,
						freshLatest,
					);
		this.context.open();
		if (!this.current(plan.generation))
			throw new SourceError("source_conflict");
		const jackettHistory = result.scan
			? { scan: result.scan, active: hasMoreHistory(result.scan) }
			: history &&
				(mode === "hold" && !freshLatest
					? { ...history, active: false }
					: history);
		const entries = new Map(result.entries.map((entry) => [entry.id, entry]));
		if (jackettHistory || saved?.jackettSearchResume || result.resume) {
			for (const entry of saved?.entries ?? []) {
				const current = entries.get(entry.id);
				if (current) {
					if ((entry.observedAt ?? 0) > (current.observedAt ?? 0))
						entries.set(entry.id, entry);
				} else if (entries.size < sourcePolicy.maximumRetainedItems) {
					entries.set(entry.id, entry);
				}
			}
		}
		const checkedAt = this.context.now();
		const failures = result.failure ? (savedSource?.failures ?? 0) + 1 : 0;
		const record: SourceRecord = Object.freeze({
			id: reference.id,
			revision: randomUUID(),
			label: plan.indexerId,
			entries: Object.freeze(
				[...entries.values()].map((entry) =>
					Object.freeze({
						...entry,
						generation: plan.generation,
						download: entry.download ? Object.freeze(entry.download) : null,
					}),
				),
			),
			checkedAt,
			nextAttemptAt: result.failure
				? this.context.retryAt(failures, result.failure.retryAt)
				: history && mode === undefined && saved
					? saved.nextAttemptAt
					: checkedAt +
						(jackettHistory?.active
							? jackettPolicy.historyIntervalMs
							: this.context.refreshIntervalMs()),
			error: null,
			coverage: Object.freeze(result.coverage),
			outcome: entries.size ? "matches" : "no_match",
			...(result.resume ? { jackettSearchResume: result.resume } : {}),
			...(jackettHistory ? { jackettHistory } : {}),
		});
		return {
			record,
			generation: plan.generation,
			valid: () => this.current(plan.generation),
			persist: () => {
				const previous = this.store.source(record.id);
				this.store.saveSource({
					id: record.id,
					binding: { kind: "jackett", plan },
					enabled: previous?.enabled ?? false,
					failures,
					snapshot: structuredClone(record),
				});
			},
		};
	}
	close() {
		return this.connection?.close();
	}
}

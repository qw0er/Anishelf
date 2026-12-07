import { randomInt } from "node:crypto";
import {
	and,
	asc,
	desc,
	eq,
	gt,
	inArray,
	isNotNull,
	lt,
	or,
	sql,
} from "drizzle-orm";
import type { Logger } from "pino";
import type { Store } from "../../../../platform/database/store.js";
import type { DeepReadonly } from "../../../../shared/policy.js";
import { mediaSources } from "../../../resources/persistence.js";
import type { SourceRegistry } from "../../../resources/public.js";
import type { CompletionRecord } from "../domain/completion.js";
import type {
	HistoryCandidate,
	HistoryCursor,
	PlaybackProgress,
	PlaybackProgressUpdate,
	RegisteredSource,
	SavePlaybackProgressResult,
	SourceIdentity,
} from "../domain/model.js";
import { type PlaybackPolicy, playbackPolicy } from "../policy.js";
import { decodeCompletion, encodeCompletion } from "./completion-record.js";
import {
	readPlaybackCompletions,
	writePlaybackCompletions,
} from "./records.js";
import { playbackCompletions, playbackProgress } from "./schema.js";

// Schema-derived records stay inside the database adapter.
type PlaybackProgressRow = typeof playbackProgress.$inferSelect;

function toPlaybackProgress(
	row: PlaybackProgressRow,
	completed = row.completed,
): PlaybackProgress {
	return {
		...(completed === null ? {} : { completed }),
		sourceId: row.sourceId,
		positionMs: row.positionMs,
		durationMs: row.durationMs,
		lastViewedAtMs: row.lastViewedAtMs,
		generation: row.generation,
		lastSequence: row.lastSequence,
	};
}

function integer(value: number, minimum: number): void {
	if (!Number.isSafeInteger(value) || value < minimum)
		throw new RangeError(
			"Expected a nonnegative safe integer within the supported range.",
		);
}

/** Synchronous, short transactions. Filesystem checks belong to the caller. */
export class PlaybackRepository {
	constructor(
		private readonly store: Store,
		private readonly sources: SourceRegistry,
		private readonly policy: DeepReadonly<PlaybackPolicy> = playbackPolicy,
		private readonly logger?: Logger,
	) {}

	pruneHistory(): void {
		const removed = this.store.transaction((tx) => this.deleteOldHistory(tx), {
			behavior: "immediate",
		});
		this.logHistoryPruned(removed);
	}

	completions(sourceId?: string, pendingOnly = false): CompletionRecord[] {
		return this.store
			.select()
			.from(playbackCompletions)
			.where(
				and(
					sourceId ? eq(playbackCompletions.sourceId, sourceId) : undefined,
					pendingOnly
						? inArray(playbackCompletions.outcomeState, [
								"pending",
								"unavailable",
							])
						: undefined,
				),
			)
			.orderBy(asc(playbackCompletions.attemptedAt))
			.limit(pendingOnly ? 100 : 1000)
			.all()
			.map((row) => decodeCompletion(readPlaybackCompletions(this.store, row)));
	}
	saveCompletion(record: CompletionRecord): void {
		const existing = this.store
			.select({ id: playbackCompletions.id })
			.from(playbackCompletions)
			.where(eq(playbackCompletions.id, record.id))
			.get();
		if (!existing) {
			writePlaybackCompletions(this.store, encodeCompletion(record));
			return;
		}
		this.store
			.update(playbackCompletions)
			.set({
				attemptedAt: Date.now(),
				outcomeState: record.outcome.state,
				outcomeReason: record.outcome.reason,
				outcomeOperationId: record.outcome.operationId ?? null,
				outcomeRevision: record.outcome.revision ?? null,
			})
			.where(eq(playbackCompletions.id, record.id))
			.run();
	}

	registerSource(
		identity: SourceIdentity,
		nowMs = Date.now(),
	): RegisteredSource {
		return this.sources.registerSource(identity, nowMs);
	}

	get(sourceId: string): PlaybackProgress | undefined {
		const row = this.store
			.select({ progress: playbackProgress, completed: this.completionState() })
			.from(playbackProgress)
			.where(eq(playbackProgress.sourceId, sourceId))
			.get();
		return row ? toPlaybackProgress(row.progress, row.completed) : undefined;
	}

	openGeneration(sourceId: string): PlaybackProgress {
		return this.store.transaction(
			(tx) => {
				tx.insert(playbackProgress)
					// A pruned source can be opened again while its old session or completion still exists.
					.values({ sourceId, generation: randomInt(1, 2 ** 48 - 1) })
					.onConflictDoUpdate({
						target: playbackProgress.sourceId,
						set: {
							generation: sql`${playbackProgress.generation} + 1`,
							lastSequence: 0,
						},
					})
					.run();
				const row = tx
					.select({
						progress: playbackProgress,
						completed: this.completionState(),
					})
					.from(playbackProgress)
					.where(eq(playbackProgress.sourceId, sourceId))
					.get();
				if (!row) throw new Error("Progress initialization failed.");
				return toPlaybackProgress(row.progress, row.completed);
			},
			{ behavior: "immediate" },
		);
	}

	save(
		update: PlaybackProgressUpdate,
		nowMs = Date.now(),
	): SavePlaybackProgressResult {
		integer(nowMs, 0);
		integer(update.generation, 1);
		integer(update.sequence, 1);
		integer(update.positionMs, 0);
		if (update.durationMs !== null) integer(update.durationMs, 1);
		const positionMs =
			update.durationMs === null
				? update.positionMs
				: Math.min(update.positionMs, update.durationMs);
		let removed = 0;
		const result = this.store.transaction<SavePlaybackProgressResult>(
			(tx) => {
				const current = tx
					.select()
					.from(playbackProgress)
					.where(eq(playbackProgress.sourceId, update.sourceId))
					.get();
				if (
					!current ||
					current.generation !== update.generation ||
					update.sequence < current.lastSequence
				)
					return { status: "stale" };
				if (update.sequence === current.lastSequence) {
					return current.positionMs === positionMs &&
						current.durationMs === update.durationMs
						? { status: "duplicate", progress: toPlaybackProgress(current) }
						: { status: "stale" };
				}
				const progress = tx
					.update(playbackProgress)
					.set({
						positionMs,
						durationMs: update.durationMs,
						completed: update.completed ?? null,
						lastViewedAtMs: nowMs,
						lastSequence: update.sequence,
					})
					.where(eq(playbackProgress.sourceId, update.sourceId))
					.returning()
					.get();
				if (!progress) throw new Error("Progress save failed.");
				if (
					update.observation &&
					!tx
						.select({ id: playbackCompletions.id })
						.from(playbackCompletions)
						.where(eq(playbackCompletions.id, update.observation.id))
						.get()
				)
					writePlaybackCompletions(tx, {
						...encodeCompletion({
							id: update.observation.id,
							sourceId: update.sourceId,
							context: update.observation.context,
							outcome: { state: "pending", reason: "observation-recorded" },
						}),
						attemptedAt: 0,
					});

				if (current.lastViewedAtMs === null)
					removed = this.deleteOldHistory(tx);
				return { status: "saved", progress: toPlaybackProgress(progress) };
			},
			{ behavior: "immediate" },
		);
		this.logHistoryPruned(removed);
		return result;
	}

	listHistory(
		scopeIds: readonly string[],
		limit = this.policy.candidateBatchSize,
		offset = 0,
		view: "continue" | "recent" = "recent",
		after?: HistoryCursor,
	): HistoryCandidate[] {
		integer(limit, 1);
		integer(offset, 0);
		if (limit > this.policy.candidateBatchSize)
			throw new RangeError(
				`Candidate batch size must not exceed ${this.policy.candidateBatchSize}.`,
			);
		return this.store
			.select({
				source: mediaSources,
				progress: playbackProgress,
				completed: this.completionState(),
			})
			.from(playbackProgress)
			.innerJoin(mediaSources, eq(mediaSources.id, playbackProgress.sourceId))
			.where(
				and(
					inArray(mediaSources.rootId, [...scopeIds]),
					view === "continue" ? gt(playbackProgress.positionMs, 0) : undefined,
					isNotNull(playbackProgress.lastViewedAtMs),
					after
						? or(
								lt(playbackProgress.lastViewedAtMs, after.viewedAtMs),
								and(
									eq(playbackProgress.lastViewedAtMs, after.viewedAtMs),
									gt(playbackProgress.sourceId, after.sourceId),
								),
							)
						: undefined,
					view === "continue" ? sql`NOT ${this.completionState()}` : undefined,
				),
			)
			.orderBy(
				desc(playbackProgress.lastViewedAtMs),
				asc(playbackProgress.sourceId),
			)
			.limit(limit)
			.offset(offset)
			.all()
			.map(({ source, progress, completed }) => ({
				source: {
					id: source.id,
					rootId: source.rootId,
					fileId: source.fileId,
					relativePath: source.relativePath,
					sourceVersion: source.sourceVersion,
					createdAtMs: source.createdAtMs,
				},
				progress: toPlaybackProgress(progress, completed),
			}));
	}
	private deleteOldHistory(tx: Store): number {
		const oldRecords = tx
			.select({ sourceId: playbackProgress.sourceId })
			.from(playbackProgress)
			.where(isNotNull(playbackProgress.lastViewedAtMs))
			.orderBy(
				desc(playbackProgress.lastViewedAtMs),
				asc(playbackProgress.sourceId),
			)
			.limit(Number.MAX_SAFE_INTEGER)
			.offset(this.policy.maximumHistoryRecords);

		return tx
			.delete(playbackProgress)
			.where(inArray(playbackProgress.sourceId, oldRecords))
			.run().changes;
	}

	private logHistoryPruned(removed: number): void {
		if (removed > 0)
			this.logger?.info(
				{
					event: "playback.history_pruned",
					removed,
					limit: this.policy.maximumHistoryRecords,
				},
				"Old playback history removed.",
			);
	}

	private completionState() {
		// Older records have playback positions but no saved completion evidence.
		return sql`coalesce(${playbackProgress.completed}, (
			${playbackProgress.durationMs} IS NOT NULL AND (
				CAST(${playbackProgress.positionMs} AS REAL) / ${playbackProgress.durationMs} >= ${this.policy.completionRatio}
				OR ${playbackProgress.durationMs} - ${playbackProgress.positionMs} <= min(${this.policy.nearEndMs}, ${playbackProgress.durationMs} * ${this.policy.nearEndRatio})
			)
		))`.mapWith(Boolean);
	}
}

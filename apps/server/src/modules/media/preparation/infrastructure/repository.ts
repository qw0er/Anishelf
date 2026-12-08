import type { MediaInfo } from "@anishelf/media-tools";
import { and, asc, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { LRUCache } from "lru-cache";
import type { Store } from "../../../../platform/database/store.js";
import { freeze } from "../../../../shared/policy.js";
import { mediaSources } from "../../../resources/persistence.js";
import type { SourceRegistry } from "../../../resources/public.js";
import {
	activePreparationStatuses,
	type PreparationState,
	type PreparationTask,
	type PreparedArtifact,
} from "../domain/model.js";
import type { PreparationStore, PreparationSummaryRow } from "../ports.js";

import { readPreparationTasks, writePreparationTasks } from "./records.js";
import { preparationTasks, preparedArtifacts } from "./schema.js";

const maxTerminalHistory = 50;
const maxCachedProgress = 256;

function isActiveStatus(status: PreparationState["status"]): boolean {
	return (
		status === "queued" || status === "processing" || status === "cancelling"
	);
}

function compareTasks(
	a: PreparationTask,
	b: PreparationTask,
	activeFirst: boolean,
): number {
	if (activeFirst) {
		const aActive = isActiveStatus(a.state.status) ? 0 : 1;
		const bActive = isActiveStatus(b.state.status) ? 0 : 1;
		if (aActive !== bActive) return aActive - bActive;
	}
	if (a.createdAtMs !== b.createdAtMs) return b.createdAtMs - a.createdAtMs;
	return b.id.localeCompare(a.id);
}

export class PreparationRepository implements PreparationStore {
	private readonly recentTerminal = new LRUCache<string, PreparationTask>({
		max: maxTerminalHistory,
	});
	private readonly recentProgress = new LRUCache<
		string,
		NonNullable<PreparationState["progress"]>
	>({
		max: maxCachedProgress,
	});
	constructor(
		private readonly store: Store,
		private readonly sources: SourceRegistry,
	) {}
	private query() {
		return this.store
			.select({
				task: preparationTasks,
				source: mediaSources,
			})
			.from(preparationTasks)
			.innerJoin(mediaSources, eq(preparationTasks.sourceId, mediaSources.id));
	}
	private task(row: {
		task: typeof preparationTasks.$inferSelect;
		source: typeof mediaSources.$inferSelect;
	}): PreparationTask {
		const task = readPreparationTasks(this.store, row.task);
		const { status, failureReason, updatedAtMs } = task;
		const progress =
			status === "queued"
				? null
				: (this.recentProgress.get(row.task.id) ?? task.progress);
		let state: PreparationState;
		if (status === "queued" && progress === null && failureReason === null)
			state = { status, progress: null, failureReason: null, updatedAtMs };
		else if (
			(status === "processing" ||
				status === "cancelling" ||
				status === "ready") &&
			failureReason === null
		)
			state = { status, progress, failureReason: null, updatedAtMs };
		else throw new Error("Invalid persisted preparation state.");
		return {
			id: row.task.id,
			demand: task.demand ?? { origin: "manual" },
			filename: row.task.filename,
			profileId: row.task.profileId,
			createdAtMs: row.task.createdAtMs,
			state,
			spec: freeze({
				source: {
					scopeId: row.source.rootId,
					fileId: row.source.fileId,
					relativePath: row.source.relativePath,
					sourceVersion: row.source.sourceVersion,
				},
				executionPlanId: row.task.executionPlanId,
				profileFingerprint: row.task.profileFingerprint,
				settings: task.snapshot,
			}),
		};
	}
	list(
		limit?: number,
		fileId?: string,
		activeFirst = false,
	): PreparationTask[] {
		const persisted = this.query()
			.where(fileId ? eq(mediaSources.fileId, fileId) : undefined)
			.all()
			.map((row) => this.task(row));
		const seen = new Set(persisted.map((task) => task.id));
		const combined = [...persisted];
		for (const terminal of this.recentTerminal.values()) {
			if (seen.has(terminal.id)) continue;
			if (fileId && terminal.spec.source.fileId !== fileId) continue;
			combined.push(terminal);
		}
		combined.sort((a, b) => compareTasks(a, b, activeFirst));
		return limit === undefined ? combined : combined.slice(0, limit);
	}
	listMonitor(
		scopeIds: readonly string[],
		inactiveLimit: number,
	): { tasks: PreparationTask[]; hasMore: boolean } {
		if (scopeIds.length === 0) return { tasks: [], hasMore: false };
		const scopeSet = new Set(scopeIds);
		const inScope = inArray(mediaSources.rootId, [...scopeIds]);
		const activeRows = this.query()
			.where(
				and(
					inScope,
					inArray(preparationTasks.status, [...activePreparationStatuses]),
				),
			)
			.orderBy(desc(preparationTasks.createdAtMs), desc(preparationTasks.id))
			.all()
			.map((row) => this.task(row));
		const persistedInactive = this.query()
			.where(
				and(
					inScope,
					notInArray(preparationTasks.status, [...activePreparationStatuses]),
				),
			)
			.orderBy(desc(preparationTasks.createdAtMs), desc(preparationTasks.id))
			.limit(inactiveLimit + 1)
			.all()
			.map((row) => this.task(row));
		const seen = new Set([
			...activeRows.map((task) => task.id),
			...persistedInactive.map((task) => task.id),
		]);
		const inactive = [...persistedInactive];
		for (const terminal of this.recentTerminal.values()) {
			if (seen.has(terminal.id) || !scopeSet.has(terminal.spec.source.scopeId))
				continue;
			inactive.push(terminal);
		}
		inactive.sort((a, b) => compareTasks(a, b, false));
		return {
			tasks: [...activeRows, ...inactive.slice(0, inactiveLimit)],
			hasMore: inactive.length > inactiveLimit,
		};
	}
	summaries(
		scopeIds: readonly string[],
		fileIds: string[],
	): PreparationSummaryRow[] {
		const rows: PreparationSummaryRow[] = [];
		const scopeSet = new Set(scopeIds);
		const fileSet = new Set(fileIds);
		// Bound SQLite parameters; each chunk is a set query, never a query per file.
		for (let offset = 0; offset < fileIds.length; offset += 500) {
			rows.push(
				...this.store
					.select({
						fileId: mediaSources.fileId,
						sourceVersion: mediaSources.sourceVersion,
						profileId: preparationTasks.profileId,
						profileFingerprint: preparationTasks.profileFingerprint,
						status: preparationTasks.status,
						updatedAtMs: preparationTasks.updatedAtMs,
						published:
							sql<boolean>`exists(select 1 from ${preparedArtifacts} where ${preparedArtifacts.taskId} = ${preparationTasks.id})`.mapWith(
								Boolean,
							),
					})
					.from(preparationTasks)
					.innerJoin(
						mediaSources,
						eq(preparationTasks.sourceId, mediaSources.id),
					)
					.where(
						and(
							inArray(mediaSources.rootId, [...scopeIds]),
							inArray(mediaSources.fileId, fileIds.slice(offset, offset + 500)),
						),
					)
					.all(),
			);
		}
		for (const terminal of this.recentTerminal.values()) {
			const source = terminal.spec.source;
			if (!scopeSet.has(source.scopeId) || !fileSet.has(source.fileId))
				continue;
			rows.push({
				fileId: source.fileId,
				sourceVersion: source.sourceVersion,
				profileId: terminal.profileId,
				profileFingerprint: terminal.spec.profileFingerprint,
				status: terminal.state.status,
				updatedAtMs: terminal.state.updatedAtMs,
				published: false,
			});
		}
		return rows;
	}

	get(id: string): PreparationTask | undefined {
		const terminal = this.recentTerminal.get(id);
		if (terminal) return terminal;
		const row = this.query().where(eq(preparationTasks.id, id)).get();
		return row ? this.task(row) : undefined;
	}
	find(planId: string): PreparationTask | undefined {
		const row = this.query()
			.where(eq(preparationTasks.executionPlanId, planId))
			.get();
		if (row) return this.task(row);
		for (const terminal of this.recentTerminal.values())
			if (terminal.spec.executionPlanId === planId) return terminal;
		return undefined;
	}
	queuedCount(): number {
		return (
			this.store
				.select({ value: sql<number>`count(*)` })
				.from(preparationTasks)
				.where(eq(preparationTasks.status, "queued"))
				.get()?.value ?? 0
		);
	}
	findReusable(
		fileId: string,
		sourceVersion: string,
		profileFingerprint: string,
	): PreparationTask[] {
		return this.query()
			.where(
				and(
					eq(mediaSources.fileId, fileId),
					eq(mediaSources.sourceVersion, sourceVersion),
					eq(preparationTasks.profileFingerprint, profileFingerprint),
					inArray(preparationTasks.status, ["queued", "processing", "ready"]),
				),
			)
			.all()
			.map((row) => this.task(row));
	}

	nextQueued(): PreparationTask | undefined {
		const row = this.query()
			.where(eq(preparationTasks.status, "queued"))
			.orderBy(
				sql`case when ${preparationTasks.origin} = 'manual' then 0 else 1 end`,
				asc(preparationTasks.updatedAtMs),
				asc(preparationTasks.id),
			)
			.limit(1)
			.get();
		return row ? this.task(row) : undefined;
	}
	artifactBytes(): number {
		return (
			this.store
				.select({
					value: sql<number>`coalesce(sum(${preparedArtifacts.sizeBytes}), 0)`,
				})
				.from(preparedArtifacts)
				.get()?.value ?? 0
		);
	}
	insert(task: PreparationTask): void {
		if (task.state.status === "failed" || task.state.status === "cancelled") {
			this.recentProgress.delete(task.id);
			this.recentTerminal.set(task.id, task);
			return;
		}
		this.recentTerminal.delete(task.id);
		if (task.state.progress !== null)
			this.recentProgress.set(task.id, task.state.progress);
		else this.recentProgress.delete(task.id);
		this.store.transaction(() => {
			const source = this.sources.registerSource(task.spec.source);
			writePreparationTasks(this.store, {
				id: task.id,
				demand: task.demand ?? { origin: "manual" },
				sourceId: source.id,
				executionPlanId: task.spec.executionPlanId,
				profileFingerprint: task.spec.profileFingerprint,
				profileId: task.profileId,
				filename: task.filename,
				snapshot: task.spec.settings,
				...task.state,
				createdAtMs: task.createdAtMs,
			});
		});
	}
	/** Active and artifact-linked tasks persist in SQLite; failed/cancelled history stays in memory. */
	save(task: PreparationTask): void {
		const { status, updatedAtMs } = task.state;
		if (status === "failed" || status === "cancelled") {
			this.store
				.delete(preparationTasks)
				.where(eq(preparationTasks.id, task.id))
				.run();
			this.recentProgress.delete(task.id);
			this.recentTerminal.set(task.id, task);
			return;
		}
		if (task.state.progress !== null)
			this.recentProgress.set(task.id, task.state.progress);
		else this.recentProgress.delete(task.id);
		const wasTerminal = this.recentTerminal.delete(task.id);
		if (wasTerminal) {
			this.insert(task);
			return;
		}
		const updated = this.store
			.update(preparationTasks)
			.set({
				status,
				origin: task.demand?.origin ?? "manual",
				presetId: task.demand?.presetId ?? null,
				presetFingerprint: task.demand?.presetFingerprint ?? null,
				profileId: task.profileId,
				updatedAtMs,
			})
			.where(eq(preparationTasks.id, task.id))
			.run();
		if (updated.changes === 0) this.insert(task);
	}
	publish(task: PreparationTask, artifact: PreparedArtifact): void {
		this.store.transaction(() => {
			this.save(task);
			const { delivery: _delivery, ...row } = artifact;
			this.store.insert(preparedArtifacts).values(row).run();
		});
	}
	artifact(id: string): PreparedArtifact | undefined {
		const row = this.store
			.select()
			.from(preparedArtifacts)
			.where(eq(preparedArtifacts.id, id))
			.get();
		return row ? { ...row, delivery: "file" } : undefined;
	}
	artifacts(): PreparedArtifact[] {
		return this.store
			.select()
			.from(preparedArtifacts)
			.all()
			.map((row) => ({ ...row, delivery: "file" }));
	}
	saveArtifactInfo(id: string, info: MediaInfo): void {
		this.store
			.update(preparedArtifacts)
			.set({ info })
			.where(eq(preparedArtifacts.id, id))
			.run();
	}
	removeArtifact(task: PreparationTask): void {
		this.store.transaction(() => {
			this.store
				.delete(preparedArtifacts)
				.where(eq(preparedArtifacts.taskId, task.id))
				.run();
			this.save(task);
		});
	}
}

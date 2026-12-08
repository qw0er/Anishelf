import type { Store } from "../../../../platform/database/store.js";
import * as s from "./schema.js";
import type { PreparationRecord } from "./task-record.js";

export function readPreparationTasks(
	_store: Store,
	row: typeof s.preparationTasks.$inferSelect,
): PreparationRecord {
	return {
		id: row.id,
		demand: {
			origin: row.origin,
			...(row.presetId === null ? {} : { presetId: row.presetId }),
			...(row.presetFingerprint === null
				? {}
				: { presetFingerprint: row.presetFingerprint }),
		},
		sourceId: row.sourceId,
		executionPlanId: row.executionPlanId,
		profileId: row.profileId,
		profileFingerprint: row.profileFingerprint,
		filename: row.filename,
		snapshot: row.snapshot,
		status: row.status,
		progress: null,
		failureReason: null,
		createdAtMs: row.createdAtMs,
		updatedAtMs: row.updatedAtMs,
	};
}

export function writePreparationTasks(
	connection: Store,
	value: PreparationRecord,
): void {
	if (value.status === "failed" || value.status === "cancelled")
		throw new Error(
			"Terminal failed/cancelled preparation tasks are not persisted to SQLite.",
		);
	const row = {
		id: value.id,
		origin: value.demand?.origin ?? "manual",
		presetId: value.demand?.presetId ?? null,
		presetFingerprint: value.demand?.presetFingerprint ?? null,
		sourceId: value.sourceId,
		executionPlanId: value.executionPlanId,
		profileId: value.profileId,
		profileFingerprint: value.profileFingerprint,
		filename: value.filename,
		snapshot: value.snapshot,
		status: value.status,
		createdAtMs: value.createdAtMs,
		updatedAtMs: value.updatedAtMs,
	};
	connection
		.insert(s.preparationTasks)
		.values(row)
		.onConflictDoUpdate({ target: s.preparationTasks.id, set: row })
		.run();
}

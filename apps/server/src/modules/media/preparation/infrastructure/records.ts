import {
	legacyAudio,
	legacyVideo,
} from "@anishelf/media-tools/encoding-policy";
import type { Store } from "../../../../platform/database/store.js";
import type { PreparationSettingsSnapshot } from "../snapshot.js";
import * as s from "./schema.js";
import type { PreparationRecord } from "./task-record.js";

// LEGACY_COMPAT(transcode-v1-snapshot): Normalize persisted v1 preparation snapshots into v2 encoding parameters at the SQLite read boundary.
function normalizeSnapshot(
	snapshot: PreparationSettingsSnapshot,
): PreparationSettingsSnapshot {
	if (snapshot.version !== 1 && snapshot.plan.compilerVersion === 2)
		return snapshot;
	const { plan } = snapshot;
	return {
		...snapshot,
		plan: {
			...plan,
			...(plan.videoParameters
				? {
						videoParameters: legacyVideo(
							plan.videoParameters as unknown as Record<string, unknown>,
						),
					}
				: {}),
			...(plan.audioParameters
				? {
						audioParameters: legacyAudio(
							plan.audioParameters as unknown as Record<string, unknown>,
						),
					}
				: {}),
			...(plan.audioTracks
				? {
						audioTracks: plan.audioTracks.map((track) => ({
							...track,
							...(track.parameters
								? {
										parameters: legacyAudio(
											track.parameters as unknown as Record<string, unknown>,
										),
									}
								: {}),
						})),
					}
				: {}),
		},
	};
}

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
		snapshot: normalizeSnapshot(row.snapshot),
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

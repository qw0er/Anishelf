import type { MediaInfo } from "@anishelf/media-tools";
import { sql } from "drizzle-orm";
import {
	check,
	index,
	integer,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { mediaSources } from "../../../resources/persistence.js";
import type { PreparationSettingsSnapshot } from "../snapshot.js";

const durablePreparationStatuses = [
	"queued",
	"processing",
	"cancelling",
	"ready",
] as const;

export const preparedArtifacts = sqliteTable(
	"prepared_artifacts",
	{
		id: text("id").primaryKey(),
		taskId: text("task_id")
			.notNull()
			.unique()
			.references(() => preparationTasks.id, { onDelete: "restrict" }),
		sizeBytes: integer("size_bytes").notNull(),
		mimeType: text("mime_type").notNull(),
		info: text("info", { mode: "json" }).$type<MediaInfo>(),
	},
	(table) => [
		check("prepared_size", sql`${table.sizeBytes} > 0`),
		check(
			"prepared_info",
			sql`${table.info} IS NULL OR json_valid(${table.info})`,
		),
	],
);

export const preparationTasks = sqliteTable(
	"preparation_tasks",
	{
		id: text("id").primaryKey().notNull(),
		sourceId: text("source_id")
			.notNull()
			.references(() => mediaSources.id, { onDelete: "restrict" }),
		executionPlanId: text("execution_plan_id").notNull(),
		profileId: text("profile_id").notNull(),
		profileFingerprint: text("profile_fingerprint").notNull(),
		filename: text("filename").notNull(),
		snapshot: text("extended_snapshot", { mode: "json" })
			.$type<PreparationSettingsSnapshot>()
			.notNull(),
		origin: text("origin", { enum: ["manual", "automatic"] })
			.notNull()
			.default("manual"),
		presetId: text("preset_id"),
		presetFingerprint: text("preset_fingerprint"),
		status: text("status", { enum: durablePreparationStatuses }).notNull(),
		createdAtMs: integer("created_at_ms").notNull(),
		updatedAtMs: integer("updated_at_ms").notNull(),
	},
	(table) => [
		check("preparation_snapshot", sql`json_valid(${table.snapshot})`),
		check(
			"preparation_tasks_status_0",
			sql`${table.status} IN ('queued', 'processing', 'cancelling', 'ready')`,
		),
		uniqueIndex("preparation_tasks_execution_plan_id_unique").on(
			table.executionPlanId,
		),
		index("preparation_queue").on(table.status, table.updatedAtMs, table.id),
		index("preparation_source").on(table.sourceId),
	],
);

import { sql } from "drizzle-orm";
import {
	check,
	index,
	integer,
	sqliteTable,
	text,
} from "drizzle-orm/sqlite-core";

/** Cache database table (`cache.sqlite`). */
export const idMappingDatasets = sqliteTable(
	"id_mapping_datasets",
	{
		datasetId: text("dataset_id").primaryKey().notNull(),
		etag: text("etag"),
		lastModified: text("last_modified"),
		fetchedAt: integer("fetched_at"),
		nextAttemptAt: integer("next_attempt_at").notNull(),
		failures: integer("failures").notNull(),
		entryCount: integer("entry_count").notNull(),
		error: text("error"),
	},
	(table) => [
		check("id_mapping_datasets_next_attempt", sql`${table.nextAttemptAt} >= 0`),
		check("id_mapping_datasets_failures", sql`${table.failures} >= 0`),
		check("id_mapping_datasets_entry_count", sql`${table.entryCount} >= 0`),
	],
);

/** Cache database table (`cache.sqlite`). */
export const idMappingEdges = sqliteTable(
	"id_mapping_edges",
	{
		datasetId: text("dataset_id").notNull(),
		sourceProvider: text("source_provider").notNull(),
		sourceId: text("source_id").notNull(),
		targetProvider: text("target_provider").notNull(),
		targetId: text("target_id").notNull(),
		season: integer("season"),
		episodeOffset: integer("episode_offset"),
		episodeRanges: text("episode_ranges", { mode: "json" }).$type<Record<
			string,
			string
		> | null>(),
	},
	(table) => [
		check(
			"id_mapping_edges_ranges",
			sql`${table.episodeRanges} IS NULL OR json_valid(${table.episodeRanges})`,
		),
		index("id_mapping_edges_lookup").on(
			table.sourceProvider,
			table.sourceId,
			table.targetProvider,
		),
		index("id_mapping_edges_dataset").on(table.datasetId),
	],
);

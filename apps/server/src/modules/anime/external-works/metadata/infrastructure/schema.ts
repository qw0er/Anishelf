import { sql } from "drizzle-orm";
import {
	check,
	index,
	integer,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";

import type { MetadataTitle } from "../domain/model.js";

/** Cache database table (`cache.sqlite`). */
export const metadataArtwork = sqliteTable(
	"metadata_artwork",
	{
		id: text("id").primaryKey(),
		key: text("asset_key").notNull(),
		url: text("url").notNull(),
		mimeType: text("mime_type").notNull(),
		sizeBytes: integer("size_bytes").notNull(),
		accessedAt: integer("accessed_at").notNull(),
	},
	(table) => [
		check("metadata_artwork_size", sql`${table.sizeBytes} >= 0`),
		index("metadata_artwork_lru").on(table.accessedAt),
	],
);

/** Cache database table (`cache.sqlite`). */
export const metadataSnapshots = sqliteTable(
	"metadata_snapshots",
	{
		id: text("id").primaryKey().notNull(),
		key: text("key").notNull(),
		kind: text("kind", {
			enum: ["search", "detail", "relations", "airing", "episodes"],
		}).notNull(),
		fetchedAt: integer("fetched_at").notNull(),
		expiresAt: integer("expires_at").notNull(),
		accessedAt: integer("accessed_at").notNull(),
		failurePresent: integer("failure_present", { mode: "boolean" }).notNull(),
		failureCode:
			text("failure_code").$type<
				import("../domain/model.js").MetadataFailure["code"]
			>(),
		failureMessage: text("failure_message"),
		failureRetryAt: integer("failure_retry_at"),
		data: text("data", { mode: "json" }).$type<unknown>().notNull(),
	},
	(table) => [
		check(
			"metadata_snapshot_failure",
			sql`${table.failurePresent} = 0 OR (${table.failureCode} IS NOT NULL AND ${table.failureMessage} IS NOT NULL)`,
		),
		check(
			"metadata_snapshots_kind_0",
			sql`${table.kind} IN ('search', 'detail', 'relations', 'airing', 'episodes')`,
		),
		check(
			"metadata_snapshots_failure_present_0",
			sql`${table.failurePresent} IN (0,1)`,
		),
		check("metadata_snapshot_data", sql`json_valid(${table.data})`),
		index("metadata_cache_key").on(table.key, table.fetchedAt),
		index("metadata_lru").on(table.kind, table.accessedAt),
	],
);

/** Cache database table (`cache.sqlite`): shared current summary index. */
export const metadataWorks = sqliteTable(
	"metadata_works",
	{
		key: text("key").primaryKey(),
		provider: text("provider").notNull(),
		providerId: text("provider_id").notNull(),
		providerTitle: text("provider_title").notNull(),
		titles: text("titles", { mode: "json" }).$type<MetadataTitle[]>().notNull(),
		format: text("format"),
		year: integer("year"),
		episodeCount: integer("episode_count"),
		status: text("status"),
		nextAiringEpisode: integer("next_airing_episode"),
		nextAiringAt: integer("next_airing_at"),
		coverUrl: text("cover_url"),
		fetchedAt: integer("fetched_at").notNull(),
		detail: integer("detail", { mode: "boolean" }).notNull(),
		detailSnapshotId: text("detail_snapshot_id"),
	},
	(table) => [
		check("metadata_work_titles", sql`json_valid(${table.titles})`),
		index("metadata_work_filter").on(table.format, table.year),
	],
);

/** Main database table (`anishelf.sqlite`): permanent private source mappings, independent of evictable caches. */
export const metadataReferences = sqliteTable(
	"metadata_references",
	{
		id: text("id").primaryKey(),
		provider: text("provider").notNull(),
		providerId: text("provider_id").notNull(),
		workId: text("work_id").notNull(),
	},
	(table) => [
		index("metadata_reference_work").on(table.workId),
		uniqueIndex("metadata_reference_work_unique").on(table.workId),
		uniqueIndex("metadata_reference_source").on(
			table.provider,
			table.providerId,
		),
	],
);

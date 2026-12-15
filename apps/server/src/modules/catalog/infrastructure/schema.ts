import { sql } from "drizzle-orm";
import {
	check,
	index,
	integer,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { mediaSources } from "../../resources/persistence.js";
import type { AcquisitionProvenance } from "../domain/acquisition.js";

export const catalogMetadataLinks = sqliteTable(
	"catalog_provider_links",
	{
		workId: text("work_id")
			.primaryKey()
			.references(() => catalogWorks.id, { onDelete: "restrict" }),
		metadataWorkId: text("metadata_work_id").notNull(),
		snapshotId: text("snapshot_id").notNull(),
	},
	(table) => [
		uniqueIndex("catalog_metadata_identity").on(table.metadataWorkId),
	],
);

export const catalogEpisodes = sqliteTable(
	"catalog_episodes",
	{
		id: text("id").primaryKey(),
		workId: text("work_id")
			.notNull()
			.references(() => catalogWorks.id, { onDelete: "restrict" }),
		kind: text("kind", { enum: ["regular", "special", "movie"] }).notNull(),
		number: text("number").notNull(),
		label: text("label").notNull(),
		provenance: text("provenance", {
			enum: ["confirmed", "count-derived"],
		}).notNull(),
	},
	(table) => [
		check(
			"catalog_episode_kind",
			sql`${table.kind} IN ('regular', 'special', 'movie')`,
		),
		check(
			"catalog_episode_provenance",
			sql`${table.provenance} IN ('confirmed', 'count-derived')`,
		),
		uniqueIndex("catalog_episode_identity").on(
			table.workId,
			table.kind,
			table.number,
		),
	],
);

export const catalogWorks = sqliteTable(
	"catalog_works",
	{
		id: text("id").primaryKey().notNull(),
		revision: integer("revision").notNull(),
		createdAt: integer("created_at").notNull(),
		updatedAt: integer("updated_at").notNull(),
	},
	(table) => [check("catalog_works_revision_0", sql`${table.revision} >= 0`)],
);

export const catalogAssociations = sqliteTable(
	"catalog_associations",
	{
		id: text("id").primaryKey().notNull(),
		sourceId: text("source_id")
			.notNull()
			.references(() => mediaSources.id, { onDelete: "restrict" }),
		episodeId: text("episode_id")
			.notNull()
			.references(() => catalogEpisodes.id, { onDelete: "restrict" }),
		rawNumbers: text("raw_numbers", { mode: "json" })
			.$type<string[]>()
			.notNull()
			.default(sql`'[]'`),
		reason: text("reason").notNull(),
		operationKey: text("operation_key").notNull(),
		offset: integer("offset").notNull(),
	},
	(table) => [
		check(
			"catalog_associations_raw_numbers",
			sql`json_valid(${table.rawNumbers})`,
		),
		uniqueIndex("catalog_source_episode").on(table.sourceId, table.episodeId),
		index("catalog_episode_sources").on(table.episodeId),
	],
);

export const catalogReviews = sqliteTable(
	"catalog_reviews",
	{
		decisionAt: integer("decision_at")
			.notNull()
			.default(0)
			.$defaultFn(Date.now),
		id: text("id")
			.primaryKey()
			.notNull()
			.references(() => mediaSources.id, { onDelete: "restrict" }),
		available: integer("available", { mode: "boolean" }).notNull(),
		revision: integer("revision").notNull(),
		decision: text("decision", {
			enum: ["pending", "confirmed", "rejected"],
		}).notNull(),
		decisionOrigin: text("decision_origin", {
			enum: ["manual", "identification", "acquisition", "legacy"],
		})
			.notNull()
			.default("legacy"),
		acquisition: text("acquisition", {
			mode: "json",
		}).$type<AcquisitionProvenance>(),
		reason: text("reason"),
		identificationFingerprint: text("identification_fingerprint"),
	},
	(table) => [
		check("catalog_reviews_available_0", sql`${table.available} IN (0, 1)`),
		check("catalog_reviews_revision_0", sql`${table.revision} >= 0`),
		check(
			"catalog_reviews_decision_0",
			sql`${table.decision} IN ('pending', 'confirmed', 'rejected')`,
		),
		index("catalog_reviews_decision").on(table.decision, table.id),
	],
);

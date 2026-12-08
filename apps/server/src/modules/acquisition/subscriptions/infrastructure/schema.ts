import { sql } from "drizzle-orm";
import {
	check,
	index,
	integer,
	sqliteTable,
	text,
} from "drizzle-orm/sqlite-core";
import type { SourceInput } from "../../sources/public.js";
import type { Subscription } from "../domain/model.js";

export const acquisitionSubscriptions = sqliteTable(
	"acquisition_subscriptions",
	{
		schedule: text("schedule", { mode: "json" }).$type<
			Subscription["schedule"]
		>(),
		automatic: text("automatic", { mode: "json" }).$type<
			Subscription["automatic"]
		>(),
		createdBy: text("created_by"),
		watchingAccountId: text("watching_account_id"),
		completion: text("completion", { mode: "json" }).$type<
			Subscription["completion"]
		>(),
		lastError: text("last_error"),
		lastErrorPresent: integer("last_error_present", {
			mode: "boolean",
		}).notNull(),
		workKey: text("work_key").primaryKey().notNull(),
		feedId: text("feed_id"),
		sourceInput: text("source_input", { mode: "json" }).$type<SourceInput>(),
		startEpisode: integer("start_episode").notNull(),
		profileId: text("profile_id"),
		enabled: integer("enabled", { mode: "boolean" }).notNull(),
		revision: text("revision").notNull(),
	},
	(table) => [
		check(
			"acquisition_subscriptions_last_error_present_0",
			sql`${table.lastErrorPresent} IN (0, 1)`,
		),
		check(
			"acquisition_subscriptions_start_episode_0",
			sql`${table.startEpisode} >= 1`,
		),
		check(
			"acquisition_subscriptions_enabled_0",
			sql`${table.enabled} IN (0, 1)`,
		),
		index("acquisition_subscriptions_feed").on(table.feedId),
	],
);

export const acquisitionAuthorizations = sqliteTable(
	"acquisition_authorizations",
	{
		workKey: text("work_key").primaryKey().notNull(),
		feedId: text("feed_id").notNull(),
		startEpisode: integer("start_episode").notNull(),
		destinationRevision: text("destination_revision").notNull(),
		connectionGeneration: text("connection_generation").notNull(),
	},
	(table) => [
		check(
			"acquisition_authorizations_start_episode_0",
			sql`${table.startEpisode} >= 1`,
		),
	],
);

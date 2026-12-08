import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const acquisitionSources = sqliteTable("acquisition_sources", {
	id: text("id").primaryKey().notNull(),
	binding: text("binding", { mode: "json" })
		.$type<import("./store.js").ManagedSource["binding"]>()
		.notNull(),
	enabled: integer("enabled", { mode: "boolean" }).notNull(),
	failures: integer("failures").notNull(),
});

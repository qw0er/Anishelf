import { sql } from "drizzle-orm";
import { check, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Candidate } from "../domain/model.js";

/** Cache database table (`cache.sqlite`) storing only the active poll candidates per subscription. */
export const acquisitionCandidatesCache = sqliteTable(
	"acquisition_candidates_cache",
	{
		workKey: text("work_key").primaryKey().notNull(),
		candidates: text("candidates", { mode: "json" })
			.$type<Candidate[]>()
			.notNull(),
	},
	(table) => [
		check(
			"acquisition_candidates_cache_json",
			sql`json_valid(${table.candidates})`,
		),
	],
);

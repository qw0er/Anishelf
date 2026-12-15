import type { IdentificationResult } from "@anishelf/anime-identification";
import { sql } from "drizzle-orm";
import { check, sqliteTable, text } from "drizzle-orm/sqlite-core";

export type StoredReviewResult = Omit<IdentificationResult, "source">;

/** Disposable cache database table (`cache.sqlite`) storing identification evidence and pending proposals. */
export const catalogReviewResults = sqliteTable(
	"catalog_review_results",
	{
		id: text("id").primaryKey().notNull(),
		result: text("result", { mode: "json" })
			.$type<StoredReviewResult>()
			.notNull(),
	},
	(table) => [
		check("catalog_review_results_json", sql`json_valid(${table.result})`),
	],
);

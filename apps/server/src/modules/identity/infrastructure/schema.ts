import { index, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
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

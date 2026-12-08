import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const deviceSessions = sqliteTable(
	"auth_device_sessions",
	{
		id: text("id").primaryKey().notNull(),
		name: text("name").notNull(),
		tokenHash: text("token_hash").notNull().unique(),
		fingerprint: text("fingerprint").notNull(),
		createdAt: integer("created_at").notNull(),
		expiresAt: integer("expires_at").notNull(),
	},
	(table) => [index("auth_device_sessions_expiry").on(table.expiresAt)],
);

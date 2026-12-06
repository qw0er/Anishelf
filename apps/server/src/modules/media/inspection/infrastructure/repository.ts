import { and, desc, eq, lt, sql } from "drizzle-orm";
import type { Store } from "../../../../platform/database/store.js";
import type { InspectionStore } from "../ports.js";
import { mediaInspections } from "./schema.js";

const rowLimit = 50_000;
const pruneBatch = 128;

export class InspectionRepository implements InspectionStore {
	private writesUntilPrune = 0;
	constructor(private readonly store: Store) {}
	find(scopeId: string, fileId: string) {
		const key = and(
			eq(mediaInspections.scopeId, scopeId),
			eq(mediaInspections.fileId, fileId),
		);
		const row = this.store.select().from(mediaInspections).where(key).get();
		if (!row) return null;
		const { accessedAt, ...inspection } = row;
		const now = Date.now();
		if (accessedAt < now - 15 * 60_000)
			this.store
				.update(mediaInspections)
				.set({ accessedAt: now })
				.where(and(key, lt(mediaInspections.accessedAt, now - 15 * 60_000)))
				.run();
		return inspection;
	}
	save(value: Parameters<InspectionStore["save"]>[0]) {
		const record = { ...value, accessedAt: Date.now() };
		this.store.transaction((store) => {
			store
				.insert(mediaInspections)
				.values(record)
				.onConflictDoUpdate({
					target: [mediaInspections.scopeId, mediaInspections.fileId],
					set: record,
				})
				.run();
			if (this.writesUntilPrune > 0) return;
			const overflow = store
				.select({ rowid: sql<number>`rowid` })
				.from(mediaInspections)
				.orderBy(desc(mediaInspections.accessedAt), desc(sql`rowid`))
				.limit(Number.MAX_SAFE_INTEGER)
				.offset(rowLimit - pruneBatch + 1);
			store.delete(mediaInspections).where(sql`rowid IN (${overflow})`).run();
			this.writesUntilPrune = pruneBatch;
		});
		this.writesUntilPrune--;
	}

	reconcile(
		scopes: readonly string[],
		files: ReadonlyMap<string, string>,
		configuredScopes: readonly string[],
	) {
		let removed = 0;
		this.store.transaction(() => {
			for (const row of this.store
				.select({
					scopeId: mediaInspections.scopeId,
					fileId: mediaInspections.fileId,
					sourceVersion: mediaInspections.sourceVersion,
				})
				.from(mediaInspections)
				.all())
				if (
					!configuredScopes.includes(row.scopeId) ||
					(scopes.includes(row.scopeId) &&
						files.get(row.fileId) !== row.sourceVersion)
				) {
					this.store
						.delete(mediaInspections)
						.where(
							and(
								eq(mediaInspections.scopeId, row.scopeId),
								eq(mediaInspections.fileId, row.fileId),
							),
						)
						.run();
					removed++;
				}
		});
		return removed;
	}
}

import { and, desc, eq, sql } from "drizzle-orm";
import { LRUCache } from "lru-cache";
import type { Store } from "../../../../platform/database/store.js";
import type { InspectionStore } from "../ports.js";
import { mediaInspections } from "./schema.js";

const rowLimit = 50_000;
const pruneBatch = 128;
const memoryLimit = 5_000;

type InspectionRecord = NonNullable<ReturnType<InspectionStore["find"]>>;

function cacheKey(scopeId: string, fileId: string): string {
	return `${scopeId}\0${fileId}`;
}

export class InspectionRepository implements InspectionStore {
	private writesUntilPrune = 0;
	private readonly memory = new LRUCache<string, InspectionRecord>({
		max: memoryLimit,
	});
	constructor(private readonly store: Store) {}
	find(scopeId: string, fileId: string) {
		const key = cacheKey(scopeId, fileId);
		const cached = this.memory.get(key);
		if (cached) return cached;
		const row = this.store
			.select()
			.from(mediaInspections)
			.where(
				and(
					eq(mediaInspections.scopeId, scopeId),
					eq(mediaInspections.fileId, fileId),
				),
			)
			.get();
		if (!row) return null;
		const { accessedAt: _accessedAt, ...inspection } = row;
		this.memory.set(key, inspection);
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
		this.memory.set(cacheKey(value.scopeId, value.fileId), value);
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
					this.memory.delete(cacheKey(row.scopeId, row.fileId));
					removed++;
				}
		});
		return removed;
	}
}

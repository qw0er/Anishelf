import { randomUUID } from "node:crypto";
import type { ExternalWorkReference } from "@anishelf/contracts/references";
import { workKey } from "@anishelf/contracts/references";
import { and, asc, desc, eq, inArray, ne, notInArray, sql } from "drizzle-orm";
import { LRUCache } from "lru-cache";
import type { Logger } from "pino";
import type { Store } from "../../../../../platform/database/store.js";
import { metadataDefaults } from "../defaults.js";
import type { MetadataTitle } from "../domain/model.js";
import {
	type CollaborationEvidence,
	type LegacyNameEvidence,
	readDocumentEvidences,
} from "../domain/project-document.js";
import type {
	MetadataFailure,
	Page,
	WorkRelation,
	WorkSummary,
} from "../domain/source-model.js";
import type { ArtworkRecord, CacheEntry, MetadataStore } from "../ports.js";
import {
	metadataArtwork,
	metadataReferences,
	metadataSnapshots,
	metadataWorks,
} from "./schema.js";
import {
	type MetadataWorkRow,
	saveWorkSummary,
	type WorkSummaryInput,
} from "./works.js";

export interface MetadataWorkIndex {
	workSummary(key: string): MetadataWorkRow | undefined;
	saveSummary(work: WorkSummaryInput, fetchedAt: number): void;
	saveSummaries(items: readonly WorkSummaryInput[], fetchedAt: number): void;
}

export class MetadataRepository implements MetadataStore, MetadataWorkIndex {
	private readonly search = this.transientCache(
		250,
		16 * 1024 ** 2,
		7 * 86_400_000,
	);
	// Retain transient airing entries past airingFreshMs to preserve stale-while-revalidate behavior.
	private readonly airing = this.transientCache(100, 8 * 1024 ** 2, 86_400_000);
	private readonly accessed = new Map<string, number>();
	private readonly pins = new Map<string, Set<string>>();
	private worksCache: Map<string, MetadataWorkRow> | undefined;
	private flushTimer?: NodeJS.Timeout | undefined;

	constructor(
		private readonly store: Store,
		private readonly cacheStore: Store = store,
		private readonly logger?: Logger,
	) {}

	private ensureWorksCache(): Map<string, MetadataWorkRow> {
		if (!this.worksCache) {
			const map = new Map<string, MetadataWorkRow>();
			for (const row of this.cacheStore.select().from(metadataWorks).all())
				map.set(row.key, row);
			this.worksCache = map;
		}
		return this.worksCache;
	}

	private recordWork(row: MetadataWorkRow): void {
		if (this.worksCache) this.worksCache.set(row.key, row);
	}

	workSummary(key: string): MetadataWorkRow | undefined {
		return this.ensureWorksCache().get(key);
	}

	saveSummary(work: WorkSummaryInput, fetchedAt: number): void {
		saveWorkSummary(
			this.cacheStore,
			this.store,
			work,
			fetchedAt,
			false,
			null,
			(row) => this.recordWork(row),
		);
	}

	saveSummaries(items: readonly WorkSummaryInput[], fetchedAt: number): void {
		this.cacheStore.transaction((cache) => {
			for (const work of items)
				saveWorkSummary(
					cache,
					this.store,
					work,
					fetchedAt,
					false,
					null,
					(row) => this.recordWork(row),
				);
		});
	}

	private transientCache(max: number, maxSize: number, ttl: number) {
		return new LRUCache<string, CacheEntry>({
			max,
			maxSize,
			maxEntrySize: 1024 ** 2,
			ttl,
			sizeCalculation: (entry) => Buffer.byteLength(JSON.stringify(entry)),
		});
	}
	private transientById(id: string): CacheEntry | undefined {
		for (const cache of [this.search, this.airing])
			for (const entry of cache.values()) if (entry.id === id) return entry;
	}
	titles(
		references: readonly ExternalWorkReference[],
	): ReadonlyMap<string, readonly MetadataTitle[]> {
		if (!references.length) return new Map();
		const works = this.ensureWorksCache();
		const result = new Map<string, readonly MetadataTitle[]>();
		const sourceRows: MetadataWorkRow[] = [];
		for (const reference of references) {
			const row = works.get(workKey(reference));
			if (row) sourceRows.push(row);
		}
		if (!sourceRows.length) return result;
		const refByProviderKey = new Map<string, string>();
		for (let offset = 0; offset < sourceRows.length; offset += 200) {
			const batch = sourceRows.slice(offset, offset + 200);
			const providers = [...new Set(batch.map((row) => row.provider))];
			const providerIds = [...new Set(batch.map((row) => row.providerId))];
			for (const ref of this.store
				.select()
				.from(metadataReferences)
				.where(
					and(
						inArray(metadataReferences.provider, providers),
						inArray(metadataReferences.providerId, providerIds),
					),
				)
				.all())
				refByProviderKey.set(`${ref.provider}\0${ref.providerId}`, ref.workId);
		}
		const projectSnapshotIds: string[] = [];
		const matched: {
			source: MetadataWorkRow;
			project: MetadataWorkRow | undefined;
		}[] = [];
		for (const source of sourceRows) {
			const workId = refByProviderKey.get(
				`${source.provider}\0${source.providerId}`,
			);
			const project = workId
				? works.get(
						workKey({ provider: "metadata", mediaType: "anime", id: workId }),
					)
				: undefined;
			if (project?.detailSnapshotId)
				projectSnapshotIds.push(project.detailSnapshotId);
			matched.push({ source, project });
		}
		const proofs = new Map<string, CollaborationEvidence[]>();
		for (let offset = 0; offset < projectSnapshotIds.length; offset += 200) {
			const batch = projectSnapshotIds.slice(offset, offset + 200);
			for (const row of this.cacheStore
				.select({
					id: metadataSnapshots.id,
					evidences: sql<
						string | null
					>`json_extract(${metadataSnapshots.data}, '$.evidences')`,
					// LEGACY_COMPAT(metadata-name-evidence): Read pre-refactor single-peer nameEvidence snapshots.
					legacyProof: sql<
						string | null
					>`json_extract(${metadataSnapshots.data}, '$.nameEvidence')`,
				})
				.from(metadataSnapshots)
				.where(inArray(metadataSnapshots.id, batch))
				.all()) {
				const parsed = readDocumentEvidences({
					...(row.evidences
						? {
								evidences: JSON.parse(row.evidences) as CollaborationEvidence[],
							}
						: {}),
					// LEGACY_COMPAT(metadata-name-evidence): Fallback to legacy nameEvidence field when evidences is absent.
					...(row.legacyProof
						? {
								nameEvidence: JSON.parse(row.legacyProof) as LegacyNameEvidence,
							}
						: {}),
				});
				if (parsed.length) proofs.set(row.id, parsed);
			}
		}
		for (const { source, project } of matched) {
			const evidences = project?.detailSnapshotId
				? (proofs.get(project.detailSnapshotId) ?? [])
				: [];
			const titleEvidences = evidences.filter(
				(evidence) => evidence.capability === "titles",
			);
			const valid = titleEvidences.every(
				(evidence) =>
					evidence.verificationVersion ===
						metadataDefaults.nameVerificationVersion &&
					evidence.originSnapshotId === source.detailSnapshotId &&
					evidence.peers.length > 0 &&
					evidence.peers.every(
						(peer) =>
							works.get(workKey(peer.peer))?.detailSnapshotId ===
							peer.snapshotId,
					),
			);
			result.set(
				source.key,
				valid && project?.titles.length ? project.titles : source.titles,
			);
		}
		return result;
	}
	identify(reference: ExternalWorkReference): string {
		return this.store.transaction(() => {
			const existing = this.store
				.select()
				.from(metadataReferences)
				.where(
					and(
						eq(metadataReferences.provider, reference.provider),
						eq(metadataReferences.providerId, reference.id),
					),
				)
				.get();
			if (existing) return existing.workId;
			const id = randomUUID();
			this.store
				.insert(metadataReferences)
				.values({
					id,
					workId: id,
					provider: reference.provider,
					providerId: reference.id,
				})
				.run();
			return id;
		});
	}
	identity(id: string): string | null {
		return (
			this.store
				.select()
				.from(metadataReferences)
				.where(eq(metadataReferences.id, id))
				.get()?.workId ?? null
		);
	}
	references(id: string): ExternalWorkReference[] {
		const workId = this.identity(id);
		if (!workId) return [];
		return this.store
			.select()
			.from(metadataReferences)
			.where(eq(metadataReferences.workId, workId))
			.orderBy(
				asc(metadataReferences.provider),
				asc(metadataReferences.providerId),
			)
			.all()
			.map((row) => ({
				provider: row.provider,
				id: row.providerId,
				mediaType: "anime",
			}));
	}
	private decode(row: typeof metadataSnapshots.$inferSelect): CacheEntry {
		return {
			id: row.id,
			key: row.key,
			kind: row.kind,
			data: row.data,
			fetchedAt: row.fetchedAt,
			expiresAt: row.expiresAt,
			accessedAt: row.accessedAt,
			failure:
				row.failurePresent &&
				row.failureCode !== null &&
				row.failureMessage !== null
					? {
							code: row.failureCode,
							message: row.failureMessage,
							retryAt: row.failureRetryAt,
						}
					: null,
		};
	}
	current(key: string): CacheEntry | null {
		const work = this.workSummary(key);
		if (!work?.detailSnapshotId) return null;
		return this.get(work.detailSnapshotId);
	}
	find(key: string): CacheEntry | null {
		const entry = this.search.get(key) ?? this.airing.get(key);
		if (entry) return entry;
		const row = this.cacheStore
			.select()
			.from(metadataSnapshots)
			.where(eq(metadataSnapshots.key, key))
			.orderBy(
				desc(metadataSnapshots.fetchedAt),
				desc(sql`${metadataSnapshots}.rowid`),
			)
			.get();
		return row ? this.decode(row) : null;
	}
	get(id: string): CacheEntry | null {
		const entry = this.transientById(id);
		if (entry) return entry;
		const row = this.cacheStore
			.select()
			.from(metadataSnapshots)
			.where(eq(metadataSnapshots.id, id))
			.get();
		return row ? this.decode(row) : null;
	}
	save(entry: CacheEntry): void {
		if (entry.kind === "search") {
			if (!entry.key.startsWith("project:"))
				this.saveSummaries(
					(entry.data as Page<WorkSummary>).items,
					entry.fetchedAt,
				);
			this.search.set(entry.key, entry);
			return;
		}
		if (entry.kind === "airing") {
			this.airing.set(entry.key, entry);
			return;
		}
		this.saveCached(entry);
	}
	private saveCached(entry: CacheEntry): void {
		const { failure, ...value } = entry;
		const row = {
			...value,
			failurePresent: Boolean(failure),
			failureCode: failure?.code ?? null,
			failureMessage: failure?.message ?? null,
			failureRetryAt: failure?.retryAt ?? null,
		};
		this.cacheStore.transaction((cache) => {
			cache
				.insert(metadataSnapshots)
				.values(row)
				.onConflictDoUpdate({ target: metadataSnapshots.id, set: row })
				.run();
			if (entry.key.startsWith("project:")) {
				if (entry.kind === "detail") {
					const document = entry.data as {
						project: { data: import("../domain/model.js").WorkDetails };
						sourceIds: string[];
						evidences?: CollaborationEvidence[];
						// LEGACY_COMPAT(metadata-name-evidence): Exclude legacy peer snapshot ID from fetchedAt calculation.
						nameEvidence?: LegacyNameEvidence;
						artwork: { cover?: WorkSummary };
					};
					const peerSnapshotIds = new Set(
						readDocumentEvidences(document).flatMap((evidence) =>
							evidence.peers.map((peer) => peer.snapshotId),
						),
					);
					const work = document.project.data;
					saveWorkSummary(
						cache,
						this.store,
						{
							...work,
							coverUrl: document.artwork.cover?.coverUrl ?? null,
							reference: {
								provider: "metadata",
								mediaType: "anime",
								id: work.reference.id,
							},
						},
						Math.max(
							entry.fetchedAt,
							...(document.sourceIds ?? [])
								.filter((id) => !peerSnapshotIds.has(id))
								.map(
									(sourceId) =>
										this.get(sourceId)?.fetchedAt ?? entry.fetchedAt,
								),
						),
						true,
						entry.id,
						(saved) => this.recordWork(saved),
					);
				}
				return;
			}
			if (entry.kind === "detail")
				saveWorkSummary(
					cache,
					this.store,
					entry.data as WorkSummary,
					entry.fetchedAt,
					true,
					entry.id,
					(saved) => this.recordWork(saved),
				);
			if (entry.kind === "relations")
				for (const relation of (entry.data as Page<WorkRelation>).items)
					if ("work" in relation)
						saveWorkSummary(
							cache,
							this.store,
							relation.work,
							entry.fetchedAt,
							false,
							null,
							(saved) => this.recordWork(saved),
						);
		});
	}
	fail(id: string, failure: MetadataFailure): void {
		const entry = this.transientById(id);
		if (entry) {
			entry.failure = failure;
			return;
		}
		this.cacheStore
			.update(metadataSnapshots)
			.set({
				failurePresent: true,
				failureCode: failure.code,
				failureMessage: failure.message,
				failureRetryAt: failure.retryAt,
			})
			.where(eq(metadataSnapshots.id, id))
			.run();
	}
	touch(id: string, now: number): void {
		const entry = this.transientById(id);
		if (entry) {
			const cache = entry.kind === "search" ? this.search : this.airing;
			cache.get(entry.key);
			return;
		}
		this.accessed.set(id, Math.max(now, this.accessed.get(id) ?? 0));
		if (this.accessed.size >= 2_000) this.flushAccess();
		this.scheduleAccessFlush();
	}
	private scheduleAccessFlush(): void {
		if (!this.accessed.size || this.flushTimer) return;
		this.flushTimer = setTimeout(() => {
			try {
				this.flushAccess();
			} catch (err) {
				this.logger?.warn(
					{ event: "metadata.access_flush_failed", err },
					"Could not persist metadata access times.",
				);
				this.scheduleAccessFlush();
			}
		}, 300_000).unref();
	}
	flushAccess(): void {
		clearTimeout(this.flushTimer);
		this.flushTimer = undefined;
		if (!this.accessed.size) return;
		this.cacheStore.transaction((cache) => {
			for (const [id, accessedAt] of this.accessed)
				cache
					.update(metadataSnapshots)
					.set({
						accessedAt: sql`max(${metadataSnapshots.accessedAt}, ${accessedAt})`,
					})
					.where(eq(metadataSnapshots.id, id))
					.run();
		});
		this.accessed.clear();
	}
	retain(id: string, owner: string): void {
		const entry = this.transientById(id);
		if (entry) this.saveCached(entry);
		let owners = this.pins.get(id);
		if (!owners) {
			owners = new Set();
			this.pins.set(id, owners);
		}
		owners.add(owner);
	}
	release(id: string, owner: string): void {
		const owners = this.pins.get(id);
		if (!owners) return;
		owners.delete(owner);
		if (owners.size === 0) this.pins.delete(id);
	}
	prune(searchLimit: number, snapshotLimit: number): void {
		while (this.search.size > searchLimit) this.search.pop();
		this.flushAccess();
		const pinnedIds = [...this.pins.keys()];
		this.cacheStore.transaction((cache) => {
			for (const [search, limit] of [
				[true, searchLimit],
				[false, snapshotLimit],
			] as const) {
				const rows = cache
					.select({ id: metadataSnapshots.id })
					.from(metadataSnapshots)
					.where(
						and(
							search
								? eq(metadataSnapshots.kind, "search")
								: ne(metadataSnapshots.kind, "search"),
							pinnedIds.length
								? notInArray(metadataSnapshots.id, pinnedIds)
								: undefined,
							sql`${metadataSnapshots.id} not in (select ${metadataWorks.detailSnapshotId} from ${metadataWorks} where ${metadataWorks.detailSnapshotId} is not null)`,
						),
					)
					.orderBy(
						desc(metadataSnapshots.accessedAt),
						desc(metadataSnapshots.fetchedAt),
					)
					.all();
				for (const row of rows.slice(limit))
					cache
						.delete(metadataSnapshots)
						.where(eq(metadataSnapshots.id, row.id))
						.run();
			}
		});
	}
	artwork(id: string): ArtworkRecord | null {
		return (
			this.cacheStore
				.select()
				.from(metadataArtwork)
				.where(eq(metadataArtwork.id, id))
				.get() ?? null
		);
	}
	artworkByKey(key: string, url?: string): ArtworkRecord | null {
		return (
			this.cacheStore
				.select()
				.from(metadataArtwork)
				.where(
					and(
						eq(metadataArtwork.key, key),
						url === undefined ? undefined : eq(metadataArtwork.url, url),
					),
				)
				.orderBy(desc(metadataArtwork.accessedAt))
				.limit(1)
				.get() ?? null
		);
	}
	artworks(): ArtworkRecord[] {
		return this.cacheStore
			.select()
			.from(metadataArtwork)
			.orderBy(asc(metadataArtwork.accessedAt))
			.all();
	}
	saveArtwork(record: ArtworkRecord): void {
		this.cacheStore
			.insert(metadataArtwork)
			.values(record)
			.onConflictDoUpdate({ target: metadataArtwork.id, set: record })
			.run();
	}
	removeArtwork(id: string): void {
		this.cacheStore
			.delete(metadataArtwork)
			.where(eq(metadataArtwork.id, id))
			.run();
	}
}

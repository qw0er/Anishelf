import { sep } from "node:path";
import type { IdentificationResult } from "@anishelf/anime-identification";
import { workKey } from "@anishelf/contracts/references";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { LRUCache } from "lru-cache";
import type { Store } from "../../../platform/database/store.js";
import { DomainError } from "../../../shared/errors.js";
import { fingerprint } from "../../../shared/fingerprint.js";
import { mediaSources } from "../../resources/persistence.js";
import type { SourceIdentity, SourceRegistry } from "../../resources/public.js";
import type {
	Association,
	CatalogQuery,
	ConfirmationResult,
	LocalEpisode,
	LocalWork,
	MetadataLink,
	Page,
	ReviewRecord,
} from "../domain/model.js";
import type { ReviewGroupCandidate } from "../domain/review-groups.js";
import type { CatalogDescriptions, CatalogStore } from "../ports.js";
import {
	catalogReviewResults,
	type StoredReviewResult,
} from "./cache-schema.js";
import {
	fallbackReviewResult,
	readCatalogAssociations,
	readCatalogWorks,
	writeCatalogAssociations,
	writeCatalogWorks,
} from "./records.js";
import {
	catalogAssociations,
	catalogEpisodes,
	catalogMetadataLinks,
	catalogReviews,
	catalogWorks,
} from "./schema.js";

type Connection = Pick<
	Store,
	"select" | "insert" | "update" | "delete" | "transaction"
>;

type OperationReceipt = { fingerprint: string; result: ConfirmationResult };

const operationCachePolicy = { max: 500, ttl: 10 * 60_000 };

function extractReviewGroupTitles(
	evidence: StoredReviewResult["evidence"],
): ReviewGroupCandidate["titles"] {
	if (evidence.titleSources)
		return evidence.titleSources.filter(
			(source) => source.mode === "basename" || source.mode === "ancestor",
		);
	const titles: ReviewGroupCandidate["titles"] = [];
	const sortedInputs = [...evidence.inputs].reverse();
	for (const input of sortedInputs) {
		if (input.mode !== "basename" && input.mode !== "ancestor") continue;
		for (const element of input.elements) {
			if (element.kind === "title")
				titles.push({
					title: element.value,
					mode: input.mode,
					distance: 0,
				});
		}
	}
	return titles;
}

export class CatalogRepository implements CatalogStore {
	private readonly operations: LRUCache<string, OperationReceipt>;
	constructor(
		private readonly store: Connection,
		private readonly sources: SourceRegistry,
		private readonly cacheStore: Store,
		private readonly descriptions: CatalogDescriptions,
		operations?: LRUCache<string, OperationReceipt>,
	) {
		this.operations =
			operations ??
			new LRUCache<string, OperationReceipt>(operationCachePolicy);
	}
	registerSource(...args: Parameters<SourceRegistry["registerSource"]>) {
		return this.sources.registerSource(...args);
	}
	transaction<T>(operation: (store: CatalogStore) => T): T {
		return this.store.transaction(
			(tx) =>
				operation(
					new CatalogRepository(
						tx,
						this.sources,
						this.cacheStore,
						this.descriptions,
						this.operations,
					),
				),
			{ behavior: "immediate" },
		);
	}
	private loadReviewResult(id: string): StoredReviewResult | undefined {
		return this.cacheStore
			.select({ result: catalogReviewResults.result })
			.from(catalogReviewResults)
			.where(eq(catalogReviewResults.id, id))
			.get()?.result;
	}
	private loadReviewResults(
		ids: readonly string[],
	): Map<string, StoredReviewResult> {
		const map = new Map<string, StoredReviewResult>();
		for (let offset = 0; offset < ids.length; offset += 200) {
			const batch = ids.slice(offset, offset + 200);
			for (const row of this.cacheStore
				.select()
				.from(catalogReviewResults)
				.where(inArray(catalogReviewResults.id, batch))
				.all())
				map.set(row.id, row.result);
		}
		return map;
	}
	private saveReviewResult(id: string, result: StoredReviewResult): void {
		this.cacheStore
			.insert(catalogReviewResults)
			.values({ id, result })
			.onConflictDoUpdate({
				target: catalogReviewResults.id,
				set: { result },
			})
			.run();
	}
	private readReview(
		row: {
			review: typeof catalogReviews.$inferSelect;
			source: typeof mediaSources.$inferSelect;
		},
		cached?: StoredReviewResult,
	): ReviewRecord {
		const result =
			cached ??
			this.loadReviewResult(row.review.id) ??
			fallbackReviewResult(row.source.relativePath);
		return {
			id: row.review.id,
			sourceId: row.source.id,
			rootId: row.source.rootId,
			fileId: row.source.fileId,
			relativePath: row.source.relativePath,
			sourceVersion: row.source.sourceVersion,
			scopeId: row.source.rootId,
			available: row.review.available,
			revision: row.review.revision,
			decision: row.review.decision,
			decisionOrigin: row.review.decisionOrigin,
			acquisition: row.review.acquisition,
			reason: row.review.reason,
			evidence: result.evidence,
			proposals: result.proposals,
			metadataStatus: result.metadataStatus,
			unresolved: result.unresolved,
		};
	}
	private reviewQuery() {
		return this.store
			.select({
				review: catalogReviews,
				source: mediaSources,
			})
			.from(catalogReviews)
			.innerJoin(mediaSources, eq(mediaSources.id, catalogReviews.id));
	}
	review(id: string): ReviewRecord | null {
		const row = this.reviewQuery().where(eq(catalogReviews.id, id)).get();
		return row ? this.readReview(row) : null;
	}
	reusableIdentification(
		sources: readonly SourceIdentity[],
		identificationFingerprint: string,
	): IdentificationResult[] | undefined {
		// Sibling evidence makes a partial directory hit unsafe to reuse.
		const rows: { source: SourceIdentity; result: StoredReviewResult }[] = [];
		for (const source of sources) {
			const row = this.reviewQuery()
				.where(
					and(
						eq(mediaSources.rootId, source.scopeId),
						eq(mediaSources.fileId, source.fileId),
						eq(mediaSources.sourceVersion, source.sourceVersion),
						eq(
							catalogReviews.identificationFingerprint,
							identificationFingerprint,
						),
					),
				)
				.get();
			if (!row) return;
			const cached = this.loadReviewResult(row.review.id);
			if (!cached || cached.metadataStatus === "failed") return;
			rows.push({ source, result: cached });
		}
		return rows.map(({ source, result }) => ({
			...result,
			source,
		}));
	}
	priorAcquisition(fileId: string, scopeId: string) {
		const row = this.reviewQuery()
			.where(
				and(
					eq(mediaSources.fileId, fileId),
					eq(mediaSources.rootId, scopeId),
					eq(catalogReviews.decisionOrigin, "acquisition"),
				),
			)
			.limit(1)
			.get();
		return row ? this.readReview(row) : null;
	}
	reviews(
		scopeIds: readonly string[],
		decision: ReviewRecord["decision"] | undefined,
		page: number,
		perPage: number,
		reference?: MetadataLink["reference"],
		{
			availableOnly,
			excludedIds,
			includeTotal,
		}: Parameters<CatalogStore["reviews"]>[5] = {},
	): Page<ReviewRecord> {
		const condition = and(
			inArray(mediaSources.rootId, [...scopeIds]),
			decision ? eq(catalogReviews.decision, decision) : undefined,
			decision === "pending" || availableOnly
				? eq(catalogReviews.available, true)
				: undefined,
			excludedIds?.length
				? sql`${catalogReviews.id} not in (select value from json_each(${JSON.stringify(excludedIds)}))`
				: undefined,
		);
		if (reference) {
			const allRows = this.reviewQuery()
				.where(condition)
				.orderBy(asc(catalogReviews.id))
				.all();
			const cachedMap = this.loadReviewResults(
				allRows.map((row) => row.review.id),
			);
			const matched = allRows.filter((row) => {
				const cached = cachedMap.get(row.review.id);
				return Boolean(
					cached?.proposals.some(
						(proposal) => proposal.candidate.work.reference.id === reference.id,
					),
				);
			});
			const offset = (page - 1) * perPage;
			const slice = matched.slice(offset, offset + perPage + 1);
			return {
				items: slice
					.slice(0, perPage)
					.map((row) => this.readReview(row, cachedMap.get(row.review.id))),
				page,
				perPage,
				...(includeTotal ? { total: matched.length } : {}),
				hasNextPage: slice.length > perPage,
			};
		}
		const rows = this.reviewQuery()
			.where(condition)
			.orderBy(asc(catalogReviews.id))
			.limit(perPage + 1)
			.offset((page - 1) * perPage)
			.all();
		const total = includeTotal
			? (this.store
					.select({ total: sql<number>`count(*)` })
					.from(catalogReviews)
					.innerJoin(mediaSources, eq(mediaSources.id, catalogReviews.id))
					.where(condition)
					.get()?.total ?? 0)
			: undefined;
		const pageRows = rows.slice(0, perPage);
		const cachedMap = this.loadReviewResults(
			pageRows.map((row) => row.review.id),
		);
		return {
			items: pageRows.map((row) =>
				this.readReview(row, cachedMap.get(row.review.id)),
			),
			page,
			perPage,
			...(total !== undefined ? { total } : {}),
			hasNextPage: rows.length > perPage,
		};
	}
	countPendingReviews(scopeIds: readonly string[]): number {
		if (scopeIds.length === 0) return 0;
		const row = this.store
			.select({ total: sql<number>`count(*)` })
			.from(catalogReviews)
			.innerJoin(mediaSources, eq(mediaSources.id, catalogReviews.id))
			.where(
				and(
					inArray(mediaSources.rootId, [...scopeIds]),
					eq(catalogReviews.decision, "pending"),
					eq(catalogReviews.available, true),
				),
			)
			.get();
		return row?.total ?? 0;
	}
	reviewGroupCandidates(
		...[scopeIds, confirmedDirectory]: Parameters<
			CatalogStore["reviewGroupCandidates"]
		>
	): ReviewGroupCandidate[] {
		const associated = sql`exists (select 1 from ${catalogAssociations} where ${catalogAssociations.sourceId} = ${catalogReviews.id})`;
		const path =
			sep === "\\"
				? sql`replace(${mediaSources.relativePath}, char(92), '/')`
				: mediaSources.relativePath;
		const prefix = confirmedDirectory?.directory
			? `${confirmedDirectory.directory}/`
			: "";
		const directory = confirmedDirectory
			? and(
					eq(mediaSources.rootId, confirmedDirectory.scopeId),
					sql`substr(${path}, 1, length(${prefix})) = ${prefix} and instr(substr(${path}, length(${prefix}) + 1), '/') = 0`,
				)
			: undefined;
		const rows = this.store
			.select({
				id: catalogReviews.id,
				revision: catalogReviews.revision,
				scopeId: mediaSources.rootId,
				relativePath: mediaSources.relativePath,
				fileId: mediaSources.fileId,
				sourceVersion: mediaSources.sourceVersion,
				available: catalogReviews.available,
			})
			.from(catalogReviews)
			.innerJoin(mediaSources, eq(mediaSources.id, catalogReviews.id))
			.where(
				and(
					inArray(mediaSources.rootId, [...scopeIds]),
					eq(catalogReviews.available, true),
					eq(
						catalogReviews.decision,
						confirmedDirectory ? "confirmed" : "pending",
					),
					confirmedDirectory ? associated : sql`not ${associated}`,
					directory,
				),
			)
			.orderBy(catalogReviews.id)
			.all();
		const cachedMap = this.loadReviewResults(rows.map((row) => row.id));
		const candidates: ReviewGroupCandidate[] = [];
		for (const row of rows) {
			const cached = cachedMap.get(row.id);
			if (
				cached?.evidence.contentKind !== "regular" ||
				cached.evidence.numbering !== "single"
			)
				continue;
			candidates.push({
				...row,
				numbers:
					cached.evidence.selectedEpisodes ?? cached.evidence.rawEpisodes,
				seasons: cached.evidence.seasons,
				parts: cached.evidence.parts,
				years: cached.evidence.years,
				titles: extractReviewGroupTitles(cached.evidence),
			});
		}
		return candidates;
	}
	publish(
		scopeIds: readonly string[],
		items: Parameters<CatalogStore["publish"]>[1],
		fileIds?: readonly string[],
	): void {
		const cachedWrites: { id: string; result: StoredReviewResult }[] = [];
		this.transaction(() => {
			// Keep SQLite bind counts bounded even for very large directory removals.
			const scopes: Array<readonly string[] | undefined> = [];
			if (fileIds === undefined) scopes.push(undefined);
			else
				for (let offset = 0; offset < fileIds.length; offset += 500)
					scopes.push(fileIds.slice(offset, offset + 500));
			for (const scope of scopes) {
				const rootSources = this.store
					.select({ id: mediaSources.id })
					.from(mediaSources)
					.where(
						scope === undefined
							? inArray(mediaSources.rootId, [...scopeIds])
							: and(
									inArray(mediaSources.rootId, [...scopeIds]),
									inArray(mediaSources.fileId, [...scope]),
								),
					);
				this.store
					.update(catalogReviews)
					.set({ available: false })
					.where(inArray(catalogReviews.id, rootSources))
					.run();
			}
			for (const {
				source,
				result,
				identificationFingerprint = null,
			} of items) {
				const previous = this.store
					.select()
					.from(catalogReviews)
					.where(eq(catalogReviews.id, source.id))
					.get();
				if (
					previous?.decisionOrigin === "acquisition" &&
					previous.decision === "confirmed"
				) {
					this.store
						.update(catalogReviews)
						.set({ available: true, identificationFingerprint })
						.where(eq(catalogReviews.id, source.id))
						.run();
					continue;
				}
				const { source: _source, ...storedResult } = result;
				const previousCached = previous
					? this.loadReviewResult(previous.id)
					: undefined;
				if (
					previous &&
					previousCached &&
					fingerprint(previousCached) === fingerprint(storedResult)
				) {
					this.store
						.update(catalogReviews)
						.set({ available: true, identificationFingerprint })
						.where(eq(catalogReviews.id, source.id))
						.run();
					continue;
				}
				const decision = previous?.decision ?? "pending";
				const row = {
					id: source.id,
					available: true,
					revision: (previous?.revision ?? 0) + 1,
					decision,
					decisionOrigin: previous?.decisionOrigin ?? "legacy",
					acquisition: previous?.acquisition ?? null,
					reason: previous?.reason ?? null,
					identificationFingerprint,
				};
				this.store
					.insert(catalogReviews)
					.values(row)
					.onConflictDoUpdate({ target: catalogReviews.id, set: row })
					.run();
				cachedWrites.push({
					id: source.id,
					result: storedResult,
				});
			}
		});
		if (cachedWrites.length > 0) {
			this.cacheStore.transaction(() => {
				for (const entry of cachedWrites)
					this.saveReviewResult(entry.id, entry.result);
			});
		}
	}
	private projectWorks(
		rows: {
			work: typeof catalogWorks.$inferSelect;
			link: typeof catalogMetadataLinks.$inferSelect;
		}[],
	) {
		if (!rows.length) return [];
		const keyed = rows.map(({ work, link }) => ({
			work,
			id: link.metadataWorkId,
			key: workKey({
				provider: "metadata",
				mediaType: "anime",
				id: link.metadataWorkId,
			}),
		}));
		const summaries = this.descriptions.readMany(keyed.map(({ key }) => key));
		return keyed.map(({ work, id, key }) => ({
			...readCatalogWorks(work, summaries.get(key), id),
			reference: { id },
		}));
	}
	private workQuery() {
		return this.store
			.select({ work: catalogWorks, link: catalogMetadataLinks })
			.from(catalogWorks)
			.innerJoin(
				catalogMetadataLinks,
				eq(catalogMetadataLinks.workId, catalogWorks.id),
			);
	}
	work(id: string): LocalWork | null {
		const row = this.workQuery().where(eq(catalogWorks.id, id)).get();
		return row ? (this.projectWorks([row])[0] ?? null) : null;
	}
	works(ids: readonly string[]): ReadonlyMap<string, LocalWork> {
		if (!ids.length) return new Map();
		const rows = this.workQuery()
			.where(inArray(catalogWorks.id, [...ids]))
			.all();
		return new Map(this.projectWorks(rows).map((work) => [work.id, work]));
	}
	link(workId: string): MetadataLink | null {
		const row = this.store
			.select()
			.from(catalogMetadataLinks)
			.where(eq(catalogMetadataLinks.workId, workId))
			.get();
		return row
			? {
					workId,
					snapshotId: row.snapshotId,
					reference: {
						id: row.metadataWorkId,
					},
				}
			: null;
	}
	findWork(reference: MetadataLink["reference"]): LocalWork | null {
		const row = this.workQuery()
			.where(eq(catalogMetadataLinks.metadataWorkId, reference.id))
			.get();
		return row ? (this.projectWorks([row])[0] ?? null) : null;
	}

	index(scopeIds: readonly string[], query: CatalogQuery) {
		const rootWorks = this.store
			.select({ id: catalogEpisodes.workId })
			.from(catalogEpisodes)
			.innerJoin(
				catalogAssociations,
				eq(catalogAssociations.episodeId, catalogEpisodes.id),
			)
			.innerJoin(
				mediaSources,
				eq(mediaSources.id, catalogAssociations.sourceId),
			)
			.where(inArray(mediaSources.rootId, [...scopeIds]));
		const availableWorks = this.store
			.select({ id: catalogEpisodes.workId })
			.from(catalogEpisodes)
			.innerJoin(
				catalogAssociations,
				eq(catalogAssociations.episodeId, catalogEpisodes.id),
			)
			.innerJoin(
				mediaSources,
				eq(mediaSources.id, catalogAssociations.sourceId),
			)
			.innerJoin(catalogReviews, eq(catalogReviews.id, mediaSources.id))
			.where(
				and(
					inArray(mediaSources.rootId, [...scopeIds]),
					eq(catalogReviews.available, true),
				),
			);
		const rows = this.workQuery()
			.where(
				query.availability === "unavailable"
					? and(
							inArray(catalogWorks.id, rootWorks),
							sql`${catalogWorks.id} not in (${availableWorks})`,
						)
					: inArray(catalogWorks.id, availableWorks),
			)
			.all();
		const needle = query.query?.toLowerCase();
		const works = this.projectWorks(rows).filter((work) => {
			if (
				needle &&
				!work.providerTitle.toLowerCase().includes(needle) &&
				!work.searchTitles.some((title) => title.toLowerCase().includes(needle))
			)
				return false;
			if (query.format && work.format !== query.format) return false;
			if (query.year !== undefined && work.year !== query.year) return false;
			return true;
		});
		works.sort((a, b) => {
			if (query.sort === "recent") {
				if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt;
				return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
			}
			const aTitle = a.providerTitle.toLowerCase();
			const bTitle = b.providerTitle.toLowerCase();
			if (aTitle !== bTitle) return aTitle < bTitle ? -1 : 1;
			return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
		});
		return works;
	}
	saveWork(work: LocalWork, link: MetadataLink): void {
		this.store.transaction((store) => {
			writeCatalogWorks(store, work);
			store
				.insert(catalogMetadataLinks)
				.values({
					workId: work.id,
					snapshotId: link.snapshotId,
					metadataWorkId: link.reference.id,
				})
				.onConflictDoUpdate({
					target: catalogMetadataLinks.workId,
					set: { snapshotId: link.snapshotId },
				})
				.run();
		});
	}
	episodes(workId: string): LocalEpisode[] {
		return this.store
			.select()
			.from(catalogEpisodes)
			.where(eq(catalogEpisodes.workId, workId))
			.all();
	}
	saveEpisode(episode: LocalEpisode): void {
		this.store
			.insert(catalogEpisodes)
			.values(episode)
			.onConflictDoUpdate({ target: catalogEpisodes.id, set: episode })
			.run();
	}
	associations(sourceId: string) {
		return this.store
			.select({ association: catalogAssociations, episode: catalogEpisodes })
			.from(catalogAssociations)
			.innerJoin(
				catalogEpisodes,
				eq(catalogEpisodes.id, catalogAssociations.episodeId),
			)
			.where(eq(catalogAssociations.sourceId, sourceId))
			.all()
			.map((row) => ({
				...readCatalogAssociations(row.association),
				episode: row.episode,
			}));
	}
	versions(episodeId: string, scopeIds: readonly string[]) {
		const rows = this.store
			.select({ association: catalogAssociations })
			.from(catalogAssociations)
			.innerJoin(
				mediaSources,
				eq(mediaSources.id, catalogAssociations.sourceId),
			)
			.where(
				and(
					eq(catalogAssociations.episodeId, episodeId),
					inArray(mediaSources.rootId, [...scopeIds]),
				),
			)
			.orderBy(asc(catalogAssociations.sourceId))
			.all();
		return rows.map((row) => {
			const review = this.review(row.association.sourceId);
			if (!review)
				throw new Error("Associated catalog source has no review record.");
			return {
				review,
				association: readCatalogAssociations(row.association),
			};
		});
	}
	replaceAssociations(sourceId: string, associations: Association[]): void {
		this.store.transaction((store) => {
			store
				.delete(catalogAssociations)
				.where(eq(catalogAssociations.sourceId, sourceId))
				.run();
			for (const association of associations)
				writeCatalogAssociations(store, {
					...association,
					id: `${association.sourceId.length}:${association.sourceId}${association.episodeId}`,
				});
		});
	}
	purgeDeletedSources(
		scopeId: string,
		fileIds: readonly string[],
	): {
		associationsRemoved: number;
		reviewsRemoved: number;
		worksRemoved: number;
		releasedSnapshots: { workId: string; snapshotId: string }[];
	} {
		const uniqueFileIds = [...new Set(fileIds)];
		if (uniqueFileIds.length === 0)
			return {
				associationsRemoved: 0,
				reviewsRemoved: 0,
				worksRemoved: 0,
				releasedSnapshots: [],
			};
		const sourceIds: string[] = [];
		for (let offset = 0; offset < uniqueFileIds.length; offset += 500) {
			const batch = uniqueFileIds.slice(offset, offset + 500);
			for (const row of this.store
				.select({ id: mediaSources.id })
				.from(mediaSources)
				.where(
					and(
						eq(mediaSources.rootId, scopeId),
						inArray(mediaSources.fileId, batch),
					),
				)
				.all())
				sourceIds.push(row.id);
		}
		if (sourceIds.length === 0)
			return {
				associationsRemoved: 0,
				reviewsRemoved: 0,
				worksRemoved: 0,
				releasedSnapshots: [],
			};
		let associationsRemoved = 0;
		let reviewsRemoved = 0;
		let worksRemoved = 0;
		const releasedSnapshots: { workId: string; snapshotId: string }[] = [];
		this.store.transaction((store) => {
			const affectedWorkIds = new Set<string>();
			for (let offset = 0; offset < sourceIds.length; offset += 500) {
				const batch = sourceIds.slice(offset, offset + 500);
				for (const row of store
					.select({ workId: catalogEpisodes.workId })
					.from(catalogAssociations)
					.innerJoin(
						catalogEpisodes,
						eq(catalogEpisodes.id, catalogAssociations.episodeId),
					)
					.where(inArray(catalogAssociations.sourceId, batch))
					.all())
					affectedWorkIds.add(row.workId);
				associationsRemoved += store
					.delete(catalogAssociations)
					.where(inArray(catalogAssociations.sourceId, batch))
					.run().changes;
				reviewsRemoved += store
					.delete(catalogReviews)
					.where(inArray(catalogReviews.id, batch))
					.run().changes;
			}
			for (const workId of affectedWorkIds) {
				const remaining = store
					.select({ id: catalogAssociations.id })
					.from(catalogAssociations)
					.innerJoin(
						catalogEpisodes,
						eq(catalogEpisodes.id, catalogAssociations.episodeId),
					)
					.where(eq(catalogEpisodes.workId, workId))
					.get();
				if (remaining) continue;
				const link = store
					.select({ snapshotId: catalogMetadataLinks.snapshotId })
					.from(catalogMetadataLinks)
					.where(eq(catalogMetadataLinks.workId, workId))
					.get();
				if (link)
					releasedSnapshots.push({ workId, snapshotId: link.snapshotId });
				store
					.delete(catalogEpisodes)
					.where(eq(catalogEpisodes.workId, workId))
					.run();
				store
					.delete(catalogMetadataLinks)
					.where(eq(catalogMetadataLinks.workId, workId))
					.run();
				worksRemoved += store
					.delete(catalogWorks)
					.where(eq(catalogWorks.id, workId))
					.run().changes;
			}
		});
		for (let offset = 0; offset < sourceIds.length; offset += 500) {
			const batch = sourceIds.slice(offset, offset + 500);
			this.cacheStore
				.delete(catalogReviewResults)
				.where(inArray(catalogReviewResults.id, batch))
				.run();
		}
		return {
			associationsRemoved,
			reviewsRemoved,
			worksRemoved,
			releasedSnapshots,
		};
	}
	decide(
		id: string,
		revision: number,
		decision: ReviewRecord["decision"],
		reason: string | null,
		origin: NonNullable<ReviewRecord["decisionOrigin"]> = "manual",
		acquisition: ReviewRecord["acquisition"] = null,
	): void {
		const result = this.store
			.update(catalogReviews)
			.set({
				decision,
				decisionAt: Date.now(),
				reason,
				decisionOrigin: origin,
				acquisition,
				revision: revision + 1,
			})
			.where(
				and(eq(catalogReviews.id, id), eq(catalogReviews.revision, revision)),
			)
			.run();
		if (result.changes !== 1)
			throw new DomainError(
				"CATALOG_CONFLICT",
				"Review changed; reopen it before saving.",
			);
	}
	operation(key: string): OperationReceipt | null {
		return this.operations.get(key) ?? null;
	}
	saveOperation(
		key: string,
		operationFingerprint: string,
		result: ConfirmationResult,
	): void {
		if (this.operations.has(key))
			throw new Error(`Duplicate catalog operation key: ${key}`);
		this.operations.set(key, { fingerprint: operationFingerprint, result });
	}
}

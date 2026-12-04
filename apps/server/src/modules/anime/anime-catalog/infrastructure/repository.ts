import { sep } from "node:path";
import type { IdentificationResult } from "@anishelf/anime-identification";
import { and, asc, desc, eq, gt, inArray, or, sql } from "drizzle-orm";
import type { Store } from "../../../../platform/database/store.js";
import { DomainError } from "../../../../shared/errors.js";
import { fingerprint } from "../../../../shared/fingerprint.js";
import { mediaSources } from "../../../resources/persistence.js";
import type {
	SourceIdentity,
	SourceRegistry,
} from "../../../resources/public.js";
import { metadataWorks } from "../../external-works/metadata/persistence.js";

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
import type { CatalogStore } from "../ports.js";
import { reviewGroupEvidenceColumns } from "./group-evidence.js";
import {
	readCatalogAssociations,
	readCatalogOperations,
	readCatalogWorks,
	writeCatalogAssociations,
	writeCatalogOperations,
	writeCatalogWorks,
} from "./records.js";
import { readCatalogReviews, writeCatalogReviews } from "./review-records.js";
import {
	catalogAssociations,
	catalogEpisodes,
	catalogMetadataLinks,
	catalogOperations,
	catalogReviews,
	catalogReviewsResultProposals,
	catalogWorks,
} from "./schema.js";

type Connection = Pick<
	Store,
	"select" | "insert" | "update" | "delete" | "transaction"
>;

export class CatalogRepository implements CatalogStore {
	constructor(
		private readonly store: Connection,
		private readonly sources: SourceRegistry,
	) {}
	registerSource(...args: Parameters<SourceRegistry["registerSource"]>) {
		return this.sources.registerSource(...args);
	}
	transaction<T>(operation: (store: CatalogStore) => T): T {
		return this.store.transaction(
			(tx) => operation(new CatalogRepository(tx, this.sources)),
			{ behavior: "immediate" },
		);
	}
	private readReview(row: {
		review: typeof catalogReviews.$inferSelect;
		source: typeof mediaSources.$inferSelect;
	}): ReviewRecord {
		const result = readCatalogReviews(this.store, row.review).result;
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
		fingerprint: string,
	): IdentificationResult[] | undefined {
		// Sibling evidence makes a partial directory hit unsafe to reuse.
		const rows = [];
		for (const source of sources) {
			const row = this.reviewQuery()
				.where(
					and(
						eq(mediaSources.rootId, source.scopeId),
						eq(mediaSources.fileId, source.fileId),
						eq(mediaSources.sourceVersion, source.sourceVersion),
						eq(catalogReviews.identificationFingerprint, fingerprint),
					),
				)
				.get();
			if (!row || row.review.resultMetadataStatus === "failed") return;
			rows.push({ source, review: row.review });
		}
		return rows.map(({ source, review }) => ({
			...readCatalogReviews(this.store, review).result,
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
		excludedIds?: readonly string[],
	): Page<ReviewRecord> {
		const rows = this.reviewQuery()
			.where(
				and(
					inArray(mediaSources.rootId, [...scopeIds]),
					decision ? eq(catalogReviews.decision, decision) : undefined,
					decision === "pending"
						? eq(catalogReviews.available, true)
						: undefined,
					reference
						? sql`exists (select 1 from ${catalogReviewsResultProposals} where ${catalogReviewsResultProposals.parentId} = ${catalogReviews.id} and ${catalogReviewsResultProposals.candidateWorkReferenceId} = ${reference.id})`
						: undefined,
					excludedIds?.length
						? sql`${catalogReviews.id} not in (select value from json_each(${JSON.stringify(excludedIds)}))`
						: undefined,
				),
			)
			.orderBy(asc(catalogReviews.id))
			.limit(perPage + 1)
			.offset((page - 1) * perPage)
			.all();
		return {
			items: rows.slice(0, perPage).map((row) => this.readReview(row)),
			page,
			perPage,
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
	) {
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
		return this.store
			.select({
				id: catalogReviews.id,
				revision: catalogReviews.revision,
				scopeId: mediaSources.rootId,
				relativePath: mediaSources.relativePath,
				fileId: mediaSources.fileId,
				sourceVersion: mediaSources.sourceVersion,
				available: catalogReviews.available,
				...reviewGroupEvidenceColumns(),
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
					eq(catalogReviews.resultEvidenceContentKind, "regular"),
					eq(catalogReviews.resultEvidenceNumbering, "single"),
					confirmedDirectory ? associated : sql`not ${associated}`,
					directory,
				),
			)
			.orderBy(catalogReviews.id)
			.all();
	}
	publish(
		scopeIds: readonly string[],
		items: Parameters<CatalogStore["publish"]>[1],
		fileIds?: readonly string[],
	): void {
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
				if (
					previous &&
					fingerprint(readCatalogReviews(this.store, previous).result) ===
						fingerprint(storedResult)
				) {
					this.store
						.update(catalogReviews)
						.set({ available: true, identificationFingerprint })
						.where(eq(catalogReviews.id, source.id))
						.run();
					continue;
				}
				writeCatalogReviews(this.store, {
					id: source.id,
					result: storedResult,
					available: true,
					revision: (previous?.revision ?? 0) + 1,
					decision: previous?.decision ?? "pending",
					decisionOrigin: previous?.decisionOrigin ?? "legacy",
					acquisition: previous?.acquisition ?? null,
					reason: previous?.reason ?? null,
					identificationFingerprint,
				});
			}
		});
	}
	private workQuery() {
		return this.store
			.select({ work: catalogWorks, info: metadataWorks })
			.from(catalogWorks)
			.innerJoin(
				catalogMetadataLinks,
				eq(catalogMetadataLinks.workId, catalogWorks.id),
			)
			.innerJoin(
				metadataWorks,
				and(
					eq(metadataWorks.provider, "metadata"),
					eq(metadataWorks.providerId, catalogMetadataLinks.metadataWorkId),
				),
			);
	}
	work(id: string): LocalWork | null {
		const row = this.workQuery().where(eq(catalogWorks.id, id)).get();
		return row ? readCatalogWorks(row.work, row.info) : null;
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
	refreshWorks(afterId: string, limit: number): LocalWork[] {
		const associated = this.store
			.select({ id: catalogEpisodes.workId })
			.from(catalogEpisodes)
			.innerJoin(
				catalogAssociations,
				eq(catalogAssociations.episodeId, catalogEpisodes.id),
			);
		return this.workQuery()
			.where(
				and(gt(catalogWorks.id, afterId), inArray(catalogWorks.id, associated)),
			)
			.orderBy(asc(catalogWorks.id))
			.limit(limit)
			.all()
			.map((row) => readCatalogWorks(row.work, row.info));
	}
	findWork(reference: MetadataLink["reference"]): LocalWork | null {
		const row = this.workQuery()
			.where(eq(catalogMetadataLinks.metadataWorkId, reference.id))
			.get();
		return row ? readCatalogWorks(row.work, row.info) : null;
	}

	list(
		scopeIds: readonly string[],
		query: CatalogQuery,
		page: number,
		perPage: number,
	): Page<LocalWork> {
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
		const pattern = `%${(query.query ?? "").replace(/[\\%_]/g, "\\$&")}%`;
		const title = sql`lower(${metadataWorks.providerTitle})`;
		const rows = this.workQuery()
			.where(
				and(
					inArray(catalogWorks.id, rootWorks),
					query.query
						? or(
								sql`${title} like ${pattern} escape '\\'`,
								sql`exists (select 1 from json_each(${metadataWorks.titles}) where json_extract(value, '$.value') like ${pattern} escape '\\')`,
							)
						: undefined,
					query.format ? eq(metadataWorks.format, query.format) : undefined,
					query.year !== undefined
						? eq(metadataWorks.year, query.year)
						: undefined,
					query.availability === "available"
						? inArray(catalogWorks.id, availableWorks)
						: query.availability === "unavailable"
							? sql`${catalogWorks.id} not in (${availableWorks})`
							: undefined,
				),
			)
			.orderBy(
				query.sort === "recent" ? desc(catalogWorks.createdAt) : asc(title),
				asc(catalogWorks.id),
			)
			.limit(perPage + 1)
			.offset((page - 1) * perPage)
			.all();
		return {
			items: rows
				.slice(0, perPage)
				.map((row) => readCatalogWorks(row.work, row.info)),
			page,
			perPage,
			hasNextPage: rows.length > perPage,
		};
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
				...readCatalogAssociations(this.store, row.association),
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
				association: readCatalogAssociations(this.store, row.association),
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
	operation(
		key: string,
	): { fingerprint: string; result: ConfirmationResult } | null {
		const row = this.store
			.select()
			.from(catalogOperations)
			.where(eq(catalogOperations.key, key))
			.get();
		if (!row) return null;
		const { fingerprint, result } = readCatalogOperations(this.store, row);
		return { fingerprint, result };
	}
	saveOperation(
		key: string,
		fingerprint: string,
		result: ConfirmationResult,
	): void {
		writeCatalogOperations(this.store, { key, fingerprint, result });
	}
}

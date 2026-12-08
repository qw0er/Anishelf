import type { IdentificationResult } from "@anishelf/anime-identification";
import { relativePathParts } from "../../../../platform/paths.js";
import { DomainError } from "../../../../shared/errors.js";
import type { ResourceScope } from "../../../resources/public.js";
import {
	MetadataError,
	workTitle,
} from "../../external-works/metadata/public.js";
import { catalogDefaults as policy } from "../defaults.js";
import { conflict, invalid, text } from "../domain/mapping.js";
import type {
	ReviewGroup,
	ReviewGroupMember,
	ReviewGroupSummary,
	ReviewItem,
	ReviewPage,
} from "../domain/model.js";
import {
	type ReviewGroupCandidate,
	reviewGroupIdentity,
} from "../domain/review-groups.js";
import type { AnimeCatalogApi } from "../public.js";
import { type CatalogContext, page, safeReview } from "./context.js";

interface PendingGroup {
	summary: Omit<ReviewGroupSummary, "fileCount">;
	scopeId: string;
	members: {
		candidate: ReviewGroupCandidate;
		member: Omit<ReviewGroupMember, "id" | "revision" | "duplicate">;
	}[];
}

function groupSummary(group: PendingGroup): ReviewGroupSummary {
	return { ...group.summary, fileCount: group.members.length };
}

function hasDistinctEpisodes(group: PendingGroup): boolean {
	return new Set(group.members.map(({ member }) => member.episode)).size > 1;
}

export class ReviewApplication {
	constructor(private readonly context: CatalogContext) {}
	private present(...args: Parameters<typeof safeReview>): ReviewItem {
		const item = safeReview(...args);
		const proposals = item.proposals.map((proposal) => {
			const candidate = proposal.candidate;
			const work = candidate.work;
			let snapshot:
				| ReturnType<typeof this.context.options.metadata.snapshot>
				| undefined;
			try {
				snapshot = this.context.options.metadata.snapshot(work.snapshotId);
			} catch (error) {
				if (!(error instanceof MetadataError)) throw error;
				this.context.options.logger.debug(
					{
						event: "catalog.title_snapshot_unavailable",
						snapshotId: work.snapshotId,
						code: error.failure.code,
					},
					"Candidate title uses retained proposal evidence.",
				);
			}
			const summary =
				snapshot?.kind === "detail"
					? snapshot.data
					: snapshot?.kind === "search"
						? snapshot.data.items.find(
								(entry) => entry.reference.id === work.reference.id,
							)
						: undefined;
			return {
				...proposal,
				candidate: {
					...candidate,
					work: {
						...work,
						displayTitle:
							summary?.displayTitle ??
							workTitle(
								summary?.titles ??
									(work.titleVariants ?? []).map((title) => ({
										...title,
										kind: "alias" as const,
									})),
								work.titles[0] ?? work.reference.id,
								this.context.options.titleDisplayPreference?.(),
							),
					},
				},
			};
		});
		const recognized = item.recognizedWork;
		return {
			...item,
			proposals,
			...(recognized
				? {
						recognizedWork: {
							...recognized,
							title:
								proposals.find(
									(proposal) =>
										proposal.candidate.work.reference.id ===
										recognized.reference.id,
								)?.candidate.work.displayTitle ?? recognized.title,
						},
					}
				: {}),
		};
	}

	publish(
		results: readonly IdentificationResult[],
		scopeIds: readonly string[],
		fileIds?: readonly string[],
		identificationFingerprints?: ReadonlyMap<string, string>,
	): void {
		this.context.open();

		if (results.some((result) => !scopeIds.includes(result.source.scopeId)))
			invalid("A publication must belong to one resource root.");
		if (fileIds !== undefined) {
			const scope = new Set(fileIds);
			if (results.some((result) => !scope.has(result.source.fileId)))
				invalid("Incremental results must belong to the declared file scope.");
		}
		const items = results.map((result) => ({
			source: this.context.options.store.registerSource(result.source),
			result: structuredClone(result),
			identificationFingerprint:
				identificationFingerprints?.get(result.source.fileId) ?? null,
		}));
		this.context.options.store.publish(scopeIds, items, fileIds);
		this.context.options.logger.info(
			{
				event: "catalog.publication_saved",
				sources: items.length,
				scopeIds,
				scope: fileIds === undefined ? "full" : "incremental",
				affectedFiles: fileIds?.length,
			},
			"Catalog proposals synchronized; user decisions preserved.",
		);
	}
	private associations(id: string): ReviewItem["associations"] {
		return this.context.options.store.associations(id).map(({ episode }) => {
			const work = this.context.options.store.work(episode.workId);
			const reference = this.context.options.store.link(
				episode.workId,
			)?.reference;
			return {
				workId: episode.workId,
				workTitle: work ? this.context.title(work) : episode.workId,
				...(reference ? { reference } : {}),
				episodeId: episode.id,
				kind: episode.kind,
				number: episode.number,
				label: episode.label,
			};
		});
	}
	async source(fileId: string) {
		const scope = await this.context.scope();
		const resolved = await this.context.options.sources.resolveSource(fileId);
		this.context.options.sources.assertAccessRevision(scope.revision);
		const source = this.context.options.store.registerSource(resolved.identity);
		const record = this.context.options.store.review(source.id);
		return {
			sourceVersion: source.sourceVersion,
			associations:
				record?.available && record.decision === "confirmed"
					? this.associations(source.id)
					: [],
		};
	}
	async fileReviews(fileIds: string[]): Promise<ReviewItem[]> {
		if (fileIds.length > 100 || new Set(fileIds).size !== fileIds.length)
			invalid("Select at most 100 distinct files.");
		const scope = await this.context.scope();
		const items: ReviewItem[] = [];
		for (const fileId of fileIds) {
			text(fileId, 200);
			try {
				const resolved =
					await this.context.options.sources.resolveSource(fileId);
				this.context.options.sources.assertAccessRevision(scope.revision);
				const source = this.context.options.store.registerSource(
					resolved.identity,
				);
				const record = this.context.options.store.review(source.id);
				if (record)
					items.push(
						this.present(
							record,
							await this.context.available(record, scope.revision),
							this.associations(record.id),
						),
					);
			} catch (error) {
				this.context.options.sources.assertAccessRevision(scope.revision);
				if (
					!(error instanceof DomainError) ||
					![
						"RESOURCE_NOT_FOUND",
						"RESOURCE_MISSING",
						"RESOURCE_UNREADABLE",
						"RESOURCE_ACCESS_DENIED",
					].includes(error.code)
				)
					throw error;
			}
		}
		this.context.options.sources.assertAccessRevision(scope.revision);
		return items;
	}
	async get(id: string): Promise<ReviewItem> {
		const scope = await this.context.scope();
		const record = this.context.requireReview(id, scope.ids);
		return this.present(
			record,
			await this.context.available(record, scope.revision),
			this.associations(id),
		);
	}
	async reviews(
		options: Parameters<AnimeCatalogApi["reviews"]>[0] = {},
	): Promise<ReviewPage> {
		const scope = await this.context.scope();
		if (
			options.decision &&
			!["pending", "confirmed", "rejected"].includes(options.decision)
		)
			invalid("Unknown review decision.");
		const reference = options.workId
			? (() => {
					this.context.requireWork(options.workId, scope.ids);
					const link = this.context.options.store.link(options.workId);
					if (!link) throw new Error("Provider link is missing.");
					return link.reference;
				})()
			: undefined;
		const pagination = page(options);
		if (options.grouped && (options.decision !== "pending" || options.workId))
			invalid("Grouping is available for the unfiltered pending review queue.");
		const decision = options.decision;
		if (decision && (decision === "pending" || !options.includeUnavailable)) {
			// Availability can change after publication. Filter before paging so
			// missing files cannot leave holes or create an empty next page, and stop
			// once a next page is confirmed so we avoid stat-ing every review file.
			const items: ReviewItem[] = [];
			let offset = (pagination.page - 1) * pagination.perPage;
			const grouped = options.grouped ? await this.pendingGroups(scope) : null;
			const groups = grouped?.groups
				.slice(offset, offset + pagination.perPage)
				.map(groupSummary);
			offset = Math.max(0, offset - (grouped?.groups.length ?? 0));
			const groupCount = groups?.length ?? 0;
			const groupedIds =
				grouped?.groups.flatMap((group) =>
					group.members.map(({ candidate }) => candidate.id),
				) ?? [];
			const excludedIds = grouped
				? [...groupedIds, ...grouped.unavailable]
				: undefined;
			let skippedUnavailable = grouped?.unavailable.size ?? 0;
			let hasNextPage =
				(grouped?.groups.length ?? 0) > pagination.page * pagination.perPage;
			batches: for (let batch = 1; !hasNextPage; batch++) {
				const result = this.context.options.store.reviews(
					scope.ids,
					decision,
					batch,
					policy.maximumPageSize,
					reference,
					{ availableOnly: true, ...(excludedIds ? { excludedIds } : {}) },
				);
				for (const item of result.items) {
					if (!(await this.context.available(item, scope.revision))) {
						skippedUnavailable++;
						continue;
					}
					if (offset > 0) {
						offset--;
						continue;
					}
					if (items.length + groupCount === pagination.perPage) {
						hasNextPage = true;
						break batches;
					}
					items.push(this.present(item, true, this.associations(item.id)));
				}
				if (!result.hasNextPage) break;
			}
			this.context.options.sources.assertAccessRevision(scope.revision);
			this.context.options.logger.debug(
				{
					event: "catalog.reviews_filtered",
					decision,
					...pagination,
					skippedUnavailable,
					returned: items.length,
					...(grouped
						? { groups: grouped.groups.length, groupedFiles: groupedIds.length }
						: {}),
					hasNextPage,
				},
				"Review list limited to currently available sources.",
			);
			return {
				...pagination,
				items,
				hasNextPage,
				...(groups ? { groups } : {}),
			};
		}
		const result = this.context.options.store.reviews(
			scope.ids,
			options.decision,
			pagination.page,
			pagination.perPage,
			reference,
			{ includeTotal: true },
		);
		const items: ReviewItem[] = [];
		for (const item of result.items)
			items.push(
				this.present(
					item,
					await this.context.available(item, scope.revision),
					this.associations(item.id),
				),
			);
		this.context.options.sources.assertAccessRevision(scope.revision);
		this.context.options.logger.debug(
			{
				event: "catalog.reviews_listed",
				decision: options.decision ?? null,
				...pagination,
				total: result.total ?? null,
				returned: items.length,
				hasNextPage: result.hasNextPage,
			},
			"Review list loaded.",
		);
		return { ...result, items };
	}
	async group(id: string, pageNumber = 1): Promise<ReviewGroup> {
		const scope = await this.context.scope();
		const currentPage = page({ page: pageNumber }).page;
		const { groups } = await this.pendingGroups(scope, text(id, 200));
		const group = groups[0];
		if (!group)
			throw new DomainError(
				"CATALOG_NOT_FOUND",
				"The pending review group is no longer available.",
			);
		const counts = new Map<string, number>();
		for (const { member } of group.members)
			counts.set(member.episode, (counts.get(member.episode) ?? 0) + 1);
		const perPage = policy.maximumRows;
		const offset = (currentPage - 1) * perPage;
		const items = group.members
			.sort(
				(a, b) =>
					Number(a.member.episode) - Number(b.member.episode) ||
					a.candidate.relativePath.localeCompare(
						b.candidate.relativePath,
						"en",
					) ||
					a.candidate.id.localeCompare(b.candidate.id, "en"),
			)
			.slice(offset, offset + perPage)
			.map(({ candidate, member }) => ({
				...member,
				id: candidate.id,
				revision: candidate.revision,
				duplicate: (counts.get(member.episode) ?? 0) > 1,
			}));
		const suggestedWork = await this.suggestedGroupWork(scope, group);
		this.context.options.sources.assertAccessRevision(scope.revision);
		this.context.options.logger.debug(
			{
				event: "catalog.review_group_loaded",
				groupId: group.summary.id,
				page: currentPage,
				perPage,
				total: group.members.length,
				returned: items.length,
				hasNextPage: offset + perPage < group.members.length,
			},
			"Pending review group page loaded.",
		);
		return {
			group: groupSummary(group),
			items,
			page: currentPage,
			perPage,
			total: group.members.length,
			hasNextPage: offset + perPage < group.members.length,
			...(suggestedWork ? { suggestedWork } : {}),
		};
	}
	async summary(): Promise<{ pending: number }> {
		const scope = await this.context.scope();
		// Rely on persisted availability rather than stat-ing every file so periodic badge polling does not wake idle storage.
		const pending =
			scope.ids.length === 0 || !this.context.options.sources.hasSnapshot
				? 0
				: this.context.options.store.countPendingReviews(scope.ids);
		this.context.options.sources.assertAccessRevision(scope.revision);
		return { pending };
	}
	reject(id: string, revision: number, reason: string) {
		return this.decision(id, revision, reason, false);
	}
	remove(id: string, revision: number, reason: string) {
		return this.decision(id, revision, reason, true);
	}
	private async pendingGroups(scope: ResourceScope, id?: string) {
		const buckets = new Map<string, PendingGroup>();
		for (const candidate of this.context.options.store.reviewGroupCandidates(
			scope.ids,
		)) {
			const match = reviewGroupIdentity(
				candidate,
				relativePathParts(candidate.relativePath),
			);
			if (!match || (id && id !== match.identity.id)) continue;
			let bucket = buckets.get(match.identity.id);
			if (!bucket) {
				bucket = {
					summary: match.identity,
					scopeId: candidate.scopeId,
					members: [],
				};
				buckets.set(match.identity.id, bucket);
			}
			bucket.members.push({ candidate, member: match.member });
		}
		const groups: PendingGroup[] = [];
		const unavailable = new Set<string>();
		for (const group of buckets.values()) {
			if (!hasDistinctEpisodes(group)) continue;
			const available: PendingGroup["members"] = [];
			for (const entry of group.members) {
				if (await this.context.available(entry.candidate, scope.revision))
					available.push(entry);
				else unavailable.add(entry.candidate.id);
			}
			group.members = available;
			if (hasDistinctEpisodes(group)) groups.push(group);
		}
		this.context.options.sources.assertAccessRevision(scope.revision);
		groups.sort(
			(a, b) =>
				a.summary.title.localeCompare(b.summary.title, "en", {
					numeric: true,
				}) ||
				a.summary.directory.localeCompare(b.summary.directory, "en", {
					numeric: true,
				}) ||
				a.summary.id.localeCompare(b.summary.id, "en"),
		);
		return { groups, unavailable };
	}
	private async suggestedGroupWork(scope: ResourceScope, group: PendingGroup) {
		const store = this.context.options.store;
		const workIds = new Set<string>();
		for (const candidate of store.reviewGroupCandidates(scope.ids, {
			scopeId: group.scopeId,
			directory: group.summary.directory,
		})) {
			if (
				reviewGroupIdentity(
					candidate,
					relativePathParts(candidate.relativePath),
				)?.identity.id !== group.summary.id ||
				!(await this.context.available(candidate, scope.revision))
			)
				continue;
			for (const { episode } of store.associations(candidate.id))
				workIds.add(episode.workId);
			if (workIds.size > 1) return undefined;
		}
		const [workId] = workIds;
		if (!workId) return undefined;
		const reference = store.link(workId)?.reference;
		const work = store.work(workId);
		return work && reference
			? { reference, title: this.context.title(work) }
			: undefined;
	}
	private async decision(
		id: string,
		revision: number,
		reason: string,
		remove: boolean,
	): Promise<ReviewItem> {
		const scope = await this.context.scope();
		const record = this.context.requireReview(id, scope.ids, revision);
		if (remove || reason.trim()) text(reason);
		else if (reason.length > 500)
			invalid("Reason must be at most 500 characters.");
		this.context.options.store.transaction((store) => {
			const associations = store.associations(record.id);
			if (associations.length && !remove)
				conflict(
					"Remove existing associations explicitly before rejecting this source.",
				);
			if (remove) {
				store.replaceAssociations(record.id, []);
				for (const workId of new Set(
					associations.map((item) => item.episode.workId),
				)) {
					const work = store.work(workId);
					const link = store.link(workId);
					if (work && link)
						store.saveWork(
							{ ...work, revision: work.revision + 1, updatedAt: Date.now() },
							link,
						);
				}
			}
			store.decide(record.id, revision, "rejected", reason.trim() || null);
		});
		this.context.options.logger.info(
			{
				event: remove ? "catalog.associations_removed" : "catalog.rejected",
				reviewId: id,
				scopeIds: scope.ids,
				revision: revision + 1,
			},
			remove
				? "Catalog associations removed and source rejected."
				: "Catalog source rejected.",
		);
		return this.present(
			this.context.requireReview(id, scope.ids),
			await this.context.available(record, scope.revision),
		);
	}
}

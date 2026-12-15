import { workKey, workReference } from "@anishelf/contracts/references";
import {
	acceptsTrackingSource,
	sourceEpisodeProgress,
} from "@anishelf/contracts/tracking";
import type { Logger } from "pino";
import { DomainError } from "../../../../shared/errors.js";
import type { IdentityReader } from "../../../identity/public.js";
import {
	type AiringRanges,
	type MetadataLibraryTitlesApi,
	type MetadataTitle,
	resolveBroadcasts,
	type TitleDisplayPreference,
	workTitle,
} from "../../../metadata/public.js";
import type { PlaybackResumeTarget } from "../../../playback/public.js";
import type {
	TrackingBindingsApi,
	TrackingListEntry,
	TrackingListsApi,
} from "../../../tracking/public.js";
import { bindingProvider, isActiveViewing } from "../../../tracking/public.js";
import type {
	AnimeCatalogApi,
	EpisodePlaybackTarget,
	WorkCard,
} from "../../anime-catalog/public.js";
import { isLocalCatalogUnavailable } from "../../catalog-availability.js";
import type {
	AnimeLibraryQuery,
	LibraryCard,
	LibraryResult,
	LibraryResumeTarget,
	LocalIndex,
} from "../domain/model.js";
import type { AnimeLibraryApi } from "../public.js";

/** A read projection: joins stable provider IDs; never creates Catalog works. */
export class AnimeLibraryQueries implements AnimeLibraryApi {
	constructor(
		private readonly options: {
			catalog: Pick<AnimeCatalogApi, "index" | "cards"> | undefined;
			resume?: {
				latest(): Promise<PlaybackResumeTarget | null>;
				source: AnimeCatalogApi["source"];
			};
			lists: TrackingListsApi;
			airing?: AiringRanges;
			scopeSignal?: () => AbortSignal;
			bindings?: Pick<TrackingBindingsApi, "resolveSync" | "warm">;
			logger: Logger;
			identities?: IdentityReader;
			titleDisplayPreference?: () => TitleDisplayPreference;
			titles?: MetadataLibraryTitlesApi;
		},
	) {}
	async list(
		query: AnimeLibraryQuery = {},
		generation?: string,
	): Promise<LibraryResult> {
		function broadcast(
			entry: TrackingListEntry | undefined,
			offset = 0,
			total?: number | null,
		) {
			if (!query.schedule || !entry) return {};
			const next = entry.nextAiringEpisode;
			const fetchedAt = entry.airingFetchedAt ?? tracking?.fetchedAt;
			const { broadcasts, airing } = resolveBroadcasts(
				schedule?.rows.get(entry.mediaId),
				schedule?.coverage.get(workReference(entry.mediaId).provider)
					?.fetchedAt,
				next && fetchedAt != null ? { ...next, fetchedAt } : undefined,
				{ start, end },
			);
			if (broadcasts)
				return {
					broadcasts: broadcasts.flatMap((row) => {
						const episode = row.episode - offset;
						if (episode < 1 || (total && episode > total)) return [];
						return [{ ...row, episode, nextPlayback: null }];
					}),
				};
			if (!airing) return {};
			const episode = airing.episode - offset;
			if (episode < 1 || (total && episode > total)) return {};
			return { airing: { ...airing, episode } };
		}
		const page = query.page ?? 1;
		const perPage = query.perPage ?? 24;
		if (
			!Number.isSafeInteger(page) ||
			page < 1 ||
			page > 100000 ||
			!Number.isSafeInteger(perPage) ||
			perPage < 1 ||
			perPage > 50
		)
			throw new DomainError("INVALID_REQUEST", "Invalid library page.");
		let tracking: LibraryResult["tracking"] = null;
		let entries: TrackingListEntry[] = [];
		if (query.includeTracking !== false) {
			const snapshot = this.options.lists.readList(generation);
			const { entries: members, ...status } = snapshot;
			entries = members;
			if (page === 1)
				status.refreshing = this.options.lists.requestRefreshIfStale(snapshot);
			tracking = status;
		}
		const reader = this.options.airing;
		const start = Number(query.scheduleStart);
		const end = Number(query.scheduleEnd);
		const windowed =
			query.schedule &&
			(query.scheduleStart !== undefined || query.scheduleEnd !== undefined);
		const hour = 3600000;
		if (
			windowed &&
			(!Number.isSafeInteger(start) ||
				!Number.isSafeInteger(end) ||
				Math.abs(Date.now() - start) > 27 * hour ||
				start % 60000 !== 0 ||
				end % 60000 !== 0 ||
				Math.abs(end - start - 14 * 24 * hour) > 3 * hour)
		)
			throw new DomainError("INVALID_REQUEST", "Invalid schedule window.");
		let schedule: ReturnType<AiringRanges["readMany"]> | undefined;
		if (windowed && tracking?.accountId && reader) {
			const request = {
				keys: entries
					.filter((entry) => isActiveViewing(entry.status))
					.map((entry) => entry.mediaId),
				scope: JSON.stringify([tracking.accountId, tracking.generation]),
				revision: tracking.provider.capabilities.supportsRefresh
					? tracking.fetchedAt
					: (tracking.refreshRevision ?? null),
				start,
				end,
			};
			if (
				page === 1 &&
				tracking.state === "connected" &&
				!tracking.refreshing
			) {
				void reader.requestRefresh(
					request,
					this.options.scopeSignal?.() ?? new AbortController().signal,
				);
			}
			schedule = reader.readMany(request);
		}
		const index = await this.localIndex();
		if (tracking) this.options.lists.assertCurrent(tracking.generation);
		const tracked = new Map(entries.map((entry) => [entry.mediaId, entry]));
		const viewingStatus = tracking?.accountId ? query.viewingStatus : undefined;
		const sort = query.sort ?? "unwatched";
		const addedAt = new Map<string, number>();
		const cards = new Map<string, LibraryCard>();
		const fallbackTitles = new Map<string, readonly MetadataTitle[]>();
		const searchEvidence = new Map<string, readonly string[]>();
		const preference = this.options.titleDisplayPreference?.() ?? "native";
		const localKeys = new Set<string>();
		const targetProvider = tracking ? bindingProvider(tracking) : undefined;
		const claimedTrackingKeys = new Set<string>();
		const unmappedCrossProviderKeys: string[] = [];
		for (const work of index?.items ?? []) {
			if (!work.available) continue;
			const reference = this.options.identities?.externalReference(
				work.reference,
			);
			if (!reference) continue;
			const key = workKey(reference);
			localKeys.add(key);
			const binding = targetProvider
				? this.options.bindings?.resolveSync(key, targetProvider)
				: undefined;
			const lookupKey = binding ? binding.targetMediaId : key;
			if (lookupKey) claimedTrackingKeys.add(lookupKey);
			if (tracking?.accountId && binding?.mode === "unmapped") {
				unmappedCrossProviderKeys.push(key);
			}
			const viewing = lookupKey ? tracked.get(lookupKey) : undefined;
			if (
				query.availability === "unavailable" ||
				(query.format && query.format !== work.format) ||
				(query.year !== undefined && query.year !== work.year)
			)
				continue;
			fallbackTitles.set(key, work.titleVariants ?? []);
			searchEvidence.set(key, [
				work.providerTitle,
				...work.searchTitles,
				...(viewing?.titles ?? []),
			]);
			addedAt.set(work.id, work.createdAt);
			cards.set(key, {
				...broadcast(viewing, binding?.episodeOffset, work.episodeCount),
				id: work.id,
				localWorkId: work.id,
				reference,
				displayTitle: work.providerTitle,
				format: work.format,
				year: work.year,
				episodeCount: work.episodeCount,
				airedEpisodeCount: work.airedEpisodeCount,
				updatedAt: work.updatedAt,
				availableEpisodes: 0,
				availableRegularEpisodes: 0,
				metadataStale: false,
				hasCover: false,
				coverVersion: null,
				remoteCoverUrl: null,
				nextPlayback: null,
				viewing: viewing
					? viewingState(
							viewing,
							sourceEpisodeProgress(
								viewing.progress,
								binding?.episodeOffset ?? 0,
								work.episodeCount,
							),
						)
					: null,
				viewingAvailability: viewingAvailability(
					tracking,
					reference.provider,
					viewing,
					Boolean(binding?.targetMediaId),
				),
			});
		}
		if (
			!query.schedule &&
			unmappedCrossProviderKeys.length > 0 &&
			tracking?.accountId
		) {
			this.options.bindings?.warm(
				unmappedCrossProviderKeys,
				tracking.provider.key,
			);
		}
		if (
			tracking?.accountId &&
			query.scope === "all" &&
			query.availability !== "available"
		)
			for (const entry of entries) {
				const key = entry.mediaId;
				if (
					localKeys.has(key) ||
					claimedTrackingKeys.has(key) ||
					!matches(entry, query)
				)
					continue;
				fallbackTitles.set(key, entry.titleVariants ?? []);
				searchEvidence.set(key, entry.titles);
				addedAt.set(entry.mediaId, entry.updatedAt ?? tracking.fetchedAt ?? 0);
				cards.set(key, {
					...broadcast(entry),
					id: entry.mediaId,
					localWorkId: null,
					reference: workReference(entry.mediaId),
					displayTitle: entry.titles[0] ?? String(entry.mediaId),
					format: entry.format,
					year: entry.year,
					episodeCount: entry.episodeCount,
					airedEpisodeCount: null,
					updatedAt: entry.updatedAt ?? tracking.fetchedAt ?? 0,
					availableEpisodes: 0,
					availableRegularEpisodes: 0,
					metadataStale: tracking.stale,
					hasCover: false,
					coverVersion: null,
					remoteCoverUrl: entry.coverUrl,
					nextPlayback: null,
					viewing: viewingState(entry),
					viewingAvailability: "tracked",
				});
			}
		const cachedTitles = this.options.titles?.cached(
			[...cards.values()].map((card) => card.reference),
		);
		for (const [key, card] of cards)
			card.displayTitle = workTitle(
				cachedTitles?.get(key) ?? fallbackTitles.get(key) ?? [],
				card.displayTitle,
				preference,
			);
		let filtered = [...cards.values()]
			.filter((card) => {
				const term = query.query?.toLocaleLowerCase("en");
				return (
					!term ||
					[
						card.displayTitle,
						...(searchEvidence.get(workKey(card.reference)) ?? []),
						...(cachedTitles?.get(workKey(card.reference)) ?? []).map(
							(title) => title.value,
						),
					].some((title) => title.toLocaleLowerCase("en").includes(term))
				);
			})
			.filter(
				(card) =>
					!viewingStatus ||
					(viewingStatus === "untracked"
						? card.viewingAvailability === "untracked"
						: viewingStatus === "watching"
							? isActiveViewing(card.viewing?.status)
							: card.viewing?.status === viewingStatus),
			);
		const resume = index ? await this.resumeTarget(filtered) : null;
		const hydrated =
			sort === "unwatched"
				? await this.hydrate(
						filtered.filter((card) => card.localWorkId && card.viewing),
						index,
					)
				: new Map<string, WorkCard>();
		if (sort === "unwatched")
			filtered = filtered.map((card) => localCard(card, hydrated.get(card.id)));
		filtered.sort((a, b) => {
			if (sort === "recent")
				return (
					(addedAt.get(b.id) ?? 0) - (addedAt.get(a.id) ?? 0) ||
					a.id.localeCompare(b.id)
				);
			if (sort === "updated")
				return b.updatedAt - a.updatedAt || a.id.localeCompare(b.id);
			const resumePriority =
				sort === "unwatched" && resume
					? Number(b.id === resume.workId) - Number(a.id === resume.workId)
					: 0;
			const priority =
				sort === "unwatched"
					? Number((b.availableUnwatchedEpisodes ?? 0) > 0) -
						Number((a.availableUnwatchedEpisodes ?? 0) > 0)
					: 0;
			return (
				resumePriority ||
				priority ||
				a.displayTitle.localeCompare(b.displayTitle, "en", {
					sensitivity: "base",
					numeric: true,
				}) ||
				a.id.localeCompare(b.id)
			);
		});

		const selected = filtered.slice((page - 1) * perPage, page * perPage);
		const localIds = selected.flatMap((card) =>
			card.localWorkId ? [card.localWorkId] : [],
		);
		for (const [id, card] of await this.hydrate(
			selected.filter(
				(card) => card.localWorkId && !hydrated.has(card.localWorkId),
			),
			index,
		))
			hydrated.set(id, card);
		const items = selected.map((card) => {
			const item = localCard(
				card,
				card.localWorkId ? hydrated.get(card.localWorkId) : undefined,
			);
			if (resume?.workId === card.id) item.resumePlayback = resume.target;
			return item;
		});
		const titlesRefreshing = query.schedule
			? undefined
			: this.options.titles?.request(
					items.map((card) => card.reference),
					preference,
				);
		if (tracking) this.options.lists.assertCurrent(tracking.generation);
		this.options.logger.trace(
			{
				event: "anime.library_read",
				schedule: Boolean(query.schedule),
				titlesRefreshing: titlesRefreshing ?? false,
				titleDisplayPreference: preference,
				viewingStatus: viewingStatus ?? null,
				activeViewingCount: items.filter((card) =>
					isActiveViewing(card.viewing?.status),
				).length,
				scope: query.scope ?? "local",
				sort,
				count: items.length,
				totalCount: filtered.length,
				localCount: localIds.length,
				remoteCount: items.length - localIds.length,
				trackingState: tracking?.state ?? "omitted",
				localState: index ? "available" : "unavailable",
				nextPlaybackCount: items.filter((card) => card.nextPlayback).length,
				resumePlaybackVisible: items.some((card) => card.resumePlayback),
			},
			"Anime library projection read.",
		);
		return {
			...(windowed && tracking && reader
				? {
						scheduleSupported: tracking.provider.capabilities.supportsRefresh
							? reader.supports(tracking.provider.key)
							: Boolean(
									schedule &&
										[...schedule.coverage.values()].some(
											(item) => item.state !== "unsupported",
										),
								),
					}
				: {}),
			...(schedule
				? {
						scheduleRefreshing: schedule.refreshing,
						scheduleFailed: schedule.failed,
						...(schedule.fetchedAt
							? { scheduleFetchedAt: schedule.fetchedAt }
							: {}),
					}
				: {}),
			...(titlesRefreshing === undefined ? {} : { titlesRefreshing }),
			items,
			page,
			perPage,
			total: filtered.length,
			hasNextPage: filtered.length > page * perPage,
			localState: index ? "available" : "unavailable",
			tracking,
		};
	}
	private async resumeTarget(
		cards: readonly LibraryCard[],
	): Promise<{ workId: string; target: LibraryResumeTarget } | null> {
		const resume = this.options.resume;
		if (!resume || !cards.some((card) => card.localWorkId)) return null;
		try {
			const latest = await resume.latest();
			if (!latest) return null;
			const source = await resume.source(latest.fileId);
			if (source.sourceVersion !== latest.sourceVersion) return null;
			const episode = source.associations.find((association) =>
				cards.some((card) => card.localWorkId === association.workId),
			);
			if (!episode) return null;
			return {
				workId: episode.workId,
				target: {
					...latest,
					episodeId: episode.episodeId,
					episodeLabel: episode.label,
					episodeNumber: episode.kind === "regular" ? episode.number : null,
				},
			};
		} catch (error) {
			this.options.logger.warn(
				{ event: "anime.library_resume_read_failed", err: error },
				"Playback resume target unavailable.",
			);
			return null;
		}
	}
	private async hydrate(
		cards: readonly LibraryCard[],
		index: LocalIndex | null,
	) {
		const hydrated = new Map<string, WorkCard>();
		if (!this.options.catalog || !index) return hydrated;
		const ids = cards.flatMap((card) =>
			card.localWorkId ? [card.localWorkId] : [],
		);
		for (let offset = 0; offset < ids.length; offset += 50)
			for (const card of await this.options.catalog.cards(
				ids.slice(offset, offset + 50),
				index.epoch,
			))
				hydrated.set(card.id, card);
		return hydrated;
	}

	private async localIndex(): Promise<LocalIndex | null> {
		if (!this.options.catalog) return null;
		try {
			return await this.options.catalog.index();
		} catch (error) {
			if (isLocalCatalogUnavailable(error)) return null;
			throw error;
		}
	}
}
function viewingAvailability(
	tracking: LibraryResult["tracking"],
	provider: string,
	entry: TrackingListEntry | undefined,
	mapped = false,
): LibraryCard["viewingAvailability"] {
	if (!tracking?.accountId) return "unknown";
	if (!acceptsTrackingSource(tracking.provider, provider) && !mapped)
		return "unsupported";
	if (tracking.fetchedAt === null) return "unknown";
	return entry ? "tracked" : "untracked";
}
function viewingState(entry: TrackingListEntry, progress = entry.progress) {
	return {
		status: entry.status,
		progress,
		updatedAt: entry.updatedAt,
	};
}
function matches(entry: TrackingListEntry, query: AnimeLibraryQuery) {
	return (
		(!query.format || entry.format === query.format) &&
		(query.year === undefined || entry.year === query.year)
	);
}
function localCard(card: LibraryCard, work: WorkCard | undefined): LibraryCard {
	if (!work) return { ...card, nextPlayback: null };
	const targets = work.availableEpisodeTargets ?? [];
	const progress = card.viewing?.progress ?? null;
	const unwatched =
		progress === null
			? []
			: targets.filter((target) => Number(target.number) > progress);
	return {
		...card,
		...(card.broadcasts
			? {
					broadcasts: card.broadcasts.map((row) => ({
						...row,
						nextPlayback: nextPlayback(
							targets.find((target) => Number(target.number) === row.episode),
						),
					})),
				}
			: {}),
		availableEpisodes: work.availableEpisodes,
		availableUnwatchedEpisodes: progress === null ? null : unwatched.length,
		availableRegularEpisodes: work.availableRegularEpisodes,
		hasCover: work.hasCover,
		coverVersion: work.coverVersion,
		metadataStale: work.metadataStale,
		nextPlayback: nextPlayback(
			card.airing
				? targets.find(
						(target) => Number(target.number) === card.airing?.episode,
					)
				: unwatched[0],
		),
	};
}
function nextPlayback(
	target: EpisodePlaybackTarget | undefined,
): LibraryCard["nextPlayback"] {
	if (!target) return null;
	const versions = target.versions;
	if (versions.length === 0) return null;
	const only = versions.length === 1 ? versions[0] : undefined;
	return {
		episodeId: target.episodeId,
		episodeNumber: target.number,
		versionCount: versions.length,
		fileId: only?.fileId ?? null,
		sourceVersion: only?.sourceVersion ?? null,
	};
}

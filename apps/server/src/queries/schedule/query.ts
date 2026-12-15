import type { AnimeScheduleResponse } from "@anishelf/contracts/http";
import { workKey, workReference } from "@anishelf/contracts/references";
import { sourceEpisodeProgress } from "@anishelf/contracts/tracking";
import type { Logger } from "pino";
import {
	type AnimeCatalogApi,
	exactEpisodeTarget,
	isLocalCatalogUnavailable,
	type WorkCard,
} from "../../modules/catalog/public.js";
import type { IdentityReader } from "../../modules/identity/public.js";
import {
	type AiringRanges,
	type MetadataLibraryTitlesApi,
	type MetadataModule,
	resolveBroadcasts,
	type TitleDisplayPreference,
	workTitle,
} from "../../modules/metadata/public.js";
import {
	bindingProvider,
	isActiveViewing,
	type TrackingBindingsApi,
	type TrackingListsApi,
} from "../../modules/tracking/public.js";
import { DomainError } from "../../shared/errors.js";
import { coverUrl, nextPlayback } from "../presentation.js";

interface ScheduleQuery {
	scheduleStart: string;
	scheduleEnd: string;
	timeZone: string;
	generation: string;
}
function windowFor(query: ScheduleQuery) {
	const start = Number(query.scheduleStart),
		end = Number(query.scheduleEnd);
	try {
		const format = new Intl.DateTimeFormat("en-US", {
			timeZone: query.timeZone,
			year: "numeric",
			month: "numeric",
			day: "numeric",
		});
		function day(ms: number) {
			const parts = Object.fromEntries(
				format
					.formatToParts(ms)
					.map(({ type, value }) => [type, Number(value)]),
			);
			return Date.UTC(
				Number(parts.year),
				Number(parts.month) - 1,
				Number(parts.day),
			);
		}
		const today = day(Date.now()),
			limit = today + 14 * 86400000;
		if (
			day(start) === today &&
			day(start - 1) < today &&
			day(end) === limit &&
			day(end - 1) < limit
		)
			return { start, end };
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
	}
	throw new DomainError("INVALID_REQUEST", "Invalid schedule window.");
}
type Index = Awaited<ReturnType<AnimeCatalogApi["index"]>>;
export class ScheduleQueries {
	constructor(
		private readonly options: {
			catalog: Pick<AnimeCatalogApi, "index" | "cards"> | undefined;
			assertRevision(epoch: number): void;
			identities?: IdentityReader;
			bindings?: Pick<TrackingBindingsApi, "resolveMany">;
			lists: TrackingListsApi;
			titles?: MetadataLibraryTitlesApi;
			titleDisplayPreference?: () => TitleDisplayPreference;
			artwork?: Pick<MetadataModule, "cachedArtworkId">;
			airing?: AiringRanges;
			scopeSignal?: () => AbortSignal;
			logger: Logger;
		},
	) {}
	async read(
		query: ScheduleQuery,
		refresh = false,
	): Promise<AnimeScheduleResponse> {
		const window = windowFor(query);
		const { lists, airing, catalog } = this.options;
		const snapshot = refresh
			? await lists.refreshList(query.generation)
			: lists.readList(query.generation);
		const { entries, ...tracking } = snapshot;
		if (!refresh) tracking.refreshing = lists.requestRefreshIfStale(snapshot);
		const active = tracking.accountId
			? entries.filter((entry) => isActiveViewing(entry.status))
			: [];
		const request = {
			...window,
			keys: active.map((entry) => entry.mediaId),
			scope: JSON.stringify([tracking.accountId, tracking.generation]),
			revision: tracking.provider.capabilities.supportsRefresh
				? tracking.fetchedAt
				: (tracking.refreshRevision ?? null),
		};
		if (
			active.length &&
			tracking.state === "connected" &&
			!tracking.refreshing
		) {
			void airing?.requestRefresh(
				request,
				this.options.scopeSignal?.() ?? new AbortController().signal,
				refresh,
			);
		}
		const range = airing?.readMany(request);
		const coverage = [...(range?.coverage ?? [])];
		const rows: AnimeScheduleResponse["rows"] = [];
		const works: AnimeScheduleResponse["works"] = {};
		const scheduled = active.flatMap((entry) => {
			const next = entry.nextAiringEpisode,
				fetchedAt = entry.airingFetchedAt ?? tracking.fetchedAt;
			const { broadcasts, airing: hint } = resolveBroadcasts(
				range?.rows.get(entry.mediaId),
				range?.coverage.get(workReference(entry.mediaId).provider)?.fetchedAt,
				next && fetchedAt != null ? { ...next, fetchedAt } : undefined,
				window,
			);
			const events = (broadcasts ?? (hint ? [hint] : [])).filter(
				(row) => row.airingAt >= window.start && row.airingAt < window.end,
			);
			return events.length ? [{ entry, events }] : [];
		});
		const index = scheduled.length
			? await catalog?.index().catch((error) => {
					if (!isLocalCatalogUnavailable(error)) throw error;
					return undefined;
				})
			: undefined;
		const matches = this.localMatches(index, tracking);
		const selected = scheduled.map(({ entry, events }) => {
			const match = matches.get(entry.mediaId);
			return {
				entry,
				events,
				match,
				reference: match?.reference ?? workReference(entry.mediaId),
			};
		});
		const titles = this.options.titles?.cached(
			selected.map((item) => item.reference),
		);
		const preference = this.options.titleDisplayPreference?.() ?? "native";
		const cards = new Map<string, WorkCard>();
		const ids = selected.flatMap(({ match }) => (match ? [match.work.id] : []));
		if (index && catalog)
			for (let i = 0; i < ids.length; i += 50)
				for (const card of await catalog.cards(
					ids.slice(i, i + 50),
					index.epoch,
				))
					cards.set(card.id, card);
		await Promise.all(
			selected.map(async ({ entry, events, match, reference }) => {
				const key = workKey(reference),
					work = match?.work,
					offset = match?.offset ?? 0;
				const card = work ? cards.get(work.id) : undefined;
				const localWorkId = work?.id ?? null;
				works[key] = {
					reference,
					localWorkId,
					id: localWorkId ?? key,
					displayTitle: workTitle(
						titles?.get(key) ??
							work?.titleVariants ??
							entry.titleVariants ??
							[],
						work?.providerTitle ?? entry.titles[0] ?? key,
						preference,
					),
					progress: work
						? sourceEpisodeProgress(entry.progress, offset, work.episodeCount)
						: entry.progress,
					coverUrl: await coverUrl(
						{ reference, localWorkId },
						{
							hasCover: card?.hasCover ?? false,
							coverVersion: card?.coverVersion ?? null,
							remoteCoverUrl: entry.coverUrl,
						},
						this.options.artwork,
					),
				};
				for (const event of events) {
					const episode = event.episode - offset;
					if (
						episode < 1 ||
						(work?.episodeCount && episode > work.episodeCount)
					)
						continue;
					rows.push({
						...event,
						workKey: key,
						sourceEpisode: event.episode,
						episode,
						confirmed: event.airingAt <= event.fetchedAt,
						nextPlayback: nextPlayback(
							exactEpisodeTarget(card?.availableEpisodeTargets ?? [], episode),
						),
					});
				}
			}),
		);
		rows.sort(
			(a, b) =>
				a.airingAt - b.airingAt ||
				a.workKey.localeCompare(b.workKey) ||
				a.episode - b.episode,
		);
		if (index) this.options.assertRevision(index.epoch);
		lists.assertCurrent(tracking.generation);
		this.options.logger.trace(
			{
				event: "anime.schedule_read",
				refresh,
				activeCount: active.length,
				rows: rows.length,
				failed: range?.failed,
			},
			"Schedule read.",
		);
		return {
			...window,
			tracking,
			activeCount: active.length,
			rows,
			works,
			scheduleSupported: tracking.provider.capabilities.supportsRefresh
				? Boolean(airing?.supports(tracking.provider.key))
				: coverage.some(([, item]) => item.state !== "unsupported"),
			scheduleRefreshing: range?.refreshing ?? false,
			scheduleFailed: range?.failed ?? false,
			failedProviders: coverage
				.filter(([, item]) => item.failed)
				.map(([provider]) => provider),
			...(range?.fetchedAt !== undefined
				? { scheduleFetchedAt: range.fetchedAt }
				: {}),
		};
	}
	private localMatches(
		index: Index | undefined,
		tracking: Parameters<typeof bindingProvider>[0],
	) {
		const matches = new Map<
			string,
			{
				work: Index["items"][number];
				reference: ReturnType<typeof workReference>;
				offset: number;
			} | null
		>();
		const provider = bindingProvider(tracking);
		const locals = (index?.items ?? []).flatMap((work) => {
			if (!work.available) return [];
			const reference = this.options.identities?.externalReference(
				work.reference,
			);
			return reference ? [{ work, reference, key: workKey(reference) }] : [];
		});
		const bindings = provider
			? this.options.bindings?.resolveMany(
					locals.map((local) => local.key),
					provider,
				)
			: undefined;
		for (const { work, reference, key } of locals) {
			const binding = bindings?.get(key);
			const target = binding ? binding.targetMediaId : key;
			if (target)
				matches.set(
					target,
					matches.has(target)
						? null
						: { work, reference, offset: binding?.episodeOffset ?? 0 },
				);
		}
		return matches;
	}
}

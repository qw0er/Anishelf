import { workReference } from "@anishelf/contracts/references";
import type { Logger } from "pino";
import type {
	TrackingDescriptions,
	TrackingListEntry,
} from "../../modules/tracking/public.js";

type TrackingSummary = Pick<
	TrackingListEntry,
	"format" | "year" | "episodeCount" | "coverUrl"
> & {
	titles: NonNullable<TrackingListEntry["titleVariants"]>;
};
type CachedSummary = TrackingSummary & {
	nextAiringEpisode: number | null;
	nextAiringAt: number | null;
	fetchedAt: number;
};
export interface TrackingSummaryIndex {
	readMany(keys: readonly string[]): ReadonlyMap<string, CachedSummary | null>;
	ingest(
		items: readonly (TrackingSummary & {
			reference: import("@anishelf/contracts/references").ExternalWorkReference;
			status: null;
			nextAiringEpisode: { episode: number; airingAt: number } | null;
		})[],
		fetchedAt: number,
	): void;
}

export function createTrackingImport(
	summaries: TrackingSummaryIndex,
	logger: Logger,
): TrackingDescriptions {
	function read(keys: string[]) {
		try {
			return summaries.readMany(keys);
		} catch {
			logger.warn(
				{ event: "tracking.summary_read_failed" },
				"Using fallback titles for tracking entries.",
			);
			return new Map<string, CachedSummary>();
		}
	}
	return {
		ingest(entries, fetchedAt) {
			summaries.ingest(
				entries.map((entry) => ({
					reference: workReference(entry.mediaId),
					titles:
						entry.titleVariants ??
						entry.titles.map((value) => ({
							value,
							language: null,
							kind: "native" as const,
						})),
					format: entry.format,
					year: entry.year,
					episodeCount: entry.episodeCount,
					coverUrl: entry.coverUrl,
					status: null,
					nextAiringEpisode: entry.nextAiringEpisode ?? null,
				})),
				fetchedAt,
			);
		},
		title(key) {
			const titles = read([key]).get(key)?.titles;
			return (
				titles?.find(({ kind }) => kind === "native")?.value ??
				titles?.[0]?.value
			);
		},
		project(entries, local) {
			if (!entries.length) return entries;
			const works = read(entries.map((entry) => entry.mediaId));
			return entries.map((entry) => {
				const work = works.get(entry.mediaId);
				if (!work) return entry;
				const variants = local
					? work.titles
					: work.titles.toSorted(
							(a, b) =>
								Number(b.kind === "native") - Number(a.kind === "native"),
						);
				const titles = variants.map(({ value }) => value);
				const fallback = entry.titles[0];
				if (
					local &&
					fallback &&
					fallback !== entry.mediaId &&
					!titles.includes(fallback)
				)
					titles.push(fallback);
				return {
					...entry,
					titleVariants: work.titles,
					titles: titles.length ? titles : entry.titles,
					format: work.format,
					year: work.year,
					episodeCount: work.episodeCount,
					coverUrl: work.coverUrl,
					...(local && work.nextAiringEpisode && work.nextAiringAt
						? {
								nextAiringEpisode: {
									episode: work.nextAiringEpisode,
									airingAt: work.nextAiringAt,
								},
								airingFetchedAt: work.fetchedAt,
							}
						: {}),
				};
			});
		},
	};
}

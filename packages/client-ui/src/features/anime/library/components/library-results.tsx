import { workKey } from "@anishelf/contracts/references";
import { Play } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { AnimeLibraryResponse } from "../../../../shared/api/contracts.js";
import { buttonStyles } from "../../../../shared/components/ui/button.js";
import { Tooltip } from "../../../../shared/components/ui/tooltip.js";
import { animePlayerPath } from "../../../../shared/navigation.js";
import { Artwork } from "../../shared/components/artwork.js";
import {
	sentenceViewingProgress,
	ViewingBadge,
} from "../../tracking/public.js";

const posterAction = "rounded-full bg-background/90 shadow-sm backdrop-blur";
const labeledPosterAction = `${posterAction} gap-1 px-2 text-xs`;

export function LibraryResults({
	items,
	librarySearch,
	viewingKnown = false,
}: {
	items: AnimeLibraryResponse["items"];
	librarySearch: string;
	viewingKnown?: boolean;
}) {
	const { t } = useTranslation();
	const descriptionPrefix = useId();
	return (
		<ul className="poster-grid">
			{items.map((work) => {
				const total =
					work.format === "MOVIE"
						? 1
						: work.episodeCount !== null && work.episodeCount > 0
							? work.episodeCount
							: null;
				const localCount =
					work.format === "MOVIE"
						? Number(work.availableEpisodes > 0)
						: total === null
							? work.availableEpisodes
							: work.availableRegularEpisodes;
				const aired = work.format === "MOVIE" ? null : work.airedEpisodeCount;
				const airedDenominator =
					aired !== null && total !== null && aired > 0 && aired < total;
				const localDescription =
					work.format === "MOVIE"
						? t(localCount ? "anime.movieAvailable" : "anime.unavailable")
						: total === null
							? t("anime.availableCount", { count: localCount })
							: airedDenominator
								? t("anime.regularCountWithAired", {
										count: localCount,
										aired,
										total,
									})
								: t("anime.regularCount", { count: localCount, total });
				const descriptionId = `${descriptionPrefix}-${work.id}`;
				const viewingDescription = work.viewing
					? `${t("trackingList.provider")} · ${t(`trackingList.statuses.${work.viewing.status}`)} · ${sentenceViewingProgress({ progress: work.viewing.progress, aired, total: work.episodeCount }, t)}.`
					: work.viewingAvailability === "unsupported"
						? t("metadataSource.unsupported")
						: viewingKnown && work.viewingAvailability === "untracked"
							? t("trackingList.untracked")
							: "";
				const description = [
					viewingDescription,
					localDescription,
					work.viewing ? t("trackingList.cumulative") : "",
				]
					.filter(Boolean)
					.join(" ");
				const detailParams = new URLSearchParams({
					library: `/${librarySearch}`,
				});
				const detailHref = `${
					work.localWorkId === null
						? `/anime/tracked/${encodeURIComponent(workKey(work.reference))}`
						: `/anime/${encodeURIComponent(work.id)}`
				}?${detailParams}`;
				return (
					<li key={work.id} className="relative min-w-0">
						<Tooltip content={description}>
							<Link
								id={`work-${work.id}`}
								className="poster-card group"
								to={detailHref}
								aria-label={work.displayTitle}
								aria-describedby={descriptionId}
							>
								<div className="poster-artwork">
									<Artwork url={work.coverUrl} title={work.displayTitle} />
								</div>
								<div className="poster-caption">
									<h2
										className="line-clamp-2 min-h-10 text-sm leading-5 font-semibold wrap-anywhere"
										title={work.displayTitle}
									>
										{work.displayTitle}
									</h2>
									<p className="text-xs text-muted-foreground">
										{work.format?.replaceAll("_", " ") ??
											t("anime.unknownFormat")}{" "}
										· {work.year ?? t("anime.unknownYear")}
									</p>
									<p className="text-xs text-muted-foreground">
										{t(
											total === null
												? "anime.localAvailable"
												: "anime.localAvailableTotal",
											{ count: localCount, total },
										)}
									</p>
									{(work.availableUnwatchedEpisodes ?? 0) > 0 && (
										<p className="text-xs text-muted-foreground">
											{t("episodeViewing.availableUnwatched", {
												count: work.availableUnwatchedEpisodes ?? 0,
											})}
										</p>
									)}
									{work.viewing && (
										<ViewingBadge
											viewing={work.viewing}
											episodeCount={work.episodeCount}
											airedEpisodeCount={aired}
										/>
									)}
									{work.viewingAvailability === "unsupported" && (
										<p className="text-xs text-muted-foreground">
											{t("metadataSource.unsupported")}
										</p>
									)}
									{viewingKnown && work.viewingAvailability === "untracked" && (
										<p className="text-xs text-muted-foreground">
											{t("trackingList.untracked")}
										</p>
									)}
								</div>
							</Link>
						</Tooltip>
						<PosterPlaybackActions
							work={work}
							detailHref={detailHref}
							libraryPath={`/${librarySearch}`}
						/>
						<span id={descriptionId} className="sr-only">
							{description}
						</span>
					</li>
				);
			})}
		</ul>
	);
}

function PosterPlaybackActions({
	work,
	detailHref,
	libraryPath,
}: {
	work: AnimeLibraryResponse["items"][number];
	detailHref: string;
	libraryPath: string;
}) {
	const { t } = useTranslation();
	const resume = work.resumePlayback;
	const next =
		work.nextPlayback?.episodeId === resume?.episodeId
			? null
			: work.nextPlayback;
	if (!resume && !next) return null;

	const movie = work.format === "MOVIE";
	const movieLabel = t("anime.movie");
	const nextEpisodeLabel =
		next && t("anime.playEpisodeCompact", { episode: next.episodeNumber });
	const playLabel =
		next &&
		(movie
			? t("anime.playMovie")
			: t("anime.playEpisode", { episode: next.episodeNumber }));
	let playHref = null;
	if (next) {
		playHref =
			next.versionCount === 1 && next.fileId && next.sourceVersion
				? animePlayerPath(
						next.fileId,
						work.id,
						next.episodeId,
						libraryPath,
						next.sourceVersion,
					)
				: `${detailHref}&play=next`;
	}
	let resumeLabel = null;
	if (resume) {
		const episodeLabel = resume.episodeNumber
			? t("anime.playEpisodeCompact", { episode: resume.episodeNumber })
			: resume.episodeLabel;
		resumeLabel = t("anime.resumeFrom", {
			position: formatPosition(resume.positionMs),
			episode: movie ? movieLabel : episodeLabel,
		});
	}
	return (
		<div className="pointer-events-none absolute inset-x-2 top-2 z-10 flex flex-wrap justify-end gap-1 [&>a]:pointer-events-auto">
			{resume && resumeLabel && (
				<Tooltip content={resumeLabel}>
					<Link
						to={animePlayerPath(
							resume.fileId,
							work.id,
							resume.episodeId,
							libraryPath,
							resume.sourceVersion,
						)}
						state={{ autoPlay: true }}
						aria-label={`${resumeLabel}: ${work.displayTitle}`}
						className={buttonStyles("outline", labeledPosterAction)}
					>
						<Play className="size-3 fill-current" aria-hidden="true" />
						{t("anime.resume")}
					</Link>
				</Tooltip>
			)}
			{next && playHref && playLabel && (
				<Tooltip content={playLabel}>
					<Link
						to={playHref}
						aria-label={`${playLabel}: ${work.displayTitle}`}
						className={buttonStyles(
							"outline",
							resume ? labeledPosterAction : posterAction,
							resume ? "default" : "icon",
						)}
					>
						<Play
							className={resume ? "size-3 fill-current" : "size-4 fill-current"}
							aria-hidden="true"
						/>
						{resume && (movie ? movieLabel : nextEpisodeLabel)}
					</Link>
				</Tooltip>
			)}
		</div>
	);
}

function formatPosition(positionMs: number) {
	const seconds = Math.floor(positionMs / 1000);
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

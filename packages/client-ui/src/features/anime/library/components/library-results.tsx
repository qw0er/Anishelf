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

const frostedPosterAction =
	"rounded-full border-0 bg-white/92 text-[#111113] shadow-md backdrop-blur-md hover:bg-white hover:text-[#111113]";
const labeledPosterAction = `${frostedPosterAction} h-7 gap-1 px-2.5 text-xs font-semibold`;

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
				const watchedCount = work.viewing?.progress ?? 0;
				const progressPct =
					total !== null && total > 0 && watchedCount > 0
						? Math.min(100, Math.round((watchedCount / total) * 100))
						: 0;
				const showPartialProgress = progressPct > 0 && progressPct < 100;
				const unwatchedLocal = work.availableUnwatchedEpisodes ?? 0;
				const isCompleted = work.viewing?.status === "completed";
				const isWatching =
					work.viewing?.status === "watching" ||
					work.viewing?.status === "rewatching";
				return (
					<li key={work.id} className="group/card relative min-w-0">
						<div className="relative">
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
										<div
											aria-hidden="true"
											className="pointer-events-none absolute inset-x-0 bottom-0 h-20"
											style={{
												background:
													"linear-gradient(transparent, rgba(10, 10, 12, 0.78))",
											}}
										/>
										{unwatchedLocal > 0 && work.format !== "MOVIE" && (
											<span
												aria-hidden="true"
												className="pointer-events-none absolute top-2 left-2 rounded-full bg-black/70 px-2 py-0.5 text-xs font-semibold text-white tabular-nums backdrop-blur-md"
											>
												+{unwatchedLocal}
											</span>
										)}
										<span
											aria-hidden="true"
											className="pointer-events-none absolute bottom-2.5 left-2.5 text-xs font-semibold text-white/95 tabular-nums drop-shadow"
										>
											{work.format === "MOVIE"
												? t("anime.movie")
												: work.viewing && total !== null
													? `${watchedCount}/${total}`
													: total !== null
														? `${localCount}/${total}`
														: String(localCount)}
										</span>
										{showPartialProgress && (
											<div
												aria-hidden="true"
												className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-white/25"
											>
												<div
													className="h-full bg-primary"
													style={{ width: `${progressPct}%` }}
												/>
											</div>
										)}
									</div>
									<div className="poster-caption">
										<h2
											className="line-clamp-2 min-h-10 text-sm leading-5 font-semibold wrap-anywhere"
											title={work.displayTitle}
										>
											{work.displayTitle}
										</h2>
										<div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
											<p className="truncate tabular-nums">
												{work.format?.replaceAll("_", " ") ??
													t("anime.unknownFormat")}{" "}
												· {work.year ?? t("anime.unknownYear")}
											</p>
											{isWatching && (
												<span
													aria-hidden="true"
													className="size-1.5 shrink-0 rounded-full bg-primary"
												/>
											)}
											{isCompleted && (
												<span
													aria-hidden="true"
													className="shrink-0 text-[11px] font-semibold leading-none text-muted-foreground"
												>
													✓
												</span>
											)}
										</div>
										<p className="text-xs text-muted-foreground tabular-nums">
											{t(
												total === null
													? "anime.localAvailable"
													: "anime.localAvailableTotal",
												{ count: localCount, total },
											)}
										</p>
										{unwatchedLocal > 0 && (
											<p className="sr-only">
												{t("episodeViewing.availableUnwatched", {
													count: unwatchedLocal,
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
										{viewingKnown &&
											work.viewingAvailability === "untracked" && (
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
						</div>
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
		<div className="pointer-events-none absolute top-2 right-2 z-10 flex flex-wrap justify-end gap-1 [&>a]:pointer-events-auto">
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
						className={buttonStyles(
							"outline",
							`${labeledPosterAction} poster-quick-play`,
						)}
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
							resume
								? `${labeledPosterAction} poster-quick-play`
								: `${frostedPosterAction} size-8 p-0`,
							resume ? "sm" : "icon",
						)}
					>
						<Play
							className={
								resume ? "size-3 fill-current" : "size-3.5 fill-current"
							}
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

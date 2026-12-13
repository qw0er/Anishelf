import { workKey } from "@anishelf/contracts/references";
import { Copy, ExternalLink, Play } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Link, useHref } from "react-router";
import { getClientRuntime } from "../../../../shared/api/connection.js";
import type { AnimeLibraryResponse } from "../../../../shared/api/contracts.js";
import { Artwork } from "../../../../shared/components/artwork.js";
import { DropdownMenuItem } from "../../../../shared/components/ui/dropdown-menu.js";
import {
	RowActionsMenu,
	RowActionsTrigger,
	RowMenuTarget,
} from "../../../../shared/components/ui/row-actions-menu.js";
import { toast } from "../../../../shared/components/ui/toast.js";
import { Tooltip } from "../../../../shared/components/ui/tooltip.js";
import { animePlayerPath } from "../../../../shared/navigation.js";
import { sentenceViewingProgress } from "../../tracking/public.js";

const posterActionBase =
	"inline-flex size-7 items-center justify-center gap-1 rounded-full text-xs font-semibold shadow-md backdrop-blur-md transition-colors focus-visible:outline-2 focus-visible:outline-ring sm:size-auto sm:bg-white/92 sm:px-2.5 sm:py-1 sm:text-[#111113] sm:shadow-lg sm:hover:bg-white";

export function LibraryResults({
	items,
	librarySearch,
	viewingKnown = false,
	showWebLinks = true,
}: {
	items: AnimeLibraryResponse["items"];
	librarySearch: string;
	viewingKnown?: boolean;
	showWebLinks?: boolean;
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
				const unwatchedLocal = work.availableUnwatchedEpisodes ?? 0;
				const description = [
					viewingDescription,
					localDescription,
					unwatchedLocal > 0
						? t("episodeViewing.availableUnwatched", {
								count: unwatchedLocal,
							})
						: "",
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
				const isCompleted = work.viewing?.status === "completed";
				const isWatching =
					work.viewing?.status === "watching" ||
					work.viewing?.status === "rewatching";
				const formatLabel =
					work.format?.replaceAll("_", " ") ?? t("anime.unknownFormat");
				const yearLabel = work.year ?? t("anime.unknownYear");
				const localSummary =
					total !== null ? `${localCount}/${total}` : String(localCount);
				const statusLabel = work.viewing
					? t(`trackingList.statuses.${work.viewing.status}`)
					: undefined;
				return (
					<RowMenuTarget
						key={work.id}
						className="poster-card group/card relative min-w-0"
					>
						<div className="relative">
							<Tooltip content={description}>
								<Link
									id={`work-${work.id}`}
									className="block rounded-xl outline-offset-4 focus-visible:outline-[3px] focus-visible:outline-ring"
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
													"linear-gradient(transparent, rgba(10, 10, 12, 0.82))",
											}}
										/>
										{unwatchedLocal > 0 && work.format !== "MOVIE" && (
											<span
												aria-hidden="true"
												className="pointer-events-none absolute top-2 left-2 rounded-full bg-black/72 px-2 py-0.5 text-xs font-semibold text-white tabular-nums backdrop-blur-md"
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
													: localSummary}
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
								</Link>
							</Tooltip>
							<PosterActions
								work={work}
								detailHref={detailHref}
								libraryPath={`/${librarySearch}`}
								showWebLinks={showWebLinks}
							/>
						</div>
						<Link to={detailHref} tabIndex={-1} className="poster-caption">
							<h2
								className="line-clamp-2 text-sm leading-snug font-semibold wrap-anywhere decoration-1 underline-offset-2 group-hover/card:underline"
								title={work.displayTitle}
							>
								{work.displayTitle}
							</h2>
							<div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
								<span className="truncate tabular-nums">
									{formatLabel} · {yearLabel} · {localSummary}
								</span>
								{isWatching ? (
									<span
										aria-hidden="true"
										title={statusLabel}
										className="size-2 shrink-0 rounded-full bg-primary"
									/>
								) : isCompleted ? (
									<span
										aria-hidden="true"
										title={statusLabel}
										className="shrink-0 text-[11px] font-semibold leading-none text-muted-foreground"
									>
										✓
									</span>
								) : work.viewing ? (
									<span
										aria-hidden="true"
										title={statusLabel}
										className="size-2 shrink-0 rounded-full bg-border-strong"
									/>
								) : null}
							</div>
						</Link>
						<span id={descriptionId} className="sr-only">
							{description}
						</span>
					</RowMenuTarget>
				);
			})}
		</ul>
	);
}

function PosterActions({
	work,
	detailHref,
	libraryPath,
	showWebLinks,
}: {
	work: AnimeLibraryResponse["items"][number];
	detailHref: string;
	libraryPath: string;
	showWebLinks: boolean;
}) {
	const { t } = useTranslation();
	const browserHref = useHref(detailHref);
	const playback = posterPlayback(work, detailHref, libraryPath, t);
	async function copyWorkLink() {
		try {
			const { platform } = getClientRuntime();
			const url = new URL(browserHref, window.location.href);
			url.searchParams.delete("library");
			await platform.copyText(url.href);
			toast.add({ type: "success", title: t("anime.workLinkCopied") });
		} catch {
			console.debug("library.work_link_copy_failed", { workId: work.id });
			toast.add({ type: "error", title: t("anime.workLinkCopyFailed") });
		}
	}
	return (
		<>
			<div className="absolute top-2 right-2 z-10">
				<RowActionsMenu
					trigger={
						<RowActionsTrigger
							className="size-9 rounded-full bg-black/72 text-white hover:bg-black/85 hover:text-white sm:opacity-0 sm:group-hover/card:opacity-100 sm:group-focus-within/card:opacity-100 pointer-coarse:size-11 pointer-coarse:sm:opacity-100"
							label={t("anime.workActions", { title: work.displayTitle })}
						/>
					}
				>
					<DropdownMenuItem render={<Link to={detailHref} />}>
						{t("anime.openWork")}
					</DropdownMenuItem>
					{showWebLinks && (
						<DropdownMenuItem
							render={
								<Link
									to={detailHref}
									target="_blank"
									rel="noopener noreferrer"
								/>
							}
						>
							<ExternalLink size={16} aria-hidden="true" />
							{t("actions.openInNewTab")}
						</DropdownMenuItem>
					)}
					{playback && (
						<DropdownMenuItem
							render={<Link to={playback.href} state={playback.state} />}
						>
							<Play size={16} className="fill-current" aria-hidden="true" />
							{playback.label}
						</DropdownMenuItem>
					)}
					{showWebLinks && (
						<DropdownMenuItem onClick={() => void copyWorkLink()}>
							<Copy size={16} aria-hidden="true" />
							{t("anime.copyWorkLink")}
						</DropdownMenuItem>
					)}
				</RowActionsMenu>
			</div>
			{playback && (
				<div className="pointer-events-none absolute right-2.5 bottom-2.5 z-10 [&>a]:pointer-events-auto">
					<Tooltip content={playback.label}>
						<Link
							to={playback.href}
							state={playback.state}
							aria-label={`${playback.label}: ${work.displayTitle}`}
							className={`${playback.className} ${posterActionBase}`}
						>
							<Play className="size-3 fill-current" aria-hidden="true" />
							<span className="hidden sm:inline">{playback.compactLabel}</span>
						</Link>
					</Tooltip>
				</div>
			)}
		</>
	);
}

function posterPlayback(
	work: AnimeLibraryResponse["items"][number],
	detailHref: string,
	libraryPath: string,
	t: ReturnType<typeof useTranslation>["t"],
) {
	const resume = work.resumePlayback;
	const next = work.nextPlayback;
	if (!resume && !next) return null;

	const movie = work.format === "MOVIE";
	const movieLabel = t("anime.movie");
	if (resume) {
		const episodeCompact = resume.episodeNumber
			? t("anime.playEpisodeCompact", { episode: resume.episodeNumber })
			: resume.episodeLabel;
		const resumeLabel = t("anime.resumeFrom", {
			position: formatPosition(resume.positionMs),
			episode: movie ? movieLabel : episodeCompact,
		});
		const resumeHref = animePlayerPath(
			resume.fileId,
			work.id,
			resume.episodeId,
			libraryPath,
			resume.sourceVersion,
		);
		return {
			href: resumeHref,
			label: resumeLabel,
			compactLabel: movie ? t("anime.resume") : episodeCompact,
			state: { autoPlay: true },
			className: "poster-quick-play bg-white/94 text-[#111113]",
		};
	}

	if (!next) return null;
	const playLabel = movie
		? t("anime.playMovie")
		: t("anime.playEpisode", { episode: next.episodeNumber });
	const playHref =
		next.versionCount === 1 && next.fileId && next.sourceVersion
			? animePlayerPath(
					next.fileId,
					work.id,
					next.episodeId,
					libraryPath,
					next.sourceVersion,
				)
			: `${detailHref}&play=next`;
	return {
		href: playHref,
		label: playLabel,
		compactLabel: t("anime.play"),
		className: "poster-hover-play bg-black/72 text-white",
	};
}

function formatPosition(positionMs: number) {
	const seconds = Math.floor(positionMs / 1000);
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

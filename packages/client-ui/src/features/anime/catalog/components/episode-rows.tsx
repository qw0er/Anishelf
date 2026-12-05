import { Check, Play } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import {
	Button,
	buttonStyles,
} from "../../../../shared/components/ui/button.js";
import { episodeViewing } from "../../tracking/public.js";
import type { Episode } from "../detail-format.js";
import type {
	AnimeEpisodeActionSlot,
	AnimeResourceActionSlot,
	AnimeWorkDownloadSlot,
} from "../resource-actions.js";
import { missingRegularEpisodes } from "../resource-actions.js";
import type { LocalWorkDetailController } from "../use-local-work-detail.js";
import { AssociationCorrectionMenuItem } from "./association-correction-menu-item.js";

const episodeKinds = ["regular", "special", "movie"] as const;
type EpisodeKind = (typeof episodeKinds)[number];

export function EpisodeRows({
	episodes,
	workKey,
	workTitle,
	trackingProgress,
	nextEpisodeId,
	controller,
	renderResourceActions,
	renderEpisodeAction,
	renderWorkDownload,
	header,
	banner,
}: {
	episodes: readonly Episode[];
	workKey: string;
	workTitle?: string;
	trackingProgress: number | null;
	nextEpisodeId?: string | null;
	controller?: Pick<LocalWorkDetailController, "playPath" | "selectEpisode">;
	renderResourceActions?: AnimeResourceActionSlot;
	renderEpisodeAction?: AnimeEpisodeActionSlot;
	renderWorkDownload?: AnimeWorkDownloadSlot;
	header?: ReactNode;
	banner?: ReactNode;
}) {
	const { t } = useTranslation();
	const groups = episodeKinds
		.map((kind) => ({
			kind,
			items: episodes.filter((episode) => episode.kind === kind),
		}))
		.filter((group) => group.items.length > 0);
	const defaultKind: EpisodeKind = groups[0]?.kind ?? "regular";
	const [selectedKind, setSelectedKind] = useState<EpisodeKind>(defaultKind);
	const activeGroup =
		groups.find((group) => group.kind === selectedKind) ?? groups[0];
	const visibleEpisodes = activeGroup?.items ?? [];
	const workDownload = renderWorkDownload?.({
		workKey,
		...(workTitle ? { workTitle } : {}),
		missing: missingRegularEpisodes(episodes),
	});

	return (
		<section className="overflow-hidden rounded-2xl border bg-card shadow-surface">
			{(header || workDownload || groups.length > 1) && (
				<div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3.5 sm:px-5">
					<div className="flex min-w-0 flex-wrap items-center gap-1.5">
						{header}
					</div>
					<div className="ml-auto flex flex-wrap items-center gap-2">
						{groups.length > 1 && (
							<div className="segmented-control" role="tablist">
								{groups.map(({ kind, items }) => {
									const active = activeGroup?.kind === kind;
									return (
										<button
											key={kind}
											type="button"
											role="tab"
											aria-selected={active}
											onClick={() => setSelectedKind(kind)}
											className={`segmented-item cursor-pointer ${active ? "segmented-item-active" : ""}`}
										>
											{t(`anime.${kind}`)} ({items.length})
										</button>
									);
								})}
							</div>
						)}
						{workDownload}
					</div>
				</div>
			)}
			{banner}
			{visibleEpisodes.length === 0 ? (
				<p className="p-5 text-sm text-muted-foreground">
					{t("anime.noAiredEpisodes")}
				</p>
			) : (
				<ul className="divide-y">
					{visibleEpisodes.map((episode) => {
						const usable = episode.versions.filter(
							(version) => version.available,
						);
						const watched =
							trackingProgress !== null &&
							episodeViewing(episode, trackingProgress) === "watched";
						const isNext = nextEpisodeId === episode.id;
						const playVariant = isNext ? "accent-soft" : "secondary";
						return (
							<li
								id={`episode-${episode.id}`}
								key={episode.id}
								className={`flex min-w-0 items-center justify-between gap-3 px-4 py-3 transition-colors sm:px-5 ${isNext ? "bg-nav-active shadow-[inset_2.5px_0_0_var(--primary)]" : ""}`}
							>
								<div className="flex min-w-0 flex-1 items-center gap-3">
									<span
										aria-hidden="true"
										className={`flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold tabular-nums ${
											isNext
												? "bg-ink text-ink-foreground"
												: "bg-secondary text-muted-foreground"
										}`}
									>
										{watched ? <Check size={14} /> : episode.number}
									</span>
									<div className="min-w-0 flex-1">
										<div className="flex flex-wrap items-center gap-2">
											<h4
												title={episode.label}
												className={`truncate text-sm font-semibold ${watched ? "opacity-60" : ""}`}
											>
												{episode.label}
											</h4>
											{isNext && (
												<span className="text-xs font-semibold text-primary">
													{t("anime.nextUp")}
												</span>
											)}
											{usable.length > 1 && (
												<span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
													{t("anime.versionCount", { count: usable.length })}
												</span>
											)}
										</div>
									</div>
								</div>
								<div className="flex shrink-0 items-center gap-1.5">
									{usable.length === 0 &&
										episode.kind === "regular" &&
										/^[1-9][0-9]*$/.test(episode.number) &&
										renderEpisodeAction?.({
											workKey,
											...(workTitle ? { workTitle } : {}),
											episode: Number(episode.number),
										})}
									{usable.length === 0 &&
										(!renderEpisodeAction ||
											episode.kind !== "regular" ||
											!/^[1-9][0-9]*$/.test(episode.number)) && (
											<span className="episode-primary-action inline-flex min-w-0 items-center justify-center px-3 text-xs text-muted-foreground">
												{t("anime.unavailable")}
											</span>
										)}
									{/* Keep Play button trailing after the More menu per user preference. */}
									{usable.length === 1 && usable[0] && controller ? (
										<div className="flex shrink-0 items-center gap-1">
											{renderResourceActions?.(
												usable[0],
												<AssociationCorrectionMenuItem
													reviewId={usable[0].reviewId}
												/>,
											)}
											<Link
												className={buttonStyles(
													playVariant,
													"episode-primary-action min-w-0 justify-center px-3",
													"sm",
												)}
												to={controller.playPath(usable[0], episode)}
												aria-label={`${t("anime.play")}: ${episode.label}`}
											>
												<Play
													size={14}
													className="fill-current"
													aria-hidden="true"
												/>
												{t("anime.play")}
											</Link>
										</div>
									) : usable.length > 0 ? (
										<Button
											variant={playVariant}
											size="sm"
											className="episode-primary-action min-w-0 justify-center px-3"
											disabled={!controller}
											onClick={() => controller?.selectEpisode(episode.id)}
											aria-label={`${t("anime.play")}: ${episode.label}`}
										>
											<Play
												size={14}
												className="fill-current"
												aria-hidden="true"
											/>
											{t("anime.play")}
										</Button>
									) : null}
								</div>
							</li>
						);
					})}
				</ul>
			)}
		</section>
	);
}

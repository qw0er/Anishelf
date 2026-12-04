import { Check, Play } from "lucide-react";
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
} from "../resource-actions.js";
import type { LocalWorkDetailController } from "../use-local-work-detail.js";
import { AssociationCorrectionMenuItem } from "./association-correction-menu-item.js";

export function EpisodeRows({
	episodes,
	workKey,
	trackingProgress,
	nextEpisodeId,
	controller,
	renderResourceActions,
	renderEpisodeAction,
}: {
	episodes: readonly Episode[];
	workKey: string;
	trackingProgress: number | null;
	nextEpisodeId?: string | null;
	controller?: Pick<LocalWorkDetailController, "playPath" | "selectEpisode">;
	renderResourceActions?: AnimeResourceActionSlot;
	renderEpisodeAction?: AnimeEpisodeActionSlot;
}) {
	const { t } = useTranslation();
	return (
		<>
			{episodes.length === 0 && (
				<p className="surface-panel text-sm text-muted-foreground">
					{t("anime.noAiredEpisodes")}
				</p>
			)}
			{(["regular", "special", "movie"] as const).map((kind) => {
				const group = episodes.filter((episode) => episode.kind === kind);
				return group.length ? (
					<section key={kind} className="space-y-2.5">
						<h3 className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
							{t(`anime.${kind}`)}
						</h3>
						<ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-surface">
							{group.map((episode) => {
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
										className={`flex min-w-0 items-center justify-between gap-3 px-4 py-3 transition-colors ${isNext ? "bg-nav-active shadow-[inset_2.5px_0_0_var(--primary)]" : ""}`}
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
												<h4
													title={episode.label}
													className={`truncate text-sm font-medium ${watched ? "opacity-60" : ""}`}
												>
													{episode.label}
												</h4>
											</div>
										</div>
										<div className="flex shrink-0 items-center gap-1.5">
											{usable.length === 0 &&
												episode.kind === "regular" &&
												/^[1-9][0-9]*$/.test(episode.number) &&
												renderEpisodeAction?.({
													workKey,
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
														<Play size={14} aria-hidden="true" />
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
													<Play size={14} aria-hidden="true" />
													{t("anime.play")}
												</Button>
											) : null}
										</div>
									</li>
								);
							})}
						</ul>
					</section>
				) : null;
			})}
		</>
	);
}

import { useQuery } from "@tanstack/react-query";
import { Check, Play } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import {
	Button,
	buttonStyles,
} from "../../../../shared/components/ui/button.js";
import { DropdownMenuItem } from "../../../../shared/components/ui/dropdown-menu.js";
import {
	RowActionsMenu,
	RowMenuTarget,
} from "../../../../shared/components/ui/row-actions-menu.js";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "../../../../shared/components/ui/tabs.js";
import { episodesQuery } from "../../metadata/public.js";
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
	metadataId,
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
	metadataId: string;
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
	const catalog = useQuery({
		...episodesQuery(metadataId),
		enabled: episodes.some((episode) => episode.kind === "regular"),
	});
	const titles = new Map(
		catalog.data?.data.items.map((item) => [String(item.number), item.title]),
	);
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

	const episodeList = (
		<ul className="divide-y">
			{visibleEpisodes.map((episode) => {
				const title =
					episode.kind === "regular" ? titles.get(episode.number) : null;
				const numbered = t("player.episodeTitle", { number: episode.number });
				const generated =
					episode.label === `Episode ${episode.number}` ||
					episode.label === numbered;
				const label =
					title && generated ? `${numbered} · ${title}` : episode.label;
				const usable = episode.versions.filter((version) => version.available);
				const watched =
					trackingProgress !== null &&
					episodeViewing(episode, trackingProgress) === "watched";
				const isNext = nextEpisodeId === episode.id;
				const playVariant = isNext ? "accent-soft" : "secondary";
				const canDownload =
					usable.length === 0 &&
					episode.kind === "regular" &&
					/^[1-9][0-9]*$/.test(episode.number) &&
					Boolean(renderEpisodeAction);
				const hasMenu =
					canDownload ||
					Boolean(
						controller &&
							(usable.length > 1 ||
								(usable.length === 1 && renderResourceActions)),
					);
				return (
					<RowMenuTarget
						key={episode.id}
						enabled={hasMenu}
						id={`episode-${episode.id}`}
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
								<div className="flex min-w-0 items-center gap-2">
									<h4
										title={label}
										className={`truncate text-sm font-semibold ${watched ? "opacity-60" : ""}`}
									>
										{label}
									</h4>
									{isNext && (
										<span className="shrink-0 text-xs font-semibold text-primary">
											{t("anime.nextUp")}
										</span>
									)}
									{usable.length > 1 && (
										<span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
											{t("anime.versionCount", { count: usable.length })}
										</span>
									)}
								</div>
							</div>
						</div>
						<div className="flex shrink-0 items-center gap-1.5">
							{canDownload &&
								renderEpisodeAction?.({
									workKey,
									...(workTitle ? { workTitle } : {}),
									episode: Number(episode.number),
								})}
							{usable.length === 0 && !canDownload && (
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
										aria-label={`${t("anime.play")}: ${label}`}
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
								<>
									{controller && (
										<RowActionsMenu>
											<DropdownMenuItem
												onClick={() => controller.selectEpisode(episode.id)}
											>
												<Play
													size={16}
													className="fill-current"
													aria-hidden="true"
												/>
												{t("anime.chooseVersion")}
											</DropdownMenuItem>
										</RowActionsMenu>
									)}
									<Button
										variant={playVariant}
										size="sm"
										className="episode-primary-action min-w-0 justify-center px-3"
										disabled={!controller}
										onClick={() => controller?.selectEpisode(episode.id)}
										aria-label={`${t("anime.play")}: ${label}`}
									>
										<Play
											size={14}
											className="fill-current"
											aria-hidden="true"
										/>
										{t("anime.play")}
									</Button>
								</>
							) : null}
						</div>
					</RowMenuTarget>
				);
			})}
		</ul>
	);

	return (
		<Tabs
			render={<section />}
			value={activeGroup?.kind ?? defaultKind}
			onValueChange={(value) => {
				const group = groups.find(({ kind }) => kind === value);
				if (group) setSelectedKind(group.kind);
			}}
			className="overflow-hidden rounded-2xl border bg-card shadow-surface"
		>
			{(header || workDownload || groups.length > 1) && (
				<div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3.5 sm:px-5">
					<div className="flex min-w-0 flex-wrap items-center gap-1.5">
						{header}
					</div>
					<div className="ml-auto flex flex-wrap items-center gap-2">
						{groups.length > 1 && (
							<TabsList aria-label={t("anime.episodes")}>
								{groups.map(({ kind, items }) => (
									<TabsTrigger key={kind} value={kind}>
										{t(`anime.${kind}`)} ({items.length})
									</TabsTrigger>
								))}
							</TabsList>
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
			) : groups.length === 1 ? (
				episodeList
			) : (
				groups.map(({ kind }) => (
					<TabsContent key={kind} value={kind} keepMounted>
						{activeGroup?.kind === kind && episodeList}
					</TabsContent>
				))
			)}
		</Tabs>
	);
}

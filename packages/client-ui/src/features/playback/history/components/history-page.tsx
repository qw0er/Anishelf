import { useQuery } from "@tanstack/react-query";
import { Film, History, Library, Play } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { HistoryResponse } from "../../../../shared/api/contracts.js";
import { useQueryScope } from "../../../../shared/api/queries.js";
import { Artwork } from "../../../../shared/components/artwork.js";
import { EmptyState } from "../../../../shared/components/empty-state.js";
import {
	LoadFailure,
	queryLoadFailure,
} from "../../../../shared/components/load-failure.js";
import { PageHeader } from "../../../../shared/components/page-header.js";
import { buttonStyles } from "../../../../shared/components/ui/button.js";
import { Card, CardContent } from "../../../../shared/components/ui/card.js";
import { PaginationControls } from "../../../../shared/components/ui/pagination-controls.js";
import { Progress } from "../../../../shared/components/ui/progress.js";
import { RefreshButton } from "../../../../shared/components/ui/refresh-button.js";
import { Skeleton } from "../../../../shared/components/ui/skeleton.js";
import { Tooltip } from "../../../../shared/components/ui/tooltip.js";
import { useRefreshError } from "../../../../shared/hooks/use-refresh-error.js";
import { animePlayerPath, filePath } from "../../../../shared/navigation.js";
import { historyQuery } from "../queries.js";

function timestamp(ms: number): string {
	const seconds = Math.floor(ms / 1000);
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function isCompletedPlayback(
	positionMs: number,
	durationMs: number | null,
): boolean {
	return (
		durationMs !== null && durationMs > 0 && positionMs >= durationMs * 0.98
	);
}

type HistoryItem = HistoryResponse["items"][number];
type HistoryGroupKey = "today" | "yesterday" | "earlier";

function groupHistoryItems(
	items: readonly HistoryItem[],
): { key: HistoryGroupKey; items: HistoryItem[] }[] {
	const now = new Date();
	const startOfToday = new Date(
		now.getFullYear(),
		now.getMonth(),
		now.getDate(),
	).getTime();
	const startOfYesterday = startOfToday - 86_400_000;
	const buckets: Record<HistoryGroupKey, HistoryItem[]> = {
		today: [],
		yesterday: [],
		earlier: [],
	};
	for (const item of items) {
		const viewedAt = item.progress.lastViewedAtMs;
		if (viewedAt !== null && viewedAt >= startOfToday) {
			buckets.today.push(item);
		} else if (viewedAt !== null && viewedAt >= startOfYesterday) {
			buckets.yesterday.push(item);
		} else {
			buckets.earlier.push(item);
		}
	}
	return (["today", "yesterday", "earlier"] as const)
		.filter((key) => buckets[key].length > 0)
		.map((key) => ({ key, items: buckets[key] }));
}

export default function HistoryPage({
	loadRecovery,
}: {
	loadRecovery?: ReactNode;
}) {
	const scope = useQueryScope();
	return (
		<HistoryInventory key={scope} scope={scope} loadRecovery={loadRecovery} />
	);
}

function HistoryInventory({
	scope,
	loadRecovery,
}: {
	scope: string;
	loadRecovery?: ReactNode;
}) {
	const { t, i18n } = useTranslation();
	const [previousCursors, setPreviousCursors] = useState<string[]>([]);
	const panel = useRef<HTMLDivElement>(null);
	const cursor = previousCursors.at(-1) ?? "";
	const page = previousCursors.length + 1;
	const query = useQuery(historyQuery(scope, cursor));
	useRefreshError(
		"playback-history",
		query.data ? query.error : null,
		query.errorUpdatedAt,
		() => void query.refetch(),
	);
	const history = query.data;
	const failure = queryLoadFailure(query);
	const initialState = failure ? (
		<LoadFailure message={t("errors.historyLoad")} {...failure}>
			{loadRecovery}
		</LoadFailure>
	) : (
		<div
			role="status"
			aria-label={t("loading.pageLabel")}
			className="space-y-3"
		>
			<Skeleton className="h-14 w-full rounded-xl" />
			<Skeleton className="h-14 w-full rounded-xl" />
		</div>
	);
	const groups = history ? groupHistoryItems(history.items) : [];
	return (
		<section className="stack-page" aria-labelledby="history-title">
			<PageHeader
				id="history-title"
				title={t("history.title")}
				description={t("history.description")}
				actions={
					<RefreshButton
						label={t("history.refresh")}
						busy={query.isFetching}
						onClick={() => void query.refetch()}
					/>
				}
			/>
			<Card ref={panel}>
				<CardContent className="space-y-5">
					{!history ? (
						initialState
					) : history.availability === "unknown" ||
						history.items.length === 0 ? (
						<EmptyState
							embedded
							icon={<History size={24} />}
							title={t(
								history.availability === "unknown"
									? "history.unknown"
									: "history.empty",
							)}
							actions={
								<Link className={buttonStyles("outline")} to="/">
									<Library size={16} aria-hidden="true" />
									{t("app.library")}
								</Link>
							}
						/>
					) : (
						<div className="space-y-5">
							{groups.map((group) => (
								<section key={group.key} className="space-y-2">
									<h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
										{t(`history.${group.key}`)}
									</h2>
									<ul className="divide-y">
										{group.items.map(({ file, progress, anime }) => {
											const completed =
												progress.completed ??
												isCompletedPlayback(
													progress.positionMs,
													progress.durationMs,
												);
											const showPartialProgress =
												progress.durationMs !== null &&
												progress.durationMs > 0 &&
												progress.positionMs > 0 &&
												!completed;
											const remainingMinutes =
												!completed &&
												progress.durationMs !== null &&
												progress.durationMs > progress.positionMs
													? Math.max(
															1,
															Math.round(
																(progress.durationMs - progress.positionMs) /
																	60_000,
															),
														)
													: null;
											const actionKey = completed
												? "history.rewatch"
												: progress.positionMs > 0
													? "history.resume"
													: "history.watch";
											const playHref = anime
												? animePlayerPath(
														file.id,
														anime.workId,
														anime.episodeId,
														"/history",
														file.sourceVersion,
													)
												: filePath(file.id, file.parentId);
											const titleText = anime ? anime.workTitle : file.name;
											return (
												<li
													key={file.id}
													className="flex items-center gap-3.5 px-3.5 py-3.5 transition-colors hover:bg-accent/40 sm:px-5"
												>
													<Link
														to={playHref}
														tabIndex={-1}
														aria-hidden="true"
														className="poster-artwork w-12 shrink-0 sm:w-14"
													>
														<Artwork
															url={anime?.coverUrl ?? null}
															title={titleText}
															fallback={<Film size={16} aria-hidden="true" />}
														/>
													</Link>
													<div className="min-w-0 flex-1 space-y-1.5">
														<div className="flex items-baseline justify-between gap-2">
															<Tooltip content={file.name}>
																<Link
																	className="block truncate text-sm font-semibold underline-offset-4 hover:underline"
																	to={
																		anime
																			? `/anime/${encodeURIComponent(anime.workId)}`
																			: playHref
																	}
																>
																	{titleText}
																</Link>
															</Tooltip>
															{progress.lastViewedAtMs !== null && (
																<time
																	className="shrink-0 text-xs text-muted-foreground tabular-nums"
																	dateTime={new Date(
																		progress.lastViewedAtMs,
																	).toISOString()}
																>
																	{new Date(
																		progress.lastViewedAtMs,
																	).toLocaleString(i18n.language)}
																</time>
															)}
														</div>
														<div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
															{anime && (
																<>
																	<span className="font-medium text-foreground/80">
																		{anime.label}
																	</span>
																	<span aria-hidden="true">·</span>
																</>
															)}
															<span>
																{t(
																	progress.durationMs === null
																		? "history.position"
																		: "history.duration",
																	{
																		position: timestamp(progress.positionMs),
																		duration: timestamp(
																			progress.durationMs ?? 0,
																		),
																	},
																)}
															</span>
															{completed ? (
																<>
																	<span aria-hidden="true">·</span>
																	<span>{t("history.watched")}</span>
																</>
															) : remainingMinutes !== null ? (
																<>
																	<span aria-hidden="true">·</span>
																	<span className="font-medium text-primary">
																		{t("history.remainingMinutes", {
																			minutes: remainingMinutes,
																		})}
																	</span>
																</>
															) : null}
														</div>
														{showPartialProgress && (
															<Progress
																className="block h-1 w-full max-w-md"
																aria-label={file.name}
																max={progress.durationMs ?? 1}
																value={progress.positionMs}
															/>
														)}
													</div>
													<Tooltip content={file.name}>
														<Link
															className={buttonStyles(
																completed ? "outline" : "accent-soft",
																"shrink-0 px-2.5 sm:px-3.5",
																"sm",
															)}
															to={playHref}
															aria-label={`${t(actionKey)}: ${file.name}`}
														>
															<Play
																size={14}
																className="fill-current"
																aria-hidden="true"
															/>
															<span className="hidden sm:inline">
																{t(actionKey)}
															</span>
														</Link>
													</Tooltip>
												</li>
											);
										})}
									</ul>
								</section>
							))}
						</div>
					)}
					{(page > 1 || history?.nextCursor) && (
						<PaginationControls
							page={page}
							fetching={query.isFetching}
							hasNextPage={!!history?.nextCursor}
							onPage={(nextPage) => {
								if (nextPage < page) {
									setPreviousCursors(previousCursors.slice(0, -1));
								} else if (history?.nextCursor) {
									setPreviousCursors([...previousCursors, history.nextCursor]);
								}
								panel.current?.scrollIntoView?.({ block: "start" });
							}}
							label={t("history.pagination")}
						/>
					)}
				</CardContent>
			</Card>
		</section>
	);
}

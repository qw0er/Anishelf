import { useQuery } from "@tanstack/react-query";
import { Film, History, Library, Play } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { HistoryResponse } from "../../../../shared/api/contracts.js";
import { useQueryScope } from "../../../../shared/api/queries.js";
import { EmptyState } from "../../../../shared/components/empty-state.js";
import {
	LoadFailure,
	queryLoadFailure,
} from "../../../../shared/components/load-failure.js";
import { PageHeader } from "../../../../shared/components/page-header.js";
import { buttonStyles } from "../../../../shared/components/ui/button.js";
import { Card, CardContent } from "../../../../shared/components/ui/card.js";
import { Progress } from "../../../../shared/components/ui/progress.js";
import { RefreshButton } from "../../../../shared/components/ui/refresh-button.js";
import { Skeleton } from "../../../../shared/components/ui/skeleton.js";
import { Tooltip } from "../../../../shared/components/ui/tooltip.js";
import { useRefreshError } from "../../../../shared/hooks/use-refresh-error.js";
import { filePath } from "../../../../shared/navigation.js";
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
	const { t, i18n } = useTranslation();
	const query = useQuery(historyQuery(useQueryScope()));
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
			{!history ? (
				<Card>
					<CardContent>{initialState}</CardContent>
				</Card>
			) : history.availability === "unknown" || history.items.length === 0 ? (
				<Card>
					<CardContent>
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
					</CardContent>
				</Card>
			) : (
				<div className="space-y-5">
					{groups.map((group) => (
						<section key={group.key} className="space-y-2">
							<h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
								{t(`history.${group.key}`)}
							</h2>
							<Card className="py-0">
								<CardContent className="px-0">
									<ul className="divide-y">
										{group.items.map(({ file, progress }) => {
											const completed = isCompletedPlayback(
												progress.positionMs,
												progress.durationMs,
											);
											const showPartialProgress =
												progress.durationMs !== null &&
												progress.durationMs > 0 &&
												progress.positionMs > 0 &&
												!completed;
											const actionKey = completed
												? "history.rewatch"
												: progress.positionMs > 0
													? "history.resume"
													: "history.watch";
											return (
												<li
													key={file.id}
													className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
												>
													<div className="flex min-w-0 flex-1 items-center gap-3.5">
														<span className="icon-well" aria-hidden="true">
															<Film size={17} />
														</span>
														<div className="min-w-0 flex-1 space-y-1.5">
															<div className="flex items-baseline justify-between gap-2">
																<Tooltip content={file.name}>
																	<Link
																		className="block truncate text-sm font-semibold underline-offset-4 hover:underline"
																		to={filePath(file.id, file.parentId)}
																	>
																		{file.name}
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
															<div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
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
																{completed && (
																	<>
																		<span aria-hidden="true">·</span>
																		<span>{t("history.watched")}</span>
																	</>
																)}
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
													</div>
													<Tooltip content={file.name}>
														<Link
															className={buttonStyles(
																completed ? "outline" : "accent-soft",
																"w-28 shrink-0",
																"sm",
															)}
															to={filePath(file.id, file.parentId)}
															aria-label={`${t(actionKey)}: ${file.name}`}
														>
															<Play size={14} aria-hidden="true" />
															{t(actionKey)}
														</Link>
													</Tooltip>
												</li>
											);
										})}
									</ul>
								</CardContent>
							</Card>
						</section>
					))}
				</div>
			)}
		</section>
	);
}

import {
	type UseQueryResult,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import {
	ChevronRight,
	FileStack,
	FileVideo,
	ShieldCheck,
	XCircle,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type {
	CatalogReviewItem,
	CatalogReviewResponse,
} from "../../../../shared/api/contracts.js";
import { EmptyState } from "../../../../shared/components/empty-state.js";
import {
	Button,
	buttonStyles,
} from "../../../../shared/components/ui/button.js";
import { LoadingState } from "../../../../shared/components/ui/loading-state.js";
import {
	calculateTotalPages,
	PaginationControls,
} from "../../../../shared/components/ui/pagination-controls.js";
import { Switch } from "../../../../shared/components/ui/switch.js";
import { toast } from "../../../../shared/components/ui/toast.js";
import { Tooltip } from "../../../../shared/components/ui/tooltip.js";
import { ErrorMessage } from "../../shared/components/error-message.js";
import { invalidateAnimeQueries } from "../../shared/query-keys.js";
import { decideReview } from "../api.js";
import { reportReviewFailure } from "../feedback.js";
import { DecisionBadge } from "./decision-badge.js";
import { ReviewGroupContext } from "./review-group-context.js";
export function ReviewList({
	decision,
	includeUnavailable,
	page,
	query,
	onPage,
	onIncludeUnavailable,
}: {
	decision: string;
	includeUnavailable: boolean;
	page: number;
	query: UseQueryResult<CatalogReviewResponse>;
	onPage(page: number): void;
	onIncludeUnavailable(checked: boolean): void;
}) {
	const { t } = useTranslation();
	const client = useQueryClient();
	const hasRows = Boolean(
		query.data?.items.length || query.data?.groups?.length,
	);
	const availabilityParams: Record<string, string> = includeUnavailable
		? { includeUnavailable: "1" }
		: {};
	const quickReject = useMutation({
		mutationFn: (row: CatalogReviewItem) => {
			console.info("[Review] Quick rejection from list requested.", {
				id: row.id,
			});
			return decideReview(row.id, row.revision, "", false);
		},
		onSuccess: async (_result, row) => {
			toast.add({
				id: `review-operation:${row.id}`,
				type: "success",
				title: t("review.rejectionSaved"),
			});
			await invalidateAnimeQueries(client, "local");
		},
		onError: (error, row) => {
			reportReviewFailure(`review-operation:${row.id}`, error);
		},
	});
	return (
		<div className="surface-panel space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
				<nav
					aria-label={t("review.decision")}
					className="segmented-control w-full sm:w-auto"
				>
					{["pending", "confirmed", "rejected"].map((value) => (
						<Link
							key={value}
							to={`/review?${new URLSearchParams({ decision: value, ...(value === "pending" ? {} : availabilityParams) })}`}
							aria-current={decision === value ? "page" : undefined}
							className={`segmented-item touch-control flex-1 sm:flex-none ${decision === value ? "segmented-item-active" : ""}`}
						>
							{t(`review.${value}`)}
						</Link>
					))}
				</nav>
				{decision !== "pending" && (
					<div className="flex min-h-11 items-center gap-3 text-sm">
						<label htmlFor="review-include-unavailable">
							{t("review.includeUnavailable")}
						</label>
						<Switch
							id="review-include-unavailable"
							checked={includeUnavailable}
							onCheckedChange={onIncludeUnavailable}
						/>
					</div>
				)}
			</div>
			{query.isPending && !query.error && (
				<LoadingState label={t("anime.loading")} />
			)}
			{query.error && (
				<ErrorMessage error={query.error} retry={() => void query.refetch()} />
			)}
			{query.data && (
				<>
					{hasRows ? (
						<ul className="divide-y">
							{query.data.groups?.map((group) => (
								<li
									key={group.id}
									className="list-row flex flex-col sm:flex-row sm:items-center"
								>
									<div className="icon-well hidden size-10 sm:flex">
										<FileStack size={16} aria-hidden="true" />
									</div>
									<div className="min-w-0 flex-1 space-y-1.5">
										<DecisionBadge decision="pending" />
										<p className="text-sm font-semibold wrap-anywhere">
											{group.title}
										</p>
										<ReviewGroupContext group={group} />
									</div>
									<Link
										className={buttonStyles(
											"accent-soft",
											"shrink-0 self-start sm:self-center",
											"sm",
										)}
										to={`/review?${new URLSearchParams({ group: group.id, decision, page: String(page) })}`}
									>
										{t("review.group.inspect")}
										<ChevronRight className="size-4" aria-hidden="true" />
									</Link>
								</li>
							))}
							{query.data.items.map((row) => {
								const episodes = row.evidence.selectedEpisodes?.length
									? row.evidence.selectedEpisodes
									: row.evidence.rawEpisodes;
								const chips = Array.from(
									new Set([
										...episodes.map((ep) =>
											t("anime.playEpisodeCompact", { episode: ep }),
										),
										...row.evidence.seasons.map((season) => `S${season}`),
										...row.evidence.years,
									]),
								);
								const canQuickReject =
									row.decision === "pending" && row.associations.length === 0;
								const rejectingThis =
									quickReject.isPending && quickReject.variables?.id === row.id;
								return (
									<li
										key={row.id}
										className="list-row flex flex-col sm:flex-row sm:items-center"
									>
										<div className="icon-well hidden size-10 sm:flex">
											<FileVideo size={16} aria-hidden="true" />
										</div>
										<div className="min-w-0 flex-1 space-y-1.5">
											<div className="flex flex-wrap items-center gap-2">
												<DecisionBadge decision={row.decision} />
												{!row.available && (
													<span className="text-xs text-destructive">
														{t("anime.unavailable")}
													</span>
												)}
											</div>
											<p className="wrap-anywhere text-sm font-semibold leading-snug">
												{row.evidence.originalName}
											</p>
											{chips.length > 0 && (
												<div className="flex flex-wrap items-center gap-1.5">
													{chips.map((chip) => (
														<span
															key={chip}
															className="rounded-md bg-secondary px-1.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums"
														>
															{chip}
														</span>
													))}
												</div>
											)}
											{row.relativePath !== row.evidence.originalName && (
												<Tooltip content={row.relativePath} openOnClick>
													<button
														type="button"
														className="touch-control block max-w-full truncate rounded-md text-xs text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
														aria-label={row.relativePath}
													>
														{row.relativePath}
													</button>
												</Tooltip>
											)}
											{row.associations.length ? (
												<p className="text-xs wrap-anywhere text-muted-foreground">
													{row.associations
														.map((link) => `${link.workTitle} · ${link.label}`)
														.join(" / ")}
												</p>
											) : (
												<p className="text-xs wrap-anywhere text-muted-foreground">
													{row.proposals[0]?.candidate.work.displayTitle ??
														row.proposals[0]?.candidate.work.titles[0] ??
														t("review.noMatch")}
													{row.proposals.length > 0 &&
														` · ${t("review.suggestionCount", { count: row.proposals.length })}`}
												</p>
											)}
										</div>
										<div className="flex shrink-0 items-center gap-1.5 sm:self-center">
											{canQuickReject && (
												<Tooltip content={t("review.quickReject")}>
													<Button
														type="button"
														variant="ghost"
														size="sm"
														className="text-muted-foreground hover:bg-destructive-soft hover:text-destructive"
														disabled={quickReject.isPending}
														aria-busy={rejectingThis}
														aria-label={`${t("review.quickReject")}: ${row.evidence.originalName}`}
														onClick={() => quickReject.mutate(row)}
													>
														<XCircle className="size-3.5" aria-hidden="true" />
														<span className="hidden md:inline">
															{t("review.quickReject")}
														</span>
													</Button>
												</Tooltip>
											)}
											<Link
												className={buttonStyles(
													row.decision === "pending" ? "accent-soft" : "ghost",
													"shrink-0",
													"sm",
												)}
												to={`/review?${new URLSearchParams({ item: row.id, decision, page: String(page), ...availabilityParams })}`}
											>
												{t(
													row.decision === "confirmed"
														? "review.correct"
														: "review.inspect",
												)}
												<ChevronRight className="size-4" aria-hidden="true" />
											</Link>
										</div>
									</li>
								);
							})}
						</ul>
					) : !query.error ? (
						<EmptyState
							embedded
							icon={<ShieldCheck size={24} />}
							title={t("review.empty")}
							actions={
								page > 1 && (
									<Button
										variant="outline"
										onClick={() => {
											console.debug(
												"[Review] Returning to the first inventory page.",
												{ decision },
											);
											onPage(1);
										}}
									>
										{t("pagination.first")}
									</Button>
								)
							}
						/>
					) : null}
					{hasRows && (page > 1 || query.data.hasNextPage) && (
						<div className="border-t pt-4">
							<PaginationControls
								page={page}
								totalPages={calculateTotalPages(
									query.data.total,
									query.data.perPage,
								)}
								fetching={query.isFetching}
								hasNextPage={query.data.hasNextPage}
								onPage={onPage}
								label={t("anime.pagination")}
							/>
						</div>
					)}
				</>
			)}
		</div>
	);
}

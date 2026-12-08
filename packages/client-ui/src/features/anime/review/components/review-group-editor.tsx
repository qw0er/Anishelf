import {
	keepPreviousData,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import { ApiClientError } from "../../../../shared/api/client.js";
import { useQueryScope } from "../../../../shared/api/queries.js";
import {
	Button,
	buttonStyles,
} from "../../../../shared/components/ui/button.js";
import {
	calculateTotalPages,
	PaginationControls,
} from "../../../../shared/components/ui/pagination-controls.js";
import { toast } from "../../../../shared/components/ui/toast.js";
import { ErrorMessage } from "../../shared/components/error-message.js";
import { invalidateAnimeQueries } from "../../shared/query-keys.js";
import { reviewGroupQuery } from "../queries.js";
import { useReviewPreview } from "../use-review-preview.js";
import { useReviewWorkSelection } from "../use-review-work-selection.js";
import { GroupMappingForm } from "./group-mapping-form.js";
import { ReviewGroupContext } from "./review-group-context.js";
import { ReviewWorkSearch } from "./work-search.js";

function missingGroup(error: unknown) {
	return error instanceof ApiClientError && error.code === "CATALOG_NOT_FOUND";
}

export function ReviewGroupEditor({
	id,
	page,
	backUrl,
	itemUrl,
	onPage,
}: {
	id: string;
	page: number;
	backUrl: string;
	itemUrl(id: string): string;
	onPage(page: number): void;
}) {
	const { t } = useTranslation();
	const client = useQueryClient();
	const navigate = useNavigate();
	const scope = useQueryScope();
	const options = reviewGroupQuery(id, page, scope);
	const query = useQuery({ ...options, placeholderData: keepPreviousData });
	const data = query.data;
	const noticeId = `review-group-operation:${id}`;
	const [refreshRequired, setRefreshRequired] = useState(false);
	const previewRef = useRef<HTMLElement>(null);
	const mapping = useReviewPreview({
		noticeId,
		canReplace: false,
		onError: (error) => {
			if (
				missingGroup(error) ||
				(error instanceof ApiClientError && error.code === "CATALOG_CONFLICT")
			) {
				mapping.clearPreview();
				setRefreshRequired(true);
			}
		},
		onConfirmed: async (result) => {
			await invalidateAnimeQueries(client, "local");
			toast.add({
				id: noticeId,
				type: "success",
				title: t("review.group.saved", { count: result.reviewIds.length }),
			});
			const refreshed = client.getQueryState(options.queryKey);
			if (missingGroup(refreshed?.error))
				void navigate(backUrl, { replace: true });
			else if (refreshed?.data?.items.length === 0 && page > 1) onPage(1);
		},
	});
	const selection = useReviewWorkSelection({
		noticeId,
		onSelection: mapping.clearPreview,
	});
	const busy =
		selection.lookupPending ||
		mapping.previewPending ||
		mapping.confirmPending ||
		query.isPlaceholderData;
	const preview = mapping.preview;
	const previewStale = Boolean(
		preview?.rows.some(
			(row) =>
				!data?.items.some(
					(item) => item.id === row.reviewId && item.revision === row.revision,
				),
		),
	);
	const mustRefresh = refreshRequired || previewStale || mapping.replacement;
	const work = selection.details.data?.data;
	const previewId = preview?.id;
	useEffect(() => {
		if (previewId)
			previewRef.current?.scrollIntoView?.({
				behavior: "smooth",
				block: "start",
			});
	}, [previewId]);

	return (
		<div className="space-y-4">
			<header className="flex items-start gap-2.5">
				<Link
					to={backUrl}
					aria-label={t("review.back")}
					className={buttonStyles(
						"outline",
						"size-9 shrink-0 rounded-full p-0",
						"icon",
					)}
				>
					<ArrowLeft className="size-4" aria-hidden="true" />
				</Link>
				<div className="min-w-0 space-y-1">
					<h1 className="text-base font-bold wrap-anywhere sm:text-xl">
						{data?.group.title ?? t("review.title")}
					</h1>
					{data && <ReviewGroupContext group={data.group} />}
				</div>
			</header>
			{missingGroup(query.error) ? (
				<p role="status">{t("review.group.noLongerPending")}</p>
			) : (
				<>
					{query.error && (
						<ErrorMessage
							error={query.error}
							retry={() => void query.refetch()}
						/>
					)}
					{query.isPending && <p role="status">{t("anime.loading")}</p>}
					{data && (
						<>
							<section className="surface-panel space-y-4">
								<h2 className="section-title">{t("review.chooseWork")}</h2>
								{data.suggestedWork && (
									<div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
										<p className="min-w-0 wrap-anywhere">
											{t("review.group.suggestedWork", {
												title: data.suggestedWork.title,
											})}
										</p>
										<Button
											variant="outline"
											disabled={busy}
											onClick={() =>
												data.suggestedWork &&
												selection.selectWork(data.suggestedWork.reference)
											}
										>
											{t("review.select")}
										</Button>
									</div>
								)}
								<ReviewWorkSearch
									controller={selection}
									busy={busy}
									initialSearch={data.group.title}
								/>
								{selection.details.error && (
									<ErrorMessage
										error={selection.details.error}
										retry={() => void selection.details.refetch()}
									/>
								)}
								{selection.reference && selection.details.isPending && (
									<p role="status">{t("anime.loading")}</p>
								)}
								{work && (
									<p className="rounded-lg bg-muted/40 p-3 text-sm wrap-anywhere">
										{t("review.group.selectedWork", {
											title:
												work.displayTitle ??
												work.titles[0]?.value ??
												t("anime.unknown"),
										})}
									</p>
								)}
							</section>
							{mustRefresh && (
								<div className="surface-panel flex flex-wrap items-center justify-between gap-3">
									<p role="status" className="text-sm">
										{t("review.group.refreshHint")}
									</p>
									<Button
										variant="outline"
										disabled={busy || query.isFetching}
										onClick={async () => {
											setRefreshRequired(true);
											mapping.clearPreview();
											const refreshed = await query.refetch();
											if (refreshed.isSuccess) setRefreshRequired(false);
										}}
									>
										{t("review.group.refresh")}
									</Button>
								</div>
							)}
							{data.items.length > 0 ? (
								<GroupMappingForm
									items={data.items}
									itemUrl={itemUrl}
									busy={busy || mustRefresh}
									previewPending={mapping.previewPending}
									clearPreview={mapping.clearPreview}
									requestPreview={mapping.previewMapping}
									selectedWork={
										selection.reference && work
											? {
													reference: selection.reference,
													format: work.format,
													episodeCount: work.episodeCount,
												}
											: null
									}
								/>
							) : (
								<p role="status">{t("review.empty")}</p>
							)}
							{(page > 1 || data.hasNextPage) && (
								<PaginationControls
									page={page}
									totalPages={calculateTotalPages(
										data.total ?? data.group.fileCount,
										data.perPage,
									)}
									fetching={busy || query.isFetching}
									hasNextPage={data.hasNextPage}
									onPage={(value) => {
										mapping.clearPreview();
										setRefreshRequired(false);
										onPage(value);
									}}
									label={t("review.group.pagination")}
								/>
							)}
							{preview && !mustRefresh && (
								<section
									ref={previewRef}
									className="surface-panel scroll-mt-6 space-y-4 border-primary/30"
								>
									<h2 className="section-title">{t("review.previewTitle")}</h2>
									<p className="text-sm font-medium wrap-anywhere">
										{preview.metadata.data.displayTitle ??
											preview.metadata.data.titles[0]?.value}
									</p>
									<ul className="divide-y border-y">
										{preview.rows.map((row) => (
											<li
												key={row.reviewId}
												className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2.5 text-sm"
											>
												<span className="min-w-0 wrap-anywhere">
													{data.items.find((item) => item.id === row.reviewId)
														?.filename ?? row.relativePath}
												</span>
												<span className="text-muted-foreground">
													{row.targets
														.map((target) =>
															t("review.group.episode", {
																number: target.number,
															}),
														)
														.join(", ")}
												</span>
											</li>
										))}
									</ul>
									<Button disabled={busy} onClick={mapping.confirm}>
										{t(
											mapping.confirmPending
												? "review.saving"
												: "review.group.confirm",
											{ count: preview.rows.length },
										)}
									</Button>
								</section>
							)}
						</>
					)}
				</>
			)}
		</div>
	);
}

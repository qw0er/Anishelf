import { workKey } from "@anishelf/contracts/references";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import {
	type ComponentProps,
	type ReactNode,
	useEffect,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useParams, useSearchParams } from "react-router";
import type { AnimeDetailResponse } from "../../../../shared/api/contracts.js";
import {
	queryScopeIdentity,
	useQueryScope,
} from "../../../../shared/api/queries.js";
import {
	LoadFailure,
	queryLoadFailure,
} from "../../../../shared/components/load-failure.js";
import { buttonStyles } from "../../../../shared/components/ui/button.js";
import { libraryReturnPath } from "../../../../shared/navigation.js";
import { airingQuery } from "../../metadata/public.js";
import { Artwork } from "../../shared/components/artwork.js";
import { useDetailViewing, ViewingSummary } from "../../tracking/public.js";
import { animeDetailQuery } from "../detail-query.js";
import type {
	AnimeEpisodeActionSlot,
	AnimeWorkDownloadSlot,
} from "../resource-actions.js";
import { missingRegularEpisodes } from "../resource-actions.js";
import { type AnimeStatusState, animeStatusQuery } from "../status-query.js";
import { useEpisodeTimeline } from "../use-episode-timeline.js";
import { AiringStatus } from "./airing-status.js";
import { EpisodeRows } from "./episode-rows.js";
import { RelatedWorks } from "./related-works.js";
import { WorkDetailContent } from "./work-detail-content.js";
import { WorkMetadataExtras } from "./work-metadata-extras.js";
import { WorkMetadataHeader } from "./work-metadata-header.js";
import { WorkSynopsis } from "./work-synopsis.js";
export function TrackedAnimeDetail({
	renderSubscription,
	renderEpisodeAction,
	renderWorkDownload,
}: {
	renderSubscription?: (
		workKey: string,
		detail: AnimeStatusState,
		missing: number[],
	) => ReactNode;
	renderEpisodeAction?: AnimeEpisodeActionSlot;
	renderWorkDownload?: AnimeWorkDownloadSlot;
} = {}) {
	const { mediaId = "", metadataId } = useParams();
	const [params] = useSearchParams();
	const { t } = useTranslation();
	const scope = useQueryScope();
	const query = useQuery(
		animeDetailQuery(
			metadataId ?? mediaId,
			scope,
			metadataId ? "metadata" : "work",
		),
	);
	const failure = queryLoadFailure(query);
	const library = params.get("library");
	if (!query.data)
		return (
			<section className="stack-page">
				{failure ? (
					<LoadFailure message={t("errors.workLoad")} {...failure}>
						<Link
							className={buttonStyles("outline")}
							to={libraryReturnPath(library)}
						>
							{t(library === "/schedule" ? "schedule.back" : "anime.back")}
						</Link>
					</LoadFailure>
				) : (
					<p role="status">{t("anime.loading")}</p>
				)}
			</section>
		);
	if (query.data.local)
		return (
			<Navigate
				replace
				to={{
					pathname: `/anime/${encodeURIComponent(query.data.local.work.id)}`,
					search: params.toString() ? `?${params}` : "",
				}}
			/>
		);
	return (
		<TrackedDetail
			key={JSON.stringify([
				queryScopeIdentity(scope),
				metadataId ?? mediaId,
				workKey(query.data.reference),
			])}
			data={query.data}
			retry={query.refetch}
			fetchStatus={query.fetchStatus}
			library={library}
			{...(renderSubscription ? { renderSubscription } : {})}
			{...(renderEpisodeAction ? { renderEpisodeAction } : {})}
			{...(renderWorkDownload ? { renderWorkDownload } : {})}
		/>
	);
}
function TrackedDetail({
	data,
	retry,
	fetchStatus,
	library,
	renderSubscription,
	renderEpisodeAction,
	renderWorkDownload,
}: {
	data: AnimeDetailResponse;
	retry: () => Promise<unknown>;
	fetchStatus: "idle" | "fetching" | "paused";
	library: string | null;
	renderSubscription?: (
		workKey: string,
		detail: AnimeStatusState,
		missing: number[],
	) => ReactNode;
	renderEpisodeAction?: AnimeEpisodeActionSlot;
	renderWorkDownload?: AnimeWorkDownloadSlot;
}) {
	const { t } = useTranslation();
	const mediaId = workKey(data.reference);
	const airing = useInfiniteQuery({
		...airingQuery(data.metadata?.data.reference.id ?? ""),
		enabled: Boolean(data.metadata),
	});
	const timeline = useEpisodeTimeline(
		mediaId,
		data.metadata,
		[],
		airing.data?.pages ?? [],
	);
	const status = useQuery(animeStatusQuery(mediaId, useQueryScope()));
	const viewing = useDetailViewing(
		status.data?.viewing,
		mediaId,
		() => {
			void status.refetch();
		},
		status.error,
	);
	const metadata = data.metadata;
	const failure = data.metadataError;
	const [retries, setRetries] = useState(0);
	const retryAt = failure?.retryAt ?? null;
	const failureCode = failure?.code;
	const retryScheduled =
		!metadata &&
		retries < 2 &&
		(failureCode === "unavailable" ||
			failureCode === "storage-unavailable" ||
			failureCode === "busy" ||
			(failureCode === "rate-limited" && retryAt !== null));

	useEffect(() => {
		if (!retryScheduled || fetchStatus !== "idle") return;
		const deadline = Math.max(Date.now() + 1000 * 2 ** retries, retryAt ?? 0);
		let timer = setTimeout(retryWhenReady, deadline - Date.now());
		function retryWhenReady() {
			// A timer can fire before the wall clock reaches the provider deadline.
			const remaining = deadline - Date.now();
			if (remaining > 0) {
				timer = setTimeout(retryWhenReady, remaining);
				return;
			}
			console.debug("UI metadata retry requested", {
				attempt: retries + 1,
				code: failureCode,
			});
			setRetries(retries + 1);
			void retry();
		}
		return () => clearTimeout(timer);
	}, [retryScheduled, fetchStatus, retries, retryAt, failureCode, retry]);

	let retryState: ComponentProps<typeof LoadFailure>["retryState"];
	if (fetchStatus === "paused") retryState = "offline";
	else if (fetchStatus === "fetching") retryState = "retrying";
	else if (retryScheduled) retryState = "scheduled";
	let failureDetail: string | undefined;
	if (failureCode === "not-found") failureDetail = t("errors.metadataNotFound");
	else if (failureCode === "rate-limited")
		failureDetail = t("errors.metadataRateLimited");

	// Provider images are proxied so they share the backend artwork cache and HTTP policy.
	const artwork = (kind: "cover" | "banner") =>
		kind === "cover"
			? (data.metadata?.data.coverUrl ?? null)
			: (data.metadata?.data.bannerUrl ?? null);
	const info = metadata?.data;
	const summary = viewing.snapshot?.entry;
	const title = info
		? data.displayTitle
		: (summary?.titles[0] ?? data.displayTitle);
	const bannerUrl = info?.bannerUrl ? artwork("banner") : null;
	const backOverlayPill = bannerUrl
		? "rounded-full border-0 bg-black/55 text-white backdrop-blur-md hover:bg-black/70 hover:text-white"
		: "rounded-full";
	return (
		<section className="stack-page">
			{metadata && info ? (
				<>
					<WorkMetadataHeader
						airedCount={timeline.aired}
						bannerUrl={bannerUrl}
						topActions={
							<Link
								className={buttonStyles(
									bannerUrl ? "ghost" : "outline",
									backOverlayPill,
									"sm",
								)}
								to={libraryReturnPath(library)}
								state={{ focusWork: mediaId }}
							>
								<ArrowLeft aria-hidden="true" />
								{t(library === "/schedule" ? "schedule.back" : "anime.back")}
							</Link>
						}
						subscription={renderSubscription?.(
							mediaId,
							status,
							missingRegularEpisodes(timeline.episodes),
						)}
						viewing={
							<ViewingSummary
								state={viewing}
								episodeCount={info.episodeCount}
								airedEpisodeCount={timeline.aired}
							/>
						}
						data={{
							work: {
								displayTitle: title,
								coverUrl: info.coverUrl ? artwork("cover") : null,
								format: info.format,
								year: info.year,
								episodeCount: info.episodeCount,
							},
							metadata,
						}}
					/>
					<p className="surface-low px-4 py-3 text-sm text-muted-foreground">
						{t("trackingList.noLocal")}
					</p>
					<WorkDetailContent
						episodes={
							<EpisodeRows
								metadataId={metadata.data.reference.id}
								episodes={timeline.episodes}
								workKey={mediaId}
								workTitle={title}
								trackingProgress={summary?.progress ?? null}
								{...(renderEpisodeAction ? { renderEpisodeAction } : {})}
								{...(renderWorkDownload ? { renderWorkDownload } : {})}
								header={
									<h2 className="section-title">{t("anime.episodes")}</h2>
								}
							/>
						}
						info={
							<>
								<AiringStatus query={airing} metadata={data.metadata} />
								<WorkSynopsis data={{ metadata }} />
								<WorkMetadataExtras data={{ metadata }} />
							</>
						}
						related={
							<RelatedWorks
								key={info.reference.id}
								workId={info.reference.id}
								libraryPath={libraryReturnPath(library)}
							/>
						}
					/>
				</>
			) : (
				<>
					<div>
						<Link
							className={buttonStyles("outline", "rounded-full", "sm")}
							to={libraryReturnPath(library)}
							state={{ focusWork: mediaId }}
						>
							<ArrowLeft aria-hidden="true" />
							{t(library === "/schedule" ? "schedule.back" : "anime.back")}
						</Link>
					</div>
					<p className="surface-low px-4 py-3 text-sm text-muted-foreground">
						{t("trackingList.noLocal")}
					</p>
					<h1 className="page-title">{title}</h1>
					<ViewingSummary state={viewing} />
					{summary && (
						<div className="w-32">
							<Artwork url={summary.coverUrl} title={title} />
						</div>
					)}
					{failure ? (
						<LoadFailure
							message={t("errors.metadataLoad")}
							detail={failureDetail}
							retryState={retryState}
							retry={() => {
								setRetries(0);
								void retry();
							}}
						/>
					) : (
						<p role="status">{t("anime.loading")}</p>
					)}
				</>
			)}
			{!metadata &&
				renderSubscription?.(
					mediaId,
					status,
					missingRegularEpisodes(timeline.episodes),
				)}
		</section>
	);
}

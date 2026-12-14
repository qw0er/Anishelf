import { workKey } from "@anishelf/contracts/references";
import { sourceEpisodeProgress } from "@anishelf/contracts/tracking";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import type {
	AnimeDetailResponse,
	LocalWorkDetailResponse,
} from "../../../../shared/api/contracts.js";
import {
	queryScopeIdentity,
	useQueryScope,
} from "../../../../shared/api/queries.js";
import {
	LoadFailure,
	queryLoadFailure,
} from "../../../../shared/components/load-failure.js";
import { Timestamp } from "../../../../shared/components/timestamp.js";
import {
	Button,
	buttonStyles,
} from "../../../../shared/components/ui/button.js";
import { Skeleton } from "../../../../shared/components/ui/skeleton.js";
import { toast } from "../../../../shared/components/ui/toast.js";
import { libraryReturnPath } from "../../../../shared/navigation.js";
import { airingQuery } from "../../metadata/public.js";
import {
	episodeViewing,
	useDetailViewing,
	ViewingSummary,
} from "../../tracking/public.js";
import { nextPlayableEpisode } from "../next-playback.js";
import { localWorkDetailQuery } from "../queries.js";
import type {
	AnimeEpisodeActionSlot,
	AnimeResourceActionSlot,
	AnimeWorkDownloadSlot,
} from "../resource-actions.js";
import { missingRegularEpisodes } from "../resource-actions.js";
import { type AnimeStatusState, animeStatusQuery } from "../status-query.js";
import { useEpisodeTimeline } from "../use-episode-timeline.js";
import { useLocalWorkDetail } from "../use-local-work-detail.js";
import { AiringStatus } from "./airing-status.js";
import { EpisodeList } from "./episode-list.js";
import { PlayNextButton } from "./play-next-button.js";
import { RelatedWorks } from "./related-works.js";
import { VersionSelector } from "./version-selector.js";
import { WorkDetailContent } from "./work-detail-content.js";
import { WorkMetadataExtras } from "./work-metadata-extras.js";
import { WorkMetadataHeader } from "./work-metadata-header.js";
import { WorkSynopsis } from "./work-synopsis.js";
export function AnimeDetail({
	renderResourceActions,
	renderSubscription,
	renderEpisodeAction,
	renderWorkDownload,
}: {
	renderResourceActions: AnimeResourceActionSlot;
	renderSubscription?: (
		workKey: string,
		detail: AnimeStatusState,
		missing: number[],
	) => ReactNode;
	renderEpisodeAction?: AnimeEpisodeActionSlot;
	renderWorkDownload?: AnimeWorkDownloadSlot;
}) {
	const { id = "" } = useParams();
	const scope = useQueryScope();
	const query = useQuery(localWorkDetailQuery(id, scope));
	const { t } = useTranslation();
	const [params] = useSearchParams();
	const failure = queryLoadFailure(query);
	if (!query.data)
		return failure ? (
			<section className="stack-page">
				<LoadFailure message={t("errors.workLoad")} {...failure}>
					<Link
						to={libraryReturnPath(params.get("library"))}
						className={buttonStyles("outline")}
					>
						{t(
							params.get("library") === "/schedule"
								? "schedule.back"
								: "anime.back",
						)}
					</Link>
				</LoadFailure>
			</section>
		) : (
			<section className="stack-page">
				<div>
					<Link
						to={libraryReturnPath(params.get("library"))}
						className={buttonStyles("outline")}
					>
						<ArrowLeft size={16} aria-hidden="true" />
						{t(
							params.get("library") === "/schedule"
								? "schedule.back"
								: "anime.back",
						)}
					</Link>
				</div>
				<div role="status" aria-label={t("anime.loading")}>
					<Skeleton className="h-64 w-full" />
				</div>
			</section>
		);
	return (
		<LocalWorkDetail
			key={JSON.stringify([id, queryScopeIdentity(scope)])}
			data={query.data}
			renderResourceActions={renderResourceActions}
			{...(renderSubscription ? { renderSubscription } : {})}
			{...(renderEpisodeAction ? { renderEpisodeAction } : {})}
			{...(renderWorkDownload ? { renderWorkDownload } : {})}
		/>
	);
}
function LocalWorkDetail({
	data,
	renderResourceActions,
	renderSubscription,
	renderEpisodeAction,
	renderWorkDownload,
}: {
	data: LocalWorkDetailResponse & { detail: AnimeDetailResponse };
	renderResourceActions: AnimeResourceActionSlot;
	renderSubscription?: (
		workKey: string,
		detail: AnimeStatusState,
		missing: number[],
	) => ReactNode;
	renderEpisodeAction?: AnimeEpisodeActionSlot;
	renderWorkDownload?: AnimeWorkDownloadSlot;
}) {
	const { t } = useTranslation();
	const airing = useInfiniteQuery(airingQuery(data.metadata.data.reference.id));
	const timeline = useEpisodeTimeline(
		data.work.id,
		data.metadata,
		data.episodes,
		airing.data?.pages ?? [],
	);
	data = { ...data, episodes: timeline.episodes };
	const controller = useLocalWorkDetail(data);
	const { libraryPath, refresh } = controller;
	const { work, metadata } = data;
	const navigate = useNavigate();
	const [params, setParams] = useSearchParams();
	const handledPlay = useRef<string | null>(null);
	const status = useQuery(
		animeStatusQuery(workKey(data.detail.reference), useQueryScope()),
	);
	const viewing = useDetailViewing(
		status.data?.viewing,
		workKey(data.detail.reference),
		() => {
			void status.refetch();
		},
		status.error,
	);
	const rawProgress = viewing.snapshot?.entry?.progress ?? null;
	const progress =
		rawProgress === null
			? null
			: sourceEpisodeProgress(
					rawProgress,
					viewing.binding?.episodeOffset ?? 0,
					metadata.data.episodeCount,
				);
	const nextEpisode = nextPlayableEpisode(data.episodes, progress);
	const checkingProgress =
		viewing.visible &&
		!viewing.unmapped &&
		!viewing.disconnected &&
		progress === null &&
		viewing.snapshot?.fetchedAt === null;
	const hasUnwatchedEpisode =
		progress !== null &&
		data.episodes.some(
			(episode) => episodeViewing(episode, progress) === "unwatched",
		);
	const disabledReason =
		nextEpisode !== null
			? null
			: !viewing.visible || viewing.unmapped
				? t("anime.playNextTrackingUnavailable")
				: checkingProgress
					? t("anime.playNextChecking")
					: progress === null
						? t("anime.playNextTrackingUnavailable")
						: hasUnwatchedEpisode
							? t("anime.playNextNoLocal")
							: t("anime.playNextCaughtUp");
	function playNext() {
		if (!nextEpisode) return;
		const versions = nextEpisode.versions.filter(
			(version) => version.available,
		);
		const [version] = versions;
		if (version && versions.length === 1) {
			navigate(controller.playPath(version, nextEpisode));
			return;
		}
		controller.selectEpisode(nextEpisode.id);
	}
	useEffect(() => {
		const play = params.get("play");
		if (
			!play ||
			handledPlay.current === play ||
			(play === "next" && status.isPending)
		)
			return;
		handledPlay.current = play;
		const target =
			play === "next"
				? nextEpisode
				: (data.episodes.find((episode) => episode.id === play) ?? null);
		if (target) {
			const versions = target.versions.filter((version) => version.available);
			const [version] = versions;
			if (version && versions.length === 1) {
				navigate(controller.playPath(version, target), { replace: true });
				return;
			}
			controller.selectEpisode(target.id);
		} else {
			toast.add({
				id: `play-next:${work.id}`,
				type: "error",
				title: t("anime.playNextUnavailable"),
			});
		}
		const cleaned = new URLSearchParams(params);
		cleaned.delete("play");
		setParams(cleaned, { replace: true });
	}, [
		params,
		status.isPending,
		nextEpisode,
		data.episodes,
		navigate,
		controller,
		setParams,
		t,
		work.id,
	]);
	const overlayPill = data.bannerUrl
		? "rounded-full border-0 bg-black/55 text-white backdrop-blur-md hover:bg-black/70 hover:text-white"
		: "rounded-full";
	return (
		<section className="stack-page">
			<WorkMetadataHeader
				airedCount={timeline.aired}
				bannerUrl={data.bannerUrl}
				topActions={
					<>
						<Link
							to={libraryPath}
							state={{ focusWork: work.id }}
							className={buttonStyles(
								data.bannerUrl ? "ghost" : "outline",
								overlayPill,
								"sm",
							)}
							preventScrollReset
						>
							<ArrowLeft aria-hidden="true" />
							{t(
								params.get("library") === "/schedule"
									? "schedule.back"
									: "anime.back",
							)}
						</Link>
						<Button
							variant={data.bannerUrl ? "ghost" : "outline"}
							size="sm"
							className={overlayPill}
							disabled={refresh.isPending || metadata.refreshing}
							aria-busy={refresh.isPending || metadata.refreshing}
							onClick={() => refresh.mutate()}
						>
							<RefreshCw
								aria-hidden="true"
								className={
									refresh.isPending || metadata.refreshing
										? "motion-safe:animate-spin"
										: undefined
								}
							/>
							{t(
								refresh.isPending || metadata.refreshing
									? "anime.refreshing"
									: "anime.refresh",
							)}
						</Button>
					</>
				}
				subscription={renderSubscription?.(
					workKey(data.detail.reference),
					status,
					missingRegularEpisodes(data.episodes),
				)}
				action={
					<PlayNextButton
						episode={nextEpisode}
						disabledReason={disabledReason}
						onPlay={playNext}
					/>
				}
				data={data}
				viewing={
					<ViewingSummary
						state={viewing}
						episodeCount={metadata.data.episodeCount}
						airedEpisodeCount={timeline.aired}
					/>
				}
			/>
			<WorkDetailContent
				episodes={
					<EpisodeList
						trackingProgress={progress}
						nextEpisodeId={nextEpisode?.id ?? null}
						data={data}
						controller={controller}
						renderResourceActions={renderResourceActions}
						workKey={workKey(data.detail.reference)}
						{...(renderEpisodeAction ? { renderEpisodeAction } : {})}
						{...(renderWorkDownload ? { renderWorkDownload } : {})}
					/>
				}
				info={
					<>
						<AiringStatus query={airing} metadata={data.metadata} />
						<WorkSynopsis data={data} />
						<WorkMetadataExtras data={data} controller={controller} />
					</>
				}
				related={
					<RelatedWorks
						key={data.metadata.data.reference.id}
						workId={data.metadata.data.reference.id}
						libraryPath={controller.libraryPath}
					/>
				}
				metadataStatus={
					<div className="space-y-1 px-1 text-xs text-muted-foreground">
						<p>
							<Timestamp
								time={metadata.fetchedAt}
								label={(time) => t("anime.metadataUpdated", { time })}
							/>
						</p>
						{metadata.stale && <p role="status">{t("anime.stale")}</p>}
					</div>
				}
			/>
			<VersionSelector
				controller={controller}
				renderResourceActions={renderResourceActions}
			/>
		</section>
	);
}

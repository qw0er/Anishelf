import { Info } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { LocalWorkDetailResponse } from "../../../../shared/api/contracts.js";
import { Button } from "../../../../shared/components/ui/button.js";
import { Tooltip } from "../../../../shared/components/ui/tooltip.js";
import { episodeViewingCounts } from "../../tracking/public.js";
import type {
	AnimeEpisodeActionSlot,
	AnimeResourceActionSlot,
	AnimeWorkDownloadSlot,
} from "../resource-actions.js";
import type { LocalWorkDetailController } from "../use-local-work-detail.js";
import { EpisodeRows } from "./episode-rows.js";
import { UnresolvedResources } from "./unresolved-resources.js";
export function EpisodeList({
	data,
	controller,
	renderResourceActions,
	trackingProgress,
	nextEpisodeId,
	workKey,
	renderEpisodeAction,
	renderWorkDownload,
}: {
	data: LocalWorkDetailResponse;
	trackingProgress: number | null;
	nextEpisodeId?: string | null;
	renderResourceActions: AnimeResourceActionSlot;
	controller: Pick<LocalWorkDetailController, "playPath" | "selectEpisode">;
	workKey: string;
	renderEpisodeAction?: AnimeEpisodeActionSlot;
	renderWorkDownload?: AnimeWorkDownloadSlot;
}) {
	const { t } = useTranslation();
	const { work, episodes } = data;
	const counts = episodeViewingCounts(episodes, trackingProgress);
	const localAvailableCount = episodes.filter((episode) =>
		episode.versions.some((version) => version.available),
	).length;
	const totalCount = work.episodeCount ?? episodes.length;
	return (
		<EpisodeRows
			metadataId={data.metadata.data.reference.id}
			episodes={episodes}
			workKey={workKey}
			workTitle={work.displayTitle}
			trackingProgress={trackingProgress}
			nextEpisodeId={nextEpisodeId ?? null}
			controller={controller}
			renderResourceActions={renderResourceActions}
			{...(renderEpisodeAction ? { renderEpisodeAction } : {})}
			{...(renderWorkDownload ? { renderWorkDownload } : {})}
			header={
				<>
					<h2 className="section-title">{t("anime.episodes")}</h2>
					{totalCount > 0 && (
						<span className="text-xs font-medium text-muted-foreground tabular-nums">
							{localAvailableCount} / {totalCount}
						</span>
					)}
					<Tooltip
						openOnClick
						content={t(
							work.format === "MOVIE"
								? "anime.movieTimeline"
								: work.episodeCount === null
									? "anime.unknownTotal"
									: "anime.countDerived",
						)}
					>
						<Button
							size="icon"
							variant="ghost"
							className="size-7 text-muted-foreground"
							aria-label={t("anime.episodeNumberingInfo")}
						>
							<Info className="size-3.5" aria-hidden="true" />
						</Button>
					</Tooltip>
					{trackingProgress !== null && counts.availableUnwatched > 0 && (
						<Tooltip content={t("episodeViewing.availabilityInfo")} openOnClick>
							<Button
								variant="ghost"
								className="h-auto gap-1 px-1.5 py-0.5 text-xs text-muted-foreground"
								aria-label={t("episodeViewing.availabilityInfoLabel")}
							>
								{t("episodeViewing.availableUnwatched", {
									count: counts.availableUnwatched,
								})}
								<Info className="size-3.5" aria-hidden="true" />
							</Button>
						</Tooltip>
					)}
				</>
			}
			banner={
				<div className="border-b px-4 py-3 empty:hidden sm:px-5">
					<UnresolvedResources key={work.id} workId={work.id} />
				</div>
			}
		/>
	);
}

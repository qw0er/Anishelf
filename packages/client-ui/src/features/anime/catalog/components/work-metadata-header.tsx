import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { LocalWorkDetailResponse } from "../../../../shared/api/contracts.js";
import { Artwork } from "../../../../shared/components/artwork.js";
import { formatFuzzyDate } from "../../../../shared/lib/time.js";
import { airedEpisodeCount } from "../detail-format.js";

export function WorkMetadataHeader({
	data,
	viewing,
	action,
	subscription,
	bannerUrl,
	airedCount,
	topActions,
}: {
	bannerUrl?: string | null;
	airedCount?: number | null;
	viewing?: ReactNode;
	action?: ReactNode;
	subscription?: ReactNode;
	topActions?: ReactNode;
	data: {
		metadata: LocalWorkDetailResponse["metadata"];
		work: Pick<
			LocalWorkDetailResponse["work"],
			"displayTitle" | "coverUrl" | "format" | "year" | "episodeCount"
		>;
	};
}) {
	const { t } = useTranslation();
	const { work, metadata } = data;
	const info = metadata.data;
	const aired =
		airedCount === undefined
			? airedEpisodeCount(info, metadata.fetchedAt)
			: airedCount;
	const startDate = formatFuzzyDate(info.startDate);
	const endDate = formatFuzzyDate(info.endDate);
	const airedValue =
		aired === null
			? null
			: info.episodeCount === null
				? String(aired)
				: `${aired} / ${info.episodeCount}`;
	const nativeTitle = info.titles.find(
		(entry) =>
			entry.kind === "native" &&
			entry.value.trim() &&
			entry.value.trim() !== work.displayTitle.trim(),
	)?.value;
	const providerName = t(`metadataSource.names.${info.provider}`, {
		defaultValue: info.provider,
	});
	const releaseStatus = info.status
		? t(`anime.releaseStatuses.${info.status}`, {
				defaultValue: info.status.replaceAll("_", " "),
			})
		: null;
	const formatLabel = work.format?.replaceAll("_", " ") ?? t("anime.unknown");
	const yearLabel = work.year ?? t("anime.unknown");

	return (
		<div className={`work-hero ${bannerUrl ? "work-hero-has-banner" : ""}`}>
			{bannerUrl ? (
				<div className="work-hero-banner">
					<div aria-hidden="true">
						<Artwork url={bannerUrl} title="" banner />
					</div>
					<div className="work-hero-banner-scrim" aria-hidden="true" />
					{topActions && (
						<div className="absolute inset-x-3 top-3 z-10 flex items-center justify-between gap-2">
							{topActions}
						</div>
					)}
				</div>
			) : (
				topActions && (
					<div className="flex items-center justify-between gap-2 border-b px-4 py-3 sm:px-6">
						{topActions}
					</div>
				)
			)}
			<div className="work-hero-content">
				<div className="work-hero-identity">
					<div className="work-hero-cover">
						<Artwork url={work.coverUrl} title={work.displayTitle} />
					</div>
					<div className="min-w-0 flex-1 space-y-1.5 pb-0.5">
						<dl className="flex flex-wrap items-center gap-1.5 text-xs">
							{[
								["format", formatLabel],
								["year", yearLabel],
								...(releaseStatus ? [["releaseStatus", releaseStatus]] : []),
							].map(([key, value]) => (
								<div
									key={key}
									className="rounded-full bg-secondary px-2.5 py-0.5 text-muted-foreground"
								>
									<dt className="sr-only">{t(`anime.${key}`)}</dt>
									<dd className="font-semibold tabular-nums">{value}</dd>
								</div>
							))}
							<span className="rounded-full bg-secondary px-2.5 py-0.5 font-semibold text-muted-foreground">
								<span className="sr-only">{t("metadataSource.source")}: </span>
								{providerName}
							</span>
						</dl>
						<h1 className="text-[19px] leading-tight font-bold tracking-tight wrap-anywhere sm:text-2xl lg:text-3xl">
							{work.displayTitle}
						</h1>
						<dl className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
							{nativeTitle && (
								<div className="min-w-0 max-w-full">
									<dt className="sr-only">{t("anime.showTitles")}</dt>
									<dd className="truncate">{nativeTitle}</dd>
								</div>
							)}
							{airedValue !== null ? (
								<div className="inline-flex items-baseline gap-1">
									{nativeTitle && <span aria-hidden="true">·</span>}
									<dd className="font-medium tabular-nums">{airedValue}</dd>
									<dt>{t("anime.airedEpisodes")}</dt>
								</div>
							) : (
								<div className="inline-flex items-baseline gap-1">
									{nativeTitle && <span aria-hidden="true">·</span>}
									<dt>{t("anime.totalEpisodes")}</dt>
									<dd className="font-medium tabular-nums">
										{work.episodeCount ?? t("anime.unknown")}
									</dd>
								</div>
							)}
							{startDate && (
								<div className="inline-flex items-baseline gap-1">
									<span aria-hidden="true">·</span>
									<dt className="sr-only">{t("anime.startDate")}</dt>
									<dd className="tabular-nums">
										{endDate && endDate !== startDate
											? `${startDate} – ${endDate}`
											: startDate}
									</dd>
								</div>
							)}
						</dl>
					</div>
				</div>
				{(viewing || action || subscription) && (
					<div className="work-dock">
						{action && (
							<div className="work-play-action flex flex-wrap items-center gap-2">
								{action}
							</div>
						)}
						{(viewing || subscription) && (
							<div className="work-dock-status">
								{viewing && <div className="work-dock-viewing">{viewing}</div>}
								{subscription && (
									<div className="work-dock-subscription">{subscription}</div>
								)}
							</div>
						)}
					</div>
				)}
			</div>
		</div>
	);
}

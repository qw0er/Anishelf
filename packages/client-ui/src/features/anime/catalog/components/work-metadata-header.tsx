import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { LocalWorkDetailResponse } from "../../../../shared/api/contracts.js";
import { Artwork } from "../../shared/components/artwork.js";
import { airedEpisodeCount, fuzzyDate } from "../detail-format.js";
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
	const startDate = fuzzyDate(info.startDate);
	const endDate = fuzzyDate(info.endDate);
	const airedValue =
		aired === null
			? null
			: info.episodeCount === null
				? String(aired)
				: `${aired} / ${info.episodeCount}`;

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
				<div className="work-hero-cover">
					<Artwork url={work.coverUrl} title={work.displayTitle} />
				</div>
				<dl className="work-hero-badges flex flex-wrap items-center gap-1.5 text-xs">
					{[
						["format", work.format?.replaceAll("_", " ")],
						["year", work.year],
						[
							"releaseStatus",
							info.status
								? t(`anime.releaseStatuses.${info.status}`, {
										defaultValue: info.status.replaceAll("_", " "),
									})
								: null,
						],
					].map(([key, value]) => (
						<div
							key={key}
							className="rounded-full bg-secondary px-2.5 py-0.5 text-muted-foreground"
						>
							<dt className="sr-only">{t(`anime.${key}`)}</dt>
							<dd className="font-medium">{value ?? t("anime.unknown")}</dd>
						</div>
					))}
					<span className="rounded-full bg-secondary px-2.5 py-0.5 font-medium text-muted-foreground">
						{t("metadataSource.source")}:{" "}
						{t(`metadataSource.names.${info.provider}`, {
							defaultValue: info.provider,
						})}
					</span>
				</dl>
				<h1 className="work-hero-title text-xl leading-tight font-bold tracking-tight wrap-anywhere sm:text-3xl">
					{work.displayTitle}
				</h1>
				<dl className="work-hero-facts flex max-w-3xl flex-wrap gap-x-5 gap-y-1 text-xs sm:text-sm">
					{[
						["totalEpisodes", work.episodeCount ?? t("anime.unknown")],
						...(airedValue === null ? [] : [["airedEpisodes", airedValue]]),
						...(startDate ? [["startDate", startDate]] : []),
						...(endDate ? [["endDate", endDate]] : []),
					].map(([key, value]) => (
						<div key={key} className="flex items-baseline gap-1.5">
							<dt className="text-muted-foreground">{t(`anime.${key}`)}</dt>
							<dd className="font-medium tabular-nums">{value}</dd>
						</div>
					))}
				</dl>
				{(viewing || action || subscription) && (
					<div className="work-primary-actions">
						{action && (
							<div className="work-play-action flex flex-wrap items-center gap-2">
								{action}
							</div>
						)}
						{(viewing || subscription) && (
							<div className="surface-low flex min-w-0 flex-1 flex-col divide-y sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:divide-y-0">
								{viewing && (
									<div className="min-w-0 px-3.5 py-2.5">{viewing}</div>
								)}
								{subscription && (
									<div className="min-w-0 px-3.5 py-2.5">{subscription}</div>
								)}
							</div>
						)}
					</div>
				)}
			</div>
		</div>
	);
}

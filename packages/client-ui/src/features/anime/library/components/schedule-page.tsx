import { workKey } from "@anishelf/contracts/references";
import { trackingScopeId } from "@anishelf/contracts/tracking";
import { differenceInCalendarDays } from "date-fns";
import { CalendarDays, Library, Play, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Artwork } from "../../../../shared/components/artwork.js";
import { EmptyState } from "../../../../shared/components/empty-state.js";
import {
	LoadFailure,
	queryLoadFailure,
} from "../../../../shared/components/load-failure.js";
import { PageHeader } from "../../../../shared/components/page-header.js";
import { buttonStyles } from "../../../../shared/components/ui/button.js";
import { Card, CardContent } from "../../../../shared/components/ui/card.js";
import { LoadingState } from "../../../../shared/components/ui/loading-state.js";
import { RefreshButton } from "../../../../shared/components/ui/refresh-button.js";
import { animePlayerPath } from "../../../../shared/navigation.js";
import { type Broadcast, scheduleDays, scheduleWindow } from "../schedule.js";
import { useLibraryData } from "../use-library-data.js";

function BroadcastList({
	items,
	pending = false,
}: {
	items: Broadcast[];
	pending?: boolean;
}) {
	const { t, i18n } = useTranslation();
	const time = new Intl.DateTimeFormat(i18n.language, {
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
		...(pending ? { month: "numeric", day: "numeric" } : {}),
	});
	return (
		<ul className="divide-y">
			{items.map((work) => {
				const { episode, airingAt } = work.airing;
				const detail = work.localWorkId
					? `/anime/${encodeURIComponent(work.localWorkId)}`
					: `/anime/tracked/${encodeURIComponent(workKey(work.reference))}`;
				const href = `${detail}?library=%2Fschedule`;
				const target = work.nextPlayback;
				let play: string | undefined;
				if (
					work.localWorkId &&
					target &&
					Number(target.episodeNumber) === episode
				) {
					play =
						target.fileId && target.sourceVersion
							? animePlayerPath(
									target.fileId,
									work.localWorkId,
									target.episodeId,
									"/schedule",
									target.sourceVersion,
								)
							: `${href}#episode-${encodeURIComponent(target.episodeId)}`;
				}
				return (
					<li
						key={`${work.id}:${episode}`}
						className="flex items-center gap-2 transition-colors hover:bg-accent/40"
					>
						<Link
							to={href}
							className="flex min-w-0 flex-1 items-center gap-2 px-1 py-3.5 sm:gap-5 sm:px-5"
						>
							<time
								dateTime={new Date(airingAt).toISOString()}
								className="w-12 shrink-0 text-center text-sm font-semibold tabular-nums"
							>
								{time.format(airingAt)}
							</time>
							<span
								aria-hidden="true"
								className="poster-artwork w-10 shrink-0 sm:w-14"
							>
								<Artwork
									url={work.coverUrl}
									title={work.displayTitle}
									fallback={<CalendarDays className="size-4" />}
								/>
							</span>
							<span className="grid min-w-0 flex-1 gap-1">
								<span className="line-clamp-2 wrap-anywhere text-sm font-semibold sm:text-base">
									{work.displayTitle}
								</span>
								<span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
									<span className="font-medium text-foreground">
										{t("schedule.episode", { episode })}
									</span>
									{work.viewing && (
										<span>
											{t("schedule.progress", { count: work.viewing.progress })}
										</span>
									)}
								</span>
							</span>
						</Link>
						{play && (
							<Link
								to={play}
								className={buttonStyles("ghost")}
								aria-label={t("schedule.play", {
									title: work.displayTitle,
									episode,
								})}
							>
								<Play aria-hidden="true" className="size-5" />
							</Link>
						)}
					</li>
				);
			})}
		</ul>
	);
}

export function SchedulePage() {
	const { t, i18n } = useTranslation();
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 30000);
		return () => clearInterval(timer);
	}, []);
	const query = useLibraryData(
		{
			scope: "all",
			sort: "title",
			viewingStatus: "watching",
			schedule: "true",
			...scheduleWindow(now),
			page: 1,
		},
		true,
	);
	const {
		account,
		accountError,
		retryAccount,
		data,
		error,
		refresh,
		refetch,
		isFetching,
	} = query;
	const snapshot = data?.tracking;
	const { days, pending } = scheduleDays(data?.items ?? [], now);
	const date = new Intl.DateTimeFormat(i18n.language, {
		month: "long",
		day: "numeric",
		weekday: "long",
	});
	const failed =
		accountError || Boolean(error || snapshot?.error || refresh.isError);
	const stale = failed || snapshot?.stale;
	const local = account && !account.provider.capabilities.supportsRefresh;
	const reconnect = account?.state === "authorization-required";
	const connected = Boolean(trackingScopeId(account));
	const unsupported = data?.scheduleSupported === false && !local;
	const busy =
		data?.scheduleRefreshing ||
		isFetching ||
		refresh.isPending ||
		Boolean(snapshot?.refreshing);
	function retry() {
		if (accountError) void retryAccount();
		else if (error || (local && !data?.scheduleSupported) || !connected)
			void refetch();
		else refresh.mutate();
	}
	function placeholder() {
		if (accountError)
			return <LoadFailure message={t("schedule.failed")} retry={retry} />;
		if (!account) return <LoadingState label={t("schedule.loading")} />;
		if (!connected || unsupported || (reconnect && !snapshot?.fetchedAt)) {
			const description = unsupported
				? t("schedule.unsupported", { provider: account.provider.name })
				: t("schedule.connect");
			return (
				<EmptyState
					embedded
					icon={<CalendarDays size={24} />}
					title={t("schedule.unavailable")}
					description={description}
					actions={
						<Link
							className={buttonStyles("outline")}
							to="/settings?section=account"
						>
							<Settings size={16} aria-hidden="true" />
							{t("app.settings")}
						</Link>
					}
				/>
			);
		}
		if (!data) {
			const failure = queryLoadFailure(query);
			if (failure)
				return <LoadFailure message={t("schedule.failed")} {...failure} />;
		}
		if (
			(failed && snapshot?.fetchedAt == null) ||
			(data?.scheduleFailed && !data.scheduleRefreshing)
		)
			return (
				<LoadFailure
					message={t("schedule.failed")}
					retry={retry}
					retryState={busy ? "retrying" : undefined}
				/>
			);
		if (
			data?.scheduleRefreshing ||
			!snapshot ||
			(snapshot.refreshing && snapshot.fetchedAt == null)
		)
			return <LoadingState label={t("schedule.loading")} />;
		return (
			<EmptyState
				embedded
				icon={<CalendarDays size={24} />}
				title={t("schedule.emptyTitle")}
				description={t(
					data?.items.length ? "schedule.empty" : "schedule.watching",
				)}
				actions={
					<Link className={buttonStyles("outline")} to="/">
						<Library size={16} aria-hidden="true" />
						{t("app.library")}
					</Link>
				}
			/>
		);
	}
	return (
		<section className="stack-page" aria-labelledby="schedule-title">
			<PageHeader
				id="schedule-title"
				title={t("schedule.title")}
				description={
					<>
						<span>{t("schedule.window")}</span> ·{" "}
						<span>{date.resolvedOptions().timeZone}</span>
						{account && connected && <span> · {account.provider.name}</span>}
						{data?.scheduleRefreshing &&
							Boolean(days.size || pending.length) && (
								<span role="status"> · {t("schedule.loading")}</span>
							)}
						{data?.scheduleFailed && Boolean(days.size || pending.length) && (
							<span role="status" className="block">
								{t("schedule.partial")}
								{data.scheduleFetchedAt &&
									` · ${new Date(data.scheduleFetchedAt).toLocaleString(i18n.language)}`}
							</span>
						)}
						{local && !data?.scheduleSupported && (
							<span className="block">{t("schedule.local")}</span>
						)}
						{stale && snapshot?.fetchedAt != null && (
							<span className="block" role="status">
								{t("schedule.stale")} ·{" "}
								{new Date(snapshot.fetchedAt).toLocaleString(i18n.language)}
							</span>
						)}
					</>
				}
				actions={
					reconnect && snapshot?.fetchedAt != null ? (
						<Link
							className={buttonStyles("outline")}
							to="/settings?section=account"
						>
							{t("trackingList.reconnectAction")}
						</Link>
					) : (
						connected &&
						!unsupported &&
						!reconnect && (
							<RefreshButton
								label={t("schedule.refresh")}
								busy={busy}
								onClick={retry}
							/>
						)
					)
				}
			/>
			<Card>
				<CardContent className="space-y-5">
					{!days.size && !pending.length && placeholder()}
					{Array.from(days, ([day, items]) => {
						const at = items[0]?.airing.airingAt;
						if (!at) return null;
						const diff = differenceInCalendarDays(at, now);
						return (
							<section key={day} className="min-w-0 space-y-2">
								<h2 className="flex flex-wrap items-baseline gap-x-2 px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
									{diff === 0 && t("schedule.today")}
									{diff === 1 && t("schedule.tomorrow")}
									<time
										dateTime={day}
										className={
											diff < 2 ? "font-normal text-muted-foreground" : undefined
										}
									>
										{date.format(at)}
									</time>
								</h2>
								<BroadcastList items={items} />
							</section>
						);
					})}
					{pending.length > 0 && (
						<section className="min-w-0 space-y-2 text-muted-foreground">
							<h2 className="px-1 text-xs font-semibold uppercase tracking-wider">
								{t("schedule.pending")}
							</h2>
							<BroadcastList items={pending} pending />
						</section>
					)}
				</CardContent>
			</Card>
		</section>
	);
}

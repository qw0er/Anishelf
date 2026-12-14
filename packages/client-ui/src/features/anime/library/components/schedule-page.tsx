import { workKey } from "@anishelf/contracts/references";
import { trackingScopeId } from "@anishelf/contracts/tracking";
import { differenceInCalendarDays } from "date-fns";
import { CalendarDays, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Artwork } from "../../../../shared/components/artwork.js";
import { buttonStyles } from "../../../../shared/components/ui/button.js";
import { RefreshButton } from "../../../../shared/components/ui/refresh-button.js";
import { animePlayerPath } from "../../../../shared/navigation.js";
import { type Broadcast, scheduleDays } from "../schedule.js";
import { useLibraryData } from "../use-library-data.js";
import { LibraryTrackingAction } from "./library-tracking-action.js";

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
		<ul className="divide-y rounded-2xl border bg-card">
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
						key={work.id}
						className="flex items-center rounded-xl pr-2 hover:bg-muted/50"
					>
						<Link
							to={href}
							className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-3 sm:gap-5 sm:p-4"
						>
							<time
								dateTime={new Date(airingAt).toISOString()}
								className="w-12 shrink-0 text-center text-sm font-semibold tabular-nums"
							>
								{time.format(airingAt)}
							</time>
							<span
								aria-hidden="true"
								className="w-11 shrink-0 overflow-hidden rounded-lg sm:w-14"
							>
								<Artwork
									url={work.coverUrl}
									title={work.displayTitle}
									fallback={<CalendarDays className="size-4" />}
								/>
							</span>
							<span className="grid min-w-0 gap-1">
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
	const {
		account,
		accountError,
		retryAccount,
		data,
		error,
		refresh,
		refetch,
		isFetching,
	} = useLibraryData(
		{
			scope: "all",
			sort: "title",
			viewingStatus: "watching",
			schedule: "true",
			page: 1,
		},
		true,
	);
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
	function message() {
		if (accountError || (failed && !snapshot?.fetchedAt))
			return t("schedule.failed");
		if (!account) return t("schedule.loading");
		if (!trackingScopeId(account)) return t("schedule.connect");
		if (!local && account.provider.key !== "anilist")
			return t("schedule.unsupported", { provider: account.provider.name });
		if (!snapshot || (snapshot.refreshing && !snapshot.fetchedAt))
			return t("schedule.loading");
		if (!data?.items.length) return t("schedule.watching");
		if (!days.size && !pending.length) return t("schedule.empty");
		return null;
	}
	const status = message();
	return (
		<section className="mx-auto grid w-full max-w-3xl min-w-0 gap-6">
			<header className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<h1 className="page-title">{t("schedule.title")}</h1>
					<p className="mt-1 text-sm text-muted-foreground">
						{date.resolvedOptions().timeZone}
					</p>
				</div>
				{account && (
					<LibraryTrackingAction
						account={account}
						snapshot={snapshot ?? undefined}
						refresh={refresh}
					/>
				)}
				{(accountError || error || local) && (
					<RefreshButton
						label={t("trackingList.refresh")}
						busy={isFetching}
						onClick={() => void (accountError ? retryAccount() : refetch())}
					/>
				)}
			</header>
			{local && (
				<p className="text-sm text-muted-foreground">{t("schedule.local")}</p>
			)}
			{account?.state === "authorization-required" && (
				<Link to="/settings?section=account" className="underline">
					{t("trackingList.reconnect")}
				</Link>
			)}
			{stale && snapshot?.fetchedAt != null && (
				<p role="status" className="text-sm text-warning">
					{t("schedule.stale")} ·{" "}
					{new Date(snapshot.fetchedAt).toLocaleString(i18n.language)}
				</p>
			)}
			{status && (
				<p
					role="status"
					className="py-10 text-center text-sm text-muted-foreground"
				>
					{status}
				</p>
			)}
			{Array.from(days, ([day, items]) => {
				const at = items[0]?.airing.airingAt;
				if (!at) return null;
				const diff = differenceInCalendarDays(at, now);
				return (
					<section key={day} className="grid gap-2">
						<h2 className="flex items-baseline gap-2 text-sm font-semibold">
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
				<section className="grid gap-2 text-muted-foreground">
					<h2 className="text-sm font-semibold">{t("schedule.pending")}</h2>
					<BroadcastList items={pending} pending />
				</section>
			)}
		</section>
	);
}

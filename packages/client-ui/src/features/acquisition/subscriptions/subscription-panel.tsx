import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
	ChevronRight,
	CircleMinus,
	Ellipsis,
	Pause,
	Pencil,
	Play,
	RefreshCw,
	Rss,
	Settings,
	Trash2,
	TriangleAlert,
} from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getClientRuntime } from "../../../shared/api/connection.js";
import type {
	EpisodeBatchResult,
	SubscriptionView,
} from "../../../shared/api/contracts.js";
import { useQueryScope } from "../../../shared/api/queries.js";
import { Timestamp } from "../../../shared/components/timestamp.js";
import { Button } from "../../../shared/components/ui/button.js";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "../../../shared/components/ui/dialog.js";
import {
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "../../../shared/components/ui/dropdown-menu.js";
import { RowActionsMenu } from "../../../shared/components/ui/row-actions-menu.js";
import { StatusBadge } from "../../../shared/components/ui/status-badge.js";
import { useMinuteClock } from "../../../shared/hooks/use-minute-clock.js";
import { cn } from "../../../shared/lib/utils.js";
import {
	type AnimeStatusState,
	animeStatusQuery,
	invalidateAnimeQueries,
} from "../../anime/public.js";
import {
	DownloadActivityPanel,
	SubscriptionIssue,
} from "../downloads/download-activity.js";
import { downloadKeys } from "../downloads/downloads-api.js";
import { ManualEpisodeDialog } from "../downloads/manual-episode-dialog.js";
import {
	currentEpisodeActivity,
	hasActiveDownload,
	useWorkDownloadActivity,
} from "../downloads/work-download-activity.js";
import { watchingReason } from "../watching/watching-reason.js";
import { SubscriptionForm } from "./subscription-form.js";
import {
	airingWaitLabel,
	SubscriptionSchedule,
} from "./subscription-schedule.js";
import { subscriptionStatus } from "./subscription-status.js";
import { acquisitionProfilesQuery } from "./subscriptions-api.js";
import { useSubscriptionActions } from "./use-subscription-actions.js";

export function SubscriptionPanel({
	workKey,
	status,
	activityRequested = false,
	compact = false,
	onActivityClose,
	missingEpisodes,
	inventory,
}: {
	workKey: string;
	status?: AnimeStatusState;
	activityRequested?: boolean;
	compact?: boolean;
	inventory?: {
		title: string;
		view: SubscriptionView;
		onExclude?: () => void;
		excludePending?: boolean;
	};
	onActivityClose?: () => void;
	missingEpisodes?: number[];
}) {
	const { t, i18n } = useTranslation();
	const client = useQueryClient();
	const [manual, setManual] = useState<number[] | null>(null);
	const detailsTrigger = useRef<HTMLButtonElement>(null);
	const actionsTrigger = useRef<HTMLButtonElement>(null);
	const editorReturnFocus = useRef<HTMLButtonElement | null>(null);
	const profiles = useQuery(acquisitionProfilesQuery());
	const [editor, setEditor] = useState<{
			current: SubscriptionView["subscription"];
		} | null>(null),
		[activityOpen, setActivityOpen] = useState(false);
	const fallback = useQuery({
		...animeStatusQuery(workKey, useQueryScope()),
		enabled: !status && !inventory,
	});
	const query = status ?? fallback;
	const view = inventory?.view ?? query.data?.subscription,
		sub = view?.subscription;
	const activeSubscription =
		sub?.enabled && (!sub.runState || sub.runState === "active");
	const subscriptionChecked = sub?.checkedAt != null || !!sub?.error;
	const activity = useWorkDownloadActivity(
		workKey,
		Boolean(
			(activityOpen || activityRequested) &&
				activeSubscription &&
				subscriptionChecked &&
				missingEpisodes?.length,
		),
	);
	const activityByEpisode = currentEpisodeActivity(activity.data?.items ?? []);
	const remaining =
		activeSubscription && subscriptionChecked && activity.data && sub
			? (missingEpisodes ?? []).filter((episode) => {
					const item = activityByEpisode.get(episode);
					return (
						episode >= sub.startEpisode && (!item || !hasActiveDownload(item))
					);
				})
			: [];
	const pending = !inventory && query.isPending;
	const failed = !inventory && query.isError;
	const now = useMinuteClock();
	const state = subscriptionStatus(sub ?? null, now);
	const { cooling } = state;
	const needsAttention = failed || state.needsAttention;

	let summary: ReactNode = t(
		sub
			? "acquisition.subscription.subscribed"
			: "acquisition.subscription.notSubscribed",
	);
	if (sub?.runState === "completed")
		summary = t("acquisition.subscription.completed");
	else if (cooling && sub)
		summary = (
			<Timestamp
				time={sub.nextAttemptAt}
				mode="countdown"
				label={(time) => t("acquisition.subscription.cooldownUntil", { time })}
			/>
		);
	else if (state.needsAttention) summary = state.label;
	else if (sub && !sub.enabled) summary = t("acquisition.subscription.paused");
	else if (
		sub &&
		(!sub.runState || sub.runState === "active") &&
		airingWaitLabel(sub.schedule)
	)
		summary = airingWaitLabel(sub.schedule) ?? summary;
	else if (
		sub?.management === "watching" &&
		sub.runState &&
		sub.runState !== "active"
	)
		summary = watchingReason(sub.runState);
	else if (sub?.sourceKind === "automatic")
		summary = t(
			sub.error === "no_eligible_source"
				? "acquisition.subscription.waitingForReleases"
				: "acquisition.subscription.findingSource",
		);
	else if (sub?.management === "watching")
		summary =
			sub.runState && sub.runState !== "active"
				? watchingReason(sub.runState)
				: t("acquisition.subscription.automaticManaged");
	const rowSummary = compact ? state.label : summary;
	const statusLabel = failed
		? t("acquisition.subscription.statusUnavailable")
		: rowSummary;

	const { action, updated } = useSubscriptionActions({
		workKey,
		subscription: sub,
		inventory: Boolean(inventory),
		onEditorClose: () => setEditor(null),
	});
	const feedback = {
		view: view ?? { subscription: null },
		onCheckUpdates: () => action.mutate("refresh"),
		checking: action.isPending,
		reason: (code: string) =>
			t(`acquisition.reason.${code}`, {
				defaultValue: i18n.exists(`acquisition.watching.reasons.${code}`)
					? watchingReason(code)
					: t("acquisition.reason.fallback"),
			}),
		onConfigure: () => {
			editorReturnFocus.current = detailsTrigger.current;
			setActivityOpen(false);
			onActivityClose?.();
			setEditor({ current: sub ?? null });
		},
	};

	return (
		<section
			className="min-w-0"
			aria-label={t("acquisition.subscription.aria")}
			aria-busy={!inventory && query.isFetching}
		>
			<div className="flex min-w-0 items-center justify-between gap-2 text-sm">
				{compact && (
					<StatusBadge
						tone={state.tone}
						className="min-w-0 gap-1.5 whitespace-normal"
					>
						{needsAttention && (
							<TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
						)}
						{rowSummary}
					</StatusBadge>
				)}
				<div
					className={
						compact
							? "ml-auto flex shrink-0 items-center gap-1.5"
							: "flex min-w-0 flex-1 items-center"
					}
				>
					{compact && needsAttention && sub && (
						<Button
							variant="danger-soft"
							size="sm"
							disabled={action.isPending}
							aria-busy={action.isPending}
							onClick={() => action.mutate("refresh")}
						>
							<RefreshCw
								className={`size-3.5 ${action.isPending ? "motion-safe:animate-spin" : ""}`}
								aria-hidden="true"
							/>
							{t("actions.retry")}
						</Button>
					)}
					<Button
						ref={detailsTrigger}
						variant="ghost"
						size={compact ? "sm" : "default"}
						className={
							compact
								? "shrink-0 text-muted-foreground hover:text-foreground"
								: "h-auto min-h-9 min-w-0 justify-start gap-2 px-0 py-1 text-left text-foreground"
						}
						disabled={!sub && !needsAttention}
						onClick={() => {
							console.debug("[acquisition] Subscription details opened.", {
								workKey,
							});
							setActivityOpen(true);
						}}
						aria-label={t("acquisition.subscription.activity")}
					>
						{!compact && <Rss className="size-4 shrink-0" aria-hidden="true" />}
						<span
							role="status"
							className={cn(
								"min-w-0 whitespace-normal",
								(failed || (!compact && state.tone === "warning")) &&
									"text-muted-foreground",
								!failed &&
									!compact &&
									state.tone === "error" &&
									"text-destructive",
							)}
						>
							{pending
								? t("acquisition.subscription.loading")
								: compact
									? t("acquisition.manager.details")
									: statusLabel}
						</span>
						{!compact && (sub || needsAttention) && (
							<ChevronRight
								className="size-4 shrink-0 text-muted-foreground"
								aria-hidden="true"
							/>
						)}
					</Button>
				</div>
				<div className="flex shrink-0 items-center gap-1">
					{!sub && !pending && !failed && (
						<Button
							variant="outline"
							onClick={(event) => {
								editorReturnFocus.current = event.currentTarget;
								setEditor({ current: sub ?? null });
							}}
						>
							{t("acquisition.subscription.subscribe")}
						</Button>
					)}
					{sub && (
						<RowActionsMenu
							disabled={action.isPending || Boolean(inventory?.excludePending)}
							trigger={
								<DropdownMenuTrigger
									render={
										<Button
											ref={actionsTrigger}
											variant="ghost"
											className="size-9 p-0"
											aria-label={t("acquisition.subscription.actions")}
											disabled={action.isPending || inventory?.excludePending}
											aria-busy={action.isPending || inventory?.excludePending}
										/>
									}
								>
									<Ellipsis className="size-4" aria-hidden="true" />
								</DropdownMenuTrigger>
							}
						>
							{sub.management === "watching" && !inventory && (
								<DropdownMenuItem
									onClick={() => getClientRuntime().navigate("/subscriptions")}
								>
									<Settings size={16} aria-hidden="true" />
									{t("acquisition.subscription.manageAutomatic")}
								</DropdownMenuItem>
							)}
							<DropdownMenuItem
								onClick={() => {
									editorReturnFocus.current = actionsTrigger.current;
									setEditor({ current: sub ?? null });
								}}
							>
								<Pencil size={16} aria-hidden="true" />
								{t(
									sub.management === "watching"
										? "acquisition.subscription.convertToManual"
										: "acquisition.subscription.edit",
								)}
							</DropdownMenuItem>
							<DropdownMenuItem
								disabled={
									!sub.enabled ||
									(!!sub.runState && sub.runState !== "active") ||
									cooling
								}
								onClick={() => action.mutate("refresh")}
							>
								<RefreshCw size={16} aria-hidden="true" />
								{t("acquisition.subscription.checkNow")}
							</DropdownMenuItem>
							{(sub.management !== "watching" ||
								sub.runState === "completed") && (
								<DropdownMenuItem onClick={() => action.mutate("toggle")}>
									{sub.enabled && sub.runState !== "completed" ? (
										<Pause size={16} aria-hidden="true" />
									) : (
										<Play size={16} aria-hidden="true" />
									)}
									{t(
										sub.enabled && sub.runState !== "completed"
											? "acquisition.subscription.pause"
											: "acquisition.subscription.resume",
									)}
								</DropdownMenuItem>
							)}
							{inventory?.onExclude && (
								<DropdownMenuItem
									disabled={inventory.excludePending}
									onClick={inventory.onExclude}
								>
									<CircleMinus size={16} aria-hidden="true" />
									{t("acquisition.watching.exclude")}
								</DropdownMenuItem>
							)}
							{!inventory?.onExclude && (
								<DropdownMenuItem
									variant="destructive"
									onClick={() => action.mutate("remove")}
								>
									<Trash2 size={16} aria-hidden="true" />
									{t("acquisition.subscription.remove")}
								</DropdownMenuItem>
							)}
						</RowActionsMenu>
					)}
					{failed && (
						<Button
							variant="ghost"
							size="sm"
							aria-busy={query.isFetching}
							disabled={query.isFetching}
							onClick={() => {
								console.debug(
									"[acquisition] Subscription status retry requested.",
									{ workKey },
								);
								void query.refetch();
							}}
						>
							{t("actions.retry")}
						</Button>
					)}
				</div>
			</div>

			<Dialog
				open={editor !== null}
				onOpenChange={(open) =>
					setEditor(open ? { current: sub ?? null } : null)
				}
			>
				<DialogContent
					finalFocus={() =>
						editorReturnFocus.current?.isConnected
							? editorReturnFocus.current
							: detailsTrigger.current
					}
				>
					<DialogHeader>
						<DialogTitle>
							{t(
								editor?.current
									? "acquisition.subscription.manageTitle"
									: "acquisition.subscription.subscribeTitle",
							)}
						</DialogTitle>
						{inventory && (
							<p className="wrap-anywhere text-sm text-muted-foreground">
								{inventory.title}
							</p>
						)}
					</DialogHeader>
					{editor && (
						<SubscriptionForm
							workKey={workKey}
							current={editor.current}
							onSaved={(result) => {
								void updated(result);
							}}
						/>
					)}
				</DialogContent>
			</Dialog>
			<Dialog
				open={(activityOpen || activityRequested) && !manual}
				onOpenChange={(open) => {
					setActivityOpen(open);
					if (!open) onActivityClose?.();
				}}
			>
				<DialogContent
					className="max-h-[85dvh] overflow-y-auto"
					finalFocus={() => (editor ? false : detailsTrigger.current)}
				>
					<DialogHeader>
						<DialogTitle>{t("acquisition.subscription.activity")}</DialogTitle>
						{inventory && (
							<p className="wrap-anywhere text-sm text-muted-foreground">
								{inventory.title}
							</p>
						)}
					</DialogHeader>
					{failed && (
						<div
							className="space-y-1 text-sm text-muted-foreground"
							role="status"
						>
							<p>{statusLabel}</p>
							{view && query.dataUpdatedAt > 0 && (
								<p>
									<Timestamp
										time={query.dataUpdatedAt}
										label={(time) =>
											t("acquisition.activity.lastUpdated", { time })
										}
									/>
								</p>
							)}
						</div>
					)}
					{sub && (
						<div className="space-y-4">
							<p className="font-medium" role="status">
								{summary}
							</p>
							{state.needsAttention && !sub.error && sub.runState && (
								<p className="text-sm text-muted-foreground">
									{watchingReason(sub.runState)}
								</p>
							)}
							<SubscriptionIssue {...feedback} />
							{remaining.length > 0 && (
								<div className="space-y-2 text-sm">
									<p className="wrap-anywhere">
										{t(
											sub.error === "no_eligible_source"
												? "acquisition.batch.subscriptionNoMatch"
												: "acquisition.batch.subscriptionRemaining",
											{ episodes: remaining.join(", ") },
										)}
									</p>
									<Button
										size="sm"
										variant="outline"
										onClick={() => setManual(remaining)}
									>
										{t("acquisition.batch.provide")}
									</Button>
								</div>
							)}
							<SubscriptionSchedule
								schedule={
									sub.enabled && (!sub.runState || sub.runState === "active")
										? sub.schedule
										: null
								}
							/>
							<dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3 border-y py-4 text-sm">
								<dt className="text-muted-foreground">
									{t("acquisition.subscription.policy")}
								</dt>
								<dd>
									{t(
										sub.management === "watching"
											? "acquisition.subscription.automaticManaged"
											: "acquisition.manager.manual",
									)}
								</dd>
								<dt className="text-muted-foreground">
									{t("acquisition.subscription.startingEpisode")}
								</dt>
								<dd>{sub.startEpisode}</dd>
								<dt className="text-muted-foreground">
									{t("acquisition.subscription.source")}
								</dt>
								<dd className="break-all">
									{sub.sourceKind === "automatic"
										? t("acquisition.subscription.automaticSource")
										: sub.source}
								</dd>
								{sub.management !== "watching" && (
									<>
										<dt className="text-muted-foreground">
											{t("acquisition.subscription.releaseProfile")}
										</dt>
										<dd>
											{profiles.data?.profiles.find(
												(p) => p.id === sub.profileId,
											)?.name ??
												sub.profileId ??
												t("acquisition.subscription.followDefault")}
										</dd>
									</>
								)}
								<dt className="text-muted-foreground">
									{t("acquisition.manager.lastCheck")}
								</dt>
								<dd>
									{sub.checkedAt != null ? (
										<Timestamp time={sub.checkedAt} />
									) : (
										t("acquisition.manager.notChecked")
									)}
								</dd>
							</dl>
							{sub.management !== "watching" && (
								<Button variant="outline" onClick={feedback.onConfigure}>
									{t("acquisition.subscription.edit")}
								</Button>
							)}
						</div>
					)}
					<DownloadActivityPanel
						subscriptionOnly
						showSubscriptionIssue={false}
						workKey={workKey}
						{...feedback}
					/>
				</DialogContent>
			</Dialog>
			{manual && (
				<ManualEpisodeDialog
					workKey={workKey}
					episodes={manual}
					onClose={() => setManual(null)}
					onAccepted={(result: EpisodeBatchResult) => {
						console.info("[acquisition] Manual subscription gaps accepted.", {
							workKey,
							count: result.items.length,
						});
						setManual(null);
						void client.invalidateQueries({
							queryKey: [...downloadKeys, workKey],
						});
						void invalidateAnimeQueries(client, "acquisition", workKey);
					}}
				/>
			)}
		</section>
	);
}

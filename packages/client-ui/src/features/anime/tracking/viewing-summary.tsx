import { sourceEpisodeProgress } from "@anishelf/contracts/tracking";
import { Link2, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Button } from "../../../shared/components/ui/button.js";
import { Skeleton } from "../../../shared/components/ui/skeleton.js";
import { StatusBadge } from "../../../shared/components/ui/status-badge.js";
import { Tooltip } from "../../../shared/components/ui/tooltip.js";
import { TrackingBindingDialog } from "./binding-dialog.js";
import { compactViewingProgress } from "./progress-format.js";
import { TrackingRefreshHint } from "./refresh-hint.js";
import type { ViewingState } from "./use-viewing-state.js";
import { ViewingEditor } from "./viewing-editor.js";
import { viewingTone } from "./viewing-tone.js";

export function ViewingSummary({
	state,
	episodeCount,
	airedEpisodeCount,
}: {
	state: ViewingState;
	episodeCount?: number | null;
	airedEpisodeCount?: number | null;
}) {
	const { t } = useTranslation();
	const [bindingOpen, setBindingOpen] = useState(false);
	if (!state.visible) return null;
	const snapshot = state.snapshot;
	const targetProvider = snapshot?.provider.key ?? "";
	const standalone = snapshot?.provider.authorization.kind === "none";
	const supportsRefresh =
		snapshot?.provider.capabilities.supportsRefresh ?? true;
	const providerName = standalone
		? t("trackingAccount.localName")
		: (snapshot?.provider.name ?? t("trackingList.provider"));
	const sourceKey = state.sourceKey;
	const canBind = Boolean(
		sourceKey &&
			snapshot?.accountId &&
			targetProvider &&
			!state.disconnected &&
			snapshot.provider.capabilities.supportsBinding,
	);
	const crossProviderMode =
		state.binding?.mode === "manual" || state.binding?.mode === "automatic"
			? state.binding.mode
			: null;

	if (state.unmapped) {
		return (
			<div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
				<span>
					{canBind
						? t("trackingBinding.unlinked", { provider: providerName })
						: t("metadataSource.unsupported")}
				</span>
				{canBind && sourceKey && (
					<>
						<Button
							size="sm"
							variant="secondary"
							className="h-7 px-2.5 text-xs"
							onClick={() => setBindingOpen(true)}
						>
							<Link2 className="size-3.5" aria-hidden="true" />
							{t("trackingBinding.linkAction")}
						</Button>
						<TrackingBindingDialog
							open={bindingOpen}
							onOpenChange={setBindingOpen}
							sourceKey={sourceKey}
							providerName={providerName}
							targetProvider={targetProvider}
						/>
					</>
				)}
			</div>
		);
	}
	if (state.disconnected)
		return (
			<Link to="/settings?section=account" className="text-sm underline">
				{t("metadataSource.connect")}
			</Link>
		);
	const entry = snapshot?.entry;
	const hasSnapshot = snapshot !== undefined && snapshot.fetchedAt !== null;
	const unavailable = Boolean(!hasSnapshot && (state.error || snapshot?.error));
	const pending = !hasSnapshot && !unavailable && !state.reconnect;
	const episodeOffset = state.binding?.episodeOffset ?? 0;
	const total =
		episodeCount === undefined && episodeOffset === 0
			? entry?.episodeCount
			: episodeCount;
	const offsetSuffix =
		state.binding && state.binding.episodeOffset !== 0
			? state.binding.episodeOffset > 0
				? ` (+${state.binding.episodeOffset})`
				: ` (${state.binding.episodeOffset})`
			: "";
	return (
		<section
			aria-label={t("trackingList.viewingState")}
			className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs"
		>
			<span className="font-medium text-muted-foreground">{providerName}</span>
			{entry ? (
				<>
					<StatusBadge tone={viewingTone(entry.status)}>
						{t(`trackingList.statuses.${entry.status}`)}
					</StatusBadge>
					<span className="font-semibold tabular-nums">
						{compactViewingProgress({
							progress: sourceEpisodeProgress(
								entry.progress,
								episodeOffset,
								total,
							),
							aired: airedEpisodeCount,
							total,
						})}
					</span>
				</>
			) : pending ? (
				<span
					role="status"
					aria-label={t("trackingList.notLoaded")}
					className="flex items-center gap-2"
				>
					<Skeleton className="h-5 w-20 rounded-full" />
					<Skeleton className="h-4 w-16" />
				</span>
			) : hasSnapshot && !unavailable && !state.reconnect ? (
				<span className="text-xs text-muted-foreground">
					{t(
						standalone
							? "trackingList.localUntracked"
							: "trackingList.untracked",
					)}
				</span>
			) : null}
			{state.reconnect && (
				<Tooltip content={t("trackingList.reconnect")}>
					<Link
						to="/settings"
						className="inline-flex items-center gap-1 text-sm text-warning underline"
					>
						<Link2 className="size-4" aria-hidden="true" />
						{t("trackingList.reconnectAction")}
					</Link>
				</Tooltip>
			)}
			{unavailable && !state.reconnect && (
				<span role="alert" className="supporting-text">
					{t("trackingList.unavailable")}
				</span>
			)}
			{(supportsRefresh || state.error) && (
				<Tooltip
					openOnClick
					content={
						<TrackingRefreshHint
							snapshot={snapshot}
							refreshing={state.refreshing}
						/>
					}
				>
					<Button
						size="icon"
						variant="ghost"
						className="size-7 text-muted-foreground"
						aria-label={t(
							state.error && (!supportsRefresh || !hasSnapshot)
								? "actions.retry"
								: "trackingList.refresh",
						)}
						aria-busy={state.refreshing}
						aria-disabled={state.refreshing || state.reconnect}
						onClick={() => {
							if (!state.refreshing && !state.reconnect) {
								if (!hasSnapshot || state.error) state.retry();
								else (state.refresh ?? state.retry)();
							}
						}}
					>
						<RefreshCw
							className={
								state.refreshing
									? "size-3.5 motion-safe:animate-spin"
									: "size-3.5"
							}
							aria-hidden="true"
						/>
					</Button>
				</Tooltip>
			)}
			{state.mediaId && (
				<ViewingEditor
					key={snapshot?.generation}
					state={state}
					mediaId={state.mediaId}
				/>
			)}
			{canBind && sourceKey && crossProviderMode && (
				<>
					<Button
						size="sm"
						variant="ghost"
						className="h-7 px-2 text-xs text-muted-foreground"
						aria-label={t("trackingBinding.manageLabel", {
							provider: providerName,
						})}
						onClick={() => setBindingOpen(true)}
					>
						<Link2 className="size-3.5" aria-hidden="true" />
						{t(
							crossProviderMode === "manual"
								? "trackingBinding.manualBadge"
								: "trackingBinding.autoBadge",
						)}
						{offsetSuffix}
					</Button>
					<TrackingBindingDialog
						open={bindingOpen}
						onOpenChange={setBindingOpen}
						sourceKey={sourceKey}
						providerName={providerName}
						targetProvider={targetProvider}
					/>
				</>
			)}
		</section>
	);
}

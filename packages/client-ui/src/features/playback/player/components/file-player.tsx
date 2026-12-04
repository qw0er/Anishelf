import { ArrowLeft, Play, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { FileResponse } from "../../../../shared/api/contracts.js";
import { QueryScope } from "../../../../shared/api/queries.js";
import {
	Button,
	buttonStyles,
} from "../../../../shared/components/ui/button.js";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "../../../../shared/components/ui/dialog.js";
import { Skeleton } from "../../../../shared/components/ui/skeleton.js";
import { Tooltip } from "../../../../shared/components/ui/tooltip.js";
import { directoryPath } from "../../../../shared/navigation.js";
import type { NextEpisodeAction, PlaybackUiSlots } from "../../public.js";
import { usePlaybackController } from "../hooks/use-playback-controller.js";

import { PlaybackActionsMenu } from "./external-player-menu.js";
import { PlaybackVersionSelection } from "./version-selection.js";
import VideoPlayer from "./video-player.js";

export function PlayerHeader({
	title,
	returnDirectoryId,
	returnTo,
}: {
	title?: string;
	returnDirectoryId: string;
	returnTo: string | null;
}) {
	const { t } = useTranslation();
	const backLabel = t(
		returnTo ? "anime.backToDetail" : "navigation.backToFiles",
	);
	return (
		<header className="flex min-w-0 items-center gap-2">
			<Tooltip content={backLabel}>
				<Link
					className={buttonStyles("ghost", "size-11 shrink-0 p-0")}
					aria-label={backLabel}
					to={returnTo ?? directoryPath(returnDirectoryId)}
				>
					<ArrowLeft size={20} aria-hidden="true" />
				</Link>
			</Tooltip>
			{title ? (
				<h1 className="line-clamp-2 min-w-0 break-all text-base font-semibold sm:text-xl">
					{title}
				</h1>
			) : (
				<Skeleton className="h-6 w-48" />
			)}
		</header>
	);
}

export default function FilePlayer({
	data,
	displayMetadata,
	autoPlay = false,
	returnDirectoryId,
	returnTo,
	onRetry,
	onProgressFlushed,
	slots,
}: {
	data: FileResponse;
	autoPlay?: boolean;
	displayMetadata?:
		| { title: string; sourceVersion: string; artworkUrl?: string | undefined }
		| undefined;
	returnDirectoryId: string | null;
	returnTo?: string | null;
	onRetry(): void;
	onProgressFlushed?(): void;
	slots?: PlaybackUiSlots;
}) {
	const { t } = useTranslation();
	const {
		audio,
		audioValid,
		playback,
		selection,
		source,
		active,
		selectedAssetId,
		sourceScope,
		selectAudio,
		selectAsset,
		tryOrigin,
		onAssetsChanged,
		recheck,
	} = usePlaybackController(data, { autoPlay, onProgressFlushed });
	const metadata =
		displayMetadata &&
		(!source || displayMetadata.sourceVersion === source.sourceVersion)
			? displayMetadata
			: undefined;
	const title = metadata?.title ?? data.file.name;
	const blocked = !selection.loading && !active;
	const [optionsOpen, setOptionsOpen] = useState(false);
	const preparationAction = slots?.renderPreparation({
		key: data.file.id,
		fileId: data.file.id,
		source,
		onRecheck: recheck,
		onAssetsChanged,
		showLabel: true,
	});
	return (
		<section
			className="flex min-w-0 flex-col gap-3 sm:gap-4"
			aria-label={t("player.label")}
		>
			<PlayerHeader
				title={title}
				returnDirectoryId={returnDirectoryId || data.file.parentId}
				returnTo={returnTo ?? null}
			/>
			{selection.loading && (
				<div role="status" aria-label={t("loading.generic")}>
					<Skeleton className="aspect-video w-full" />
				</div>
			)}
			{blocked && (
				<section
					className="surface-panel space-y-3"
					aria-labelledby="playback-unavailable-title"
				>
					<h2
						id="playback-unavailable-title"
						className="section-title-prominent"
					>
						{t("player.unavailableTitle")}
					</h2>
					<p role="status" className="text-sm text-muted-foreground">
						{t(
							!audioValid
								? "audioTracks.invalidSelection"
								: selection.error
									? "player.unavailableTitle"
									: selection.runtimeFailure
										? `player.failures.${selection.runtimeFailure.reason}`
										: "player.noMatchingAsset",
						)}
					</p>
					<div className="action-row">
						<Button variant="outline" onClick={recheck}>
							<RefreshCw className="size-4" aria-hidden="true" />
							{t("actions.retry")}
						</Button>
						<Button variant="outline" onClick={tryOrigin}>
							<Play className="size-4 fill-current" aria-hidden="true" />
							{t("player.assets.original")}
						</Button>
						{preparationAction}
					</div>
				</section>
			)}
			{active && source && (
				<PlaybackSurface
					fileId={data.file.id}
					sourceVersion={source.sourceVersion}
					slots={slots}
					renderPlayer={(nextEpisode) =>
						playback.session?.sourceVersion === source.sourceVersion ? (
							<div className="cinema-stage">
								<QueryScope value={sourceScope}>
									<VideoPlayer
										key={JSON.stringify([
											source.sourceVersion,
											active.asset.id,
											active.asset.revision,
											active.resource.url,
											playback.session.progress.generation,
										])}
										fileId={data.file.id}
										displayTitle={title}
										artworkUrl={metadata?.artworkUrl}
										active={active}
										sourceVersion={source.sourceVersion}
										silent={audio === "none"}
										bind={playback.bind}
										startContinuation={playback.startContinuation}
										nextEpisode={nextEpisode}
										onPlaybackFailure={selection.failed}
										onPlaybackRecovered={selection.recovered}
										onReselect={recheck}
										onAudioChange={selectAudio}
									/>
								</QueryScope>
							</div>
						) : playback.session ? (
							<div className="surface-panel space-y-3">
								<p role="status">{t("errors.api.PLAYBACK_CONFLICT")}</p>
								<Button variant="outline" onClick={onRetry}>
									{t("actions.retry")}
								</Button>
							</div>
						) : (
							<Skeleton className="aspect-video w-full rounded-2xl" />
						)
					}
				/>
			)}

			<div className="player-action-bar pt-1">
				{active && (
					<button
						type="button"
						onClick={() => setOptionsOpen(true)}
						className="inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-lg px-1 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
					>
						<span className="truncate">
							{t(`player.assets.${active.asset.kind}`)}
							{active.asset.video?.codec
								? ` · ${active.asset.video.codec.toUpperCase()}`
								: ""}
							{active.audio
								? ` / ${
										active.asset.audioTracks
											.find(
												(track) =>
													track.stream.index === active.audio?.streamIndex,
											)
											?.stream.codec?.toUpperCase() ?? t("audioTracks.none")
									}`
								: ""}
						</span>
					</button>
				)}
				<div className="player-action-group">
					{playback.session &&
						slots?.renderViewing?.({
							fileId: data.file.id,
							sourceVersion: playback.session.sourceVersion,
						})}
					<PlaybackActionsMenu
						key={`actions:${data.file.id}`}
						fileId={data.file.id}
						episode={!!displayMetadata}
						cacheTarget={{
							fileId: data.file.id,
							name: data.file.name,
							...(data.file.sourceVersion
								? { sourceVersion: data.file.sourceVersion }
								: {}),
						}}
						onOptions={() => setOptionsOpen(true)}
						onRetry={() => {
							console.info("[playback] Manual playback retry requested.");
							onRetry();
						}}
					/>
				</div>
			</div>
			<Dialog open={optionsOpen} onOpenChange={setOptionsOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>{t("player.options")}</DialogTitle>
					</DialogHeader>
					<p className="break-all text-sm text-muted-foreground">
						{data.file.name}
					</p>
					{active && (
						<p className="text-sm text-muted-foreground">
							{t(`player.assets.${active.asset.kind}`)} ·{" "}
							{active.asset.video?.codec?.toUpperCase()} /{" "}
							{active.asset.audioTracks
								.find(
									(track) => track.stream.index === active.audio?.streamIndex,
								)
								?.stream.codec?.toUpperCase() ?? t("audioTracks.none")}
						</p>
					)}
					{source && (
						<PlaybackVersionSelection
							source={source}
							audioStreamIndex={
								selection.selection?.resolvedAudioStreamIndex ?? null
							}
							selectedAssetId={selectedAssetId}
							onSelect={selectAsset}
						/>
					)}
					<div className="action-row">{!blocked && preparationAction}</div>
				</DialogContent>
			</Dialog>
		</section>
	);
}

function PlaybackSurface({
	fileId,
	sourceVersion,
	slots,
	renderPlayer,
}: {
	fileId: string;
	sourceVersion: string;
	slots: PlaybackUiSlots | undefined;
	renderPlayer(next?: NextEpisodeAction): React.ReactNode;
}) {
	return slots?.renderContinuation
		? slots.renderContinuation({ fileId, sourceVersion, renderPlayer })
		: renderPlayer();
}

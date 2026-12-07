import type { OfflineCacheTarget } from "@anishelf/contracts/offline-cache";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
	ChevronRight,
	Ellipsis,
	ExternalLink,
	Link2,
	RefreshCw,
	Settings,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useQueryScope } from "../../../../shared/api/queries.js";
import { Button } from "../../../../shared/components/ui/button.js";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSub,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "../../../../shared/components/ui/dropdown-menu.js";
import { ExternalPlayerLink } from "../../../../shared/components/ui/external-link.js";
import { Spinner } from "../../../../shared/components/ui/spinner.js";
import { toast } from "../../../../shared/components/ui/toast.js";
import { Tooltip } from "../../../../shared/components/ui/tooltip.js";
import type { ExternalPlayer } from "../../../../shared/platform.js";
import { useExternalPlayers } from "../../../settings/public.js";
import { CacheMenuItem } from "../../offline/public.js";
import { resolveMediaLink } from "../media-link.js";
import MediaLink from "./media-link.js";

function ExternalPlayerSubmenu({ fileId }: { fileId: string }) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const client = useQueryClient();
	const scope = useQueryScope();
	const catalog = useExternalPlayers();
	const players = [...catalog.presets, ...catalog.custom];
	const [launchingId, setLaunchingId] = useState<string | null>(null);
	const media = useQuery({
		queryKey: ["external-player-media", scope, fileId],
		queryFn: ({ signal }) =>
			resolveMediaLink(fileId, { signal }, client, scope),
		enabled: open,
		staleTime: 0,
		retry: false,
	});
	const available = media.data && !media.isFetching && !media.error;
	const target =
		available && media.data
			? { url: media.data.url, mimeType: media.data.mimeType }
			: null;

	async function launch(player: ExternalPlayer) {
		if (!target || launchingId) return;
		setLaunchingId(player.id);
		try {
			await catalog.launch(player, target);
		} catch {
			console.warn("[Playback] External player could not be started.", {
				playerId: player.id,
				mode: catalog.mode,
			});
			toast.add({
				id: `external-player-launch:${fileId}`,
				type: "error",
				title: t("externalPlayers.launchFailed"),
			});
		} finally {
			setLaunchingId(null);
		}
	}
	useEffect(() => {
		if (open && media.error)
			toast.add({
				id: `external-player:${fileId}`,
				type: "error",
				title: t("player.mediaLinkError"),
			});
	}, [open, media.error, fileId, t]);
	return (
		<DropdownMenuSub open={open} onOpenChange={setOpen}>
			<DropdownMenuSubTrigger>
				{media.isFetching ? (
					<Spinner />
				) : (
					<ExternalLink size={16} aria-hidden="true" />
				)}
				{t("externalPlayers.open")}
				<ChevronRight className="ml-auto size-4" aria-hidden="true" />
			</DropdownMenuSubTrigger>
			<DropdownMenuContent submenu>
				{players.map((player) => {
					const launching = launchingId === player.id;
					const disabled = !target || launchingId !== null;
					const content = (
						<>
							{launching ? (
								<Spinner />
							) : (
								<ExternalLink size={16} aria-hidden="true" />
							)}
							<span className="min-w-0 break-all">{player.name}</span>
						</>
					);
					return catalog.mode === "command" ? (
						<DropdownMenuItem
							key={player.id}
							disabled={disabled}
							label={player.name}
							onClick={() => void launch(player)}
						>
							{content}
						</DropdownMenuItem>
					) : (
						<DropdownMenuItem
							key={player.id}
							disabled={disabled}
							label={player.name}
							render={
								<ExternalPlayerLink
									href={target ? catalog.link?.(player, target) : undefined}
									onLaunch={target ? () => void launch(player) : undefined}
								/>
							}
						>
							{content}
						</DropdownMenuItem>
					);
				})}
				{open && media.error && (
					<DropdownMenuItem
						closeOnClick={false}
						onClick={() => void media.refetch()}
					>
						<RefreshCw size={16} aria-hidden="true" />
						{t("actions.retry")}
					</DropdownMenuItem>
				)}
				<DropdownMenuItem
					render={<Link to="/settings?section=playback" />}
					onClick={() =>
						console.info("[Playback] External player settings requested.")
					}
				>
					<Settings size={16} aria-hidden="true" />
					{t("externalPlayers.manage")}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenuSub>
	);
}

export function PlaybackActionsMenu({
	fileId,
	cacheTarget,
	episode = false,
	onOptions,
	onRetry,
}: {
	fileId: string;
	cacheTarget?: OfflineCacheTarget;
	episode?: boolean;
	onOptions?(): void;
	onRetry?(): void;
}) {
	const { t } = useTranslation();
	return (
		<DropdownMenu>
			<Tooltip content={t("externalPlayers.moreActions")}>
				<DropdownMenuTrigger
					render={
						<Button
							variant="outline"
							className="player-action"
							aria-label={t("externalPlayers.moreActions")}
						/>
					}
				>
					<Ellipsis size={16} className="shrink-0" aria-hidden="true" />
					<span className="player-action-label">{t("player.more")}</span>
				</DropdownMenuTrigger>
			</Tooltip>
			<DropdownMenuContent>
				{onOptions && (
					<DropdownMenuItem onClick={onOptions}>
						<Settings size={16} aria-hidden="true" />
						{t("player.options")}
					</DropdownMenuItem>
				)}
				{onRetry && (
					<DropdownMenuItem onClick={onRetry}>
						<RefreshCw size={16} aria-hidden="true" />
						{t("player.retry")}
					</DropdownMenuItem>
				)}
				<CacheMenuItem {...(cacheTarget ?? { fileId })} episode={episode} />
				<FileLinkMenuItems fileId={fileId} />
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

export function FileLinkMenuItems({ fileId }: { fileId: string }) {
	const { t } = useTranslation();
	return (
		<DropdownMenuSub>
			<DropdownMenuSubTrigger>
				<Link2 size={16} aria-hidden="true" />
				{t("player.mediaLinkLabel")}
				<ChevronRight className="ml-auto size-4" aria-hidden="true" />
			</DropdownMenuSubTrigger>
			<DropdownMenuContent submenu>
				<ExternalPlayerSubmenu fileId={fileId} />
				<MediaLink fileId={fileId} menuItem />
				<MediaLink fileId={fileId} menuItem download />
				<MediaLink fileId={fileId} menuItem playlist />
			</DropdownMenuContent>
		</DropdownMenuSub>
	);
}

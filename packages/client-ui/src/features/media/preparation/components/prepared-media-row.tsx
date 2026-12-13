import { FolderOpen, Play, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { PreparedMediaItem } from "../../../../shared/api/contracts.js";
import {
	Button,
	buttonStyles,
} from "../../../../shared/components/ui/button.js";
import { Checkbox } from "../../../../shared/components/ui/checkbox.js";
import { DropdownMenuItem } from "../../../../shared/components/ui/dropdown-menu.js";
import {
	RowActionsMenu,
	RowMenuTarget,
} from "../../../../shared/components/ui/row-actions-menu.js";
import { Tooltip } from "../../../../shared/components/ui/tooltip.js";
import { formatDateTime } from "../../../../shared/lib/time.js";
import { formatFileSize } from "../../../resources/public.js";

function watchPath(item: PreparedMediaItem) {
	const query = new URLSearchParams({
		version: item.sourceVersion,
		asset: item.id,
		audio: item.audioStreamIndices.length
			? String(item.audioStreamIndices[0])
			: "none",
	});
	return `/files/${encodeURIComponent(item.fileId)}?${query}`;
}

export function PreparedMediaRow({
	item,
	selecting,
	selected,
	busy,
	onSelect,
	onDelete,
}: {
	item: PreparedMediaItem;
	selecting: boolean;
	selected: boolean;
	busy: boolean;
	onSelect(checked: boolean): void;
	onDelete(): void;
}) {
	const { t, i18n } = useTranslation();
	const ready = item.status === "ready";
	const deleteDisabled = busy || Boolean(item.deleteBlockedReason);
	const sourcePath = `/files/${encodeURIComponent(item.fileId)}/locate`;
	return (
		<RowMenuTarget
			className={`grid items-center gap-x-3 gap-y-2 py-3 ${
				selecting
					? "grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[auto_minmax(0,1fr)_auto]"
					: "grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto]"
			}`}
		>
			<RowActionsMenu>
				{ready && (
					<DropdownMenuItem render={<Link to={watchPath(item)} />}>
						<Play size={16} className="fill-current" aria-hidden="true" />
						{t("preparedMedia.watch")}
					</DropdownMenuItem>
				)}
				<DropdownMenuItem render={<Link to={sourcePath} />}>
					<FolderOpen size={16} aria-hidden="true" />
					{t("preparedMedia.locate")}
				</DropdownMenuItem>
				<DropdownMenuItem
					disabled={deleteDisabled}
					variant="destructive"
					onClick={onDelete}
				>
					<Trash2 size={16} aria-hidden="true" />
					{t("preparedMedia.delete")}
				</DropdownMenuItem>
			</RowActionsMenu>
			{selecting && (
				<Checkbox
					className="size-5 shrink-0"
					aria-label={t("preparedMedia.select", {
						name: item.filename,
					})}
					checked={selected}
					disabled={deleteDisabled}
					onCheckedChange={onSelect}
				/>
			)}
			<div className="min-w-0 flex-1 space-y-1">
				<Tooltip
					openOnClick
					content={
						<div className="space-y-1 break-all">
							<p>{item.sourcePath}</p>
							<p>{formatDateTime(item.createdAtMs, i18n.language)}</p>
						</div>
					}
				>
					<button
						type="button"
						className="block w-full truncate rounded text-left list-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
						aria-label={item.filename}
					>
						{item.filename}
					</button>
				</Tooltip>
				<p className="break-words text-xs text-muted-foreground">
					{item.profileName} ·{" "}
					{item.audioStreamIndices.length
						? t("preparedMedia.audio", {
								count: item.audioStreamIndices.length,
							})
						: t("audioTracks.none")}{" "}
					· {formatFileSize(item.sizeBytes, i18n.language)} ·{" "}
					{t(`preparedMedia.states.${item.status}`)}
					{item.deleteBlockedReason &&
						` · ${t(`preparedMedia.blocked.${item.deleteBlockedReason}`)}`}
				</p>
			</div>
			<div
				className={`flex items-center justify-end gap-1.5 ${selecting ? "col-start-2 sm:col-start-auto" : ""}`}
			>
				<Tooltip content={t("preparedMedia.watch")}>
					{ready ? (
						<Link
							className={buttonStyles("secondary", undefined, "icon")}
							aria-label={t("preparedMedia.watch")}
							to={watchPath(item)}
						>
							<Play className="fill-current" aria-hidden="true" />
						</Link>
					) : (
						<Button
							size="icon"
							variant="ghost"
							disabled
							aria-label={t("preparedMedia.watch")}
						>
							<Play className="fill-current" aria-hidden="true" />
						</Button>
					)}
				</Tooltip>
				<Tooltip content={t("preparedMedia.locate")}>
					<Link
						className={buttonStyles("ghost", undefined, "icon")}
						aria-label={t("preparedMedia.locate")}
						to={sourcePath}
					>
						<FolderOpen aria-hidden="true" />
					</Link>
				</Tooltip>
				<Tooltip content={t("preparedMedia.delete")}>
					<Button
						size="icon"
						variant="ghost"
						aria-label={t("preparedMedia.delete")}
						disabled={deleteDisabled}
						onClick={onDelete}
					>
						<Trash2 aria-hidden="true" />
					</Button>
				</Tooltip>
			</div>
		</RowMenuTarget>
	);
}

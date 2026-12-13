import { Film } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFilePreparations } from "../../features/media/public.js";
import { PreparationFileMenuItems } from "../../features/media/ui.js";
import {
	CacheMenuItem,
	FileLinkMenuItems,
} from "../../features/playback/ui.js";

import type { PreparationSummaryResponse } from "../../shared/api/contracts.js";
import { Button } from "../../shared/components/ui/button.js";
import {
	RowActionsMenu,
	RowActionsTrigger,
} from "../../shared/components/ui/row-actions-menu.js";
import { Tooltip } from "../../shared/components/ui/tooltip.js";

export function FileActions({
	fileId,
	fileName,
	episode = false,
	sourceVersion,
	summary,
	identification,
	identificationMenu,
	managementMenu,
	disabled = false,
}: {
	fileId: string;
	fileName?: string | undefined;
	episode?: boolean;
	sourceVersion?: string;
	disabled?: boolean;
	identification?: ReactNode;
	identificationMenu?: ReactNode;
	managementMenu?: ReactNode;
	summary?: PreparationSummaryResponse["files"][number] | undefined;
}) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const published =
		sourceVersion !== undefined &&
		summary?.versions.some(
			(v) => v.sourceVersion === sourceVersion && v.publishedCopies > 0,
		);
	return (
		<>
			{identification}
			{published && (
				<Tooltip content={t("preparation.published")}>
					<Button
						variant="ghost"
						size="icon"
						aria-label={t("preparation.published")}
						onClick={() => setOpen(true)}
					>
						<Film className="size-4" aria-hidden="true" />
					</Button>
				</Tooltip>
			)}
			<RowActionsMenu
				open={open}
				onOpenChange={setOpen}
				disabled={disabled}
				trigger={<RowActionsTrigger label={t("library.fileActions")} />}
			>
				{(visible) => (
					<FileActionItems
						fileId={fileId}
						fileName={fileName}
						episode={episode}
						sourceVersion={sourceVersion}
						enabled={visible}
						identificationMenu={identificationMenu}
						managementMenu={managementMenu}
					/>
				)}
			</RowActionsMenu>
		</>
	);
}

function FileActionItems({
	fileId,
	fileName,
	episode,
	sourceVersion,
	enabled,
	identificationMenu,
	managementMenu,
}: {
	fileId: string;
	fileName?: string | undefined;
	episode: boolean;
	sourceVersion?: string | undefined;
	enabled: boolean;
	identificationMenu?: ReactNode;
	managementMenu?: ReactNode;
}) {
	const list = useFilePreparations(fileId, enabled);
	return (
		<>
			{identificationMenu}
			<CacheMenuItem
				fileId={fileId}
				episode={episode}
				{...(sourceVersion ? { sourceVersion } : {})}
				{...(fileName ? { name: fileName } : {})}
			/>
			<FileLinkMenuItems fileId={fileId} />
			<PreparationFileMenuItems
				fileId={fileId}
				list={list}
				sourceVersion={sourceVersion}
				enabled={enabled}
			/>
			{managementMenu}
		</>
	);
}

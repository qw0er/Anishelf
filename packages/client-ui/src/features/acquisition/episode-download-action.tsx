import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type {
	EpisodeDownloadResult,
	ManualEpisodePreviewInput,
} from "../../shared/api/contracts.js";
import { Button } from "../../shared/components/ui/button.js";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "../../shared/components/ui/dialog.js";
import { toast } from "../../shared/components/ui/toast.js";
import { getErrorTranslationKey } from "../../shared/lib/error-translation.js";
import { invalidateAnimeQueries } from "../anime/public.js";
import {
	activityStatus,
	episodeActivityStatus,
	episodeNeedsAttention,
	isDiscoveryIncomplete,
} from "./activity-status.js";
import { DownloadActivityPanel } from "./download-activity.js";
import {
	downloadKeys,
	requestEpisodeDownload,
	retryDownload,
} from "./downloads-api.js";
import { ManualEpisodeDialog } from "./manual-episode-dialog.js";
import {
	currentEpisodeActivity,
	useWorkDownloadActivity,
} from "./work-download-activity.js";

export function EpisodeDownloadAction({
	workKey,
	workTitle,
	episode,
}: {
	workKey: string;
	workTitle?: string;
	episode: number;
}) {
	const { t } = useTranslation();
	const client = useQueryClient();
	const [open, setOpen] = useState(false);
	const [manual, setManual] = useState<{
		task?: ManualEpisodePreviewInput["task"];
	} | null>(null);
	const [commandId] = useState(() => crypto.randomUUID());
	const query = useWorkDownloadActivity(workKey);
	const item = currentEpisodeActivity(query.data?.items ?? []).get(episode);
	const canProvide = item?.canSupplyManualSource;
	const incomplete = item && isDiscoveryIncomplete(item.error);
	const attention = !!item && episodeNeedsAttention(item);
	const status = item ? episodeActivityStatus(item, t) : null;
	function accepted(result: EpisodeDownloadResult, manualSource: boolean) {
		console.info("[acquisition] Episode acquisition accepted.", {
			workKey,
			episode,
			intentId: result.intentId,
			existing: result.existing,
			manualSource,
		});
		void client.invalidateQueries({ queryKey: [...downloadKeys, workKey] });
		void invalidateAnimeQueries(client, "acquisition", workKey);
		toast.add({
			id: `episode-download:${workKey}:${episode}`,
			type: "info",
			title: t(
				result.existing
					? "acquisition.episode.existing"
					: manualSource
						? "acquisition.manual.queued"
						: "acquisition.episode.searching",
			),
			actionProps: {
				children: t("acquisition.episode.viewTask"),
				onClick: () => setOpen(true),
			},
		});
	}
	const mutation = useMutation({
		mutationFn: () => requestEpisodeDownload({ workKey, episode, commandId }),
		onSuccess: (result) => accepted(result, false),
		onError: (error) => {
			console.warn("[acquisition] Episode acquisition could not be accepted.", {
				workKey,
				episode,
			});
			toast.add({
				id: `episode-download:${workKey}:${episode}`,
				type: "error",
				title: t(getErrorTranslationKey(error) ?? "acquisition.episode.failed"),
				actionProps: {
					children: t("actions.retry"),
					onClick: () => mutation.mutate(),
				},
			});
		},
	});
	const retry = useMutation({
		mutationFn: (task: { id: string; revision: string }) =>
			retryDownload(task.id, task.revision, "acquisition"),
		onSuccess: () =>
			void client.invalidateQueries({ queryKey: [...downloadKeys, workKey] }),
		onError: () =>
			toast.add({
				type: "error",
				title: t("acquisition.activity.retryFailed"),
			}),
	});
	return (
		<>
			{item && canProvide && !incomplete && (
				<Button
					size="sm"
					variant="ghost"
					onClick={() =>
						setManual({ task: { id: item.id, revision: item.revision } })
					}
				>
					{t("acquisition.batch.provide")}
				</Button>
			)}
			{item && incomplete && item.canRetryAcquisition && (
				<Button
					size="sm"
					variant="ghost"
					disabled={retry.isPending}
					onClick={() => retry.mutate(item)}
				>
					{t("actions.retry")}
				</Button>
			)}
			<Button
				variant="ghost"
				className="episode-primary-action min-w-0 justify-center px-3 tabular-nums max-sm:w-auto max-sm:max-w-32 max-sm:px-2"
				disabled={mutation.isPending || (query.isPending && !item)}
				aria-busy={mutation.isPending}
				aria-label={
					item
						? `${t("acquisition.episode.taskLabel", { episode })}: ${activityStatus(item, t)}`
						: t("acquisition.episode.downloadLabel", { episode })
				}
				onClick={() => {
					if (item || query.isError) {
						setOpen(true);
						console.info("[acquisition] Episode task details opened.", {
							workKey,
							episode,
						});
					} else mutation.mutate();
				}}
			>
				{(attention || query.isError) && (
					<TriangleAlert
						className="size-4 shrink-0 text-destructive"
						aria-hidden="true"
					/>
				)}
				{!item && !query.isError && (
					<Download className="size-4 shrink-0" aria-hidden="true" />
				)}
				<span className="min-w-0 truncate">
					{query.isError && !item
						? t("acquisition.episode.statusUnknown")
						: mutation.isPending || query.isPending
							? t("acquisition.episode.compactWaiting")
							: query.isError && status
								? `${status} · ${t("acquisition.episode.stale")}`
								: (status ?? t("acquisition.episode.downloadAction"))}
				</span>
			</Button>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="max-h-[85dvh] overflow-y-auto">
					<DialogHeader>
						<DialogTitle>
							{t("acquisition.episode.taskTitle", { episode })}
						</DialogTitle>
					</DialogHeader>
					<DownloadActivityPanel
						workKey={workKey}
						episode={episode}
						view={{ subscription: null }}
						reason={(code) =>
							t(`acquisition.activity.errors.${code}`, {
								defaultValue: t("acquisition.activity.errorFallback"),
							})
						}
						onConfigure={() => {}}
						onManualSource={(task) => {
							setOpen(false);
							setManual({ task });
						}}
					/>
				</DialogContent>
			</Dialog>
			{manual && (
				<ManualEpisodeDialog
					workKey={workKey}
					episode={episode}
					{...(workTitle ? { workTitle } : {})}
					task={manual.task}
					onClose={() => setManual(null)}
					onAccepted={(result: EpisodeDownloadResult) => {
						setManual(null);
						accepted(result, true);
					}}
				/>
			)}
		</>
	);
}

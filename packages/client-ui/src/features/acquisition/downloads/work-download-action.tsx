import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { v4 as uuidv4 } from "uuid";
import type { EpisodeBatchResult } from "../../../shared/api/contracts.js";
import { Button } from "../../../shared/components/ui/button.js";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../../../shared/components/ui/dialog.js";
import { getErrorTranslationKey } from "../../../shared/lib/error-translation.js";
import { invalidateAnimeQueries } from "../../anime/public.js";
import { isDiscoveryIncomplete } from "./activity-status.js";
import { downloadKeys, requestEpisodeBatch } from "./downloads-api.js";
import { ManualEpisodeDialog } from "./manual-episode-dialog.js";
import {
	currentEpisodeActivity,
	hasActiveDownload,
	useWorkDownloadActivity,
} from "./work-download-activity.js";

export function WorkDownloadAction({
	workKey,
	workTitle,
	missing,
}: {
	workKey: string;
	workTitle?: string;
	missing: number[];
}) {
	const { t } = useTranslation();
	const client = useQueryClient();
	const [open, setOpen] = useState(false);
	const [selected, setSelected] = useState<number[]>([]);
	const [manual, setManual] = useState<number[] | null>(null);
	const [requests, setRequests] = useState<EpisodeBatchResult["items"]>([]);
	const command = useRef<{ scope: string; id: string } | null>(null);
	const activity = useWorkDownloadActivity(workKey, open || manual !== null);
	const active = currentEpisodeActivity(activity.data?.items ?? []);
	const history = activity.data?.items ?? [];
	const byId = new Map(history.map((item) => [item.id, item]));
	const latest = history.reduce<(typeof history)[number] | undefined>(
		(latest, item) =>
			item.batchId && (!latest || item.createdAt > latest.createdAt)
				? item
				: latest,
		undefined,
	);
	const items =
		requests.length || !latest
			? requests
			: history
					.filter(({ batchId }) => batchId === latest.batchId)
					.map(({ episode, id }) => ({
						episode,
						intentId: id,
						existing: false,
					}))
					.sort((a, b) => a.episode - b.episode);
	const missingSet = new Set(missing);
	const eligible = missing.filter((episode) => {
		const item = active.get(episode);
		return !item || !hasActiveDownload(item);
	});
	const selectedSet = new Set(selected);
	const requested = eligible.filter((episode) => selectedSet.has(episode));
	const allSelected =
		eligible.length > 0 && requested.length === eligible.length;

	function accepted(result: EpisodeBatchResult, mode: "automatic" | "manual") {
		console.info("[acquisition] Episode download request accepted.", {
			workKey,
			mode,
			count: result.items.length,
		});
		const updated = new Set(result.items.map(({ episode }) => episode));
		setRequests((requests) =>
			[
				...(requests.length ? requests : items).filter(
					({ episode }) => !updated.has(episode),
				),
				...result.items,
			].sort((a, b) => a.episode - b.episode),
		);
		setSelected((values) => values.filter((episode) => !updated.has(episode)));
		void client.invalidateQueries({ queryKey: [...downloadKeys, workKey] });
		void invalidateAnimeQueries(client, "acquisition", workKey);
	}

	const download = useMutation({
		mutationFn: ({
			episodes,
			retry,
		}: {
			episodes: number[];
			retry?: boolean;
		}) => {
			const scope = JSON.stringify([episodes, retry]);
			if (command.current?.scope !== scope)
				command.current = { scope, id: uuidv4() };
			return requestEpisodeBatch({
				workKey,
				episodes,
				commandId: command.current.id,
				...(retry ? { retry } : {}),
			});
		},
		onSuccess: (result) => {
			command.current = null;
			accepted(result, "automatic");
		},
		onError: () =>
			console.warn("[acquisition] Episode download request failed.", {
				workKey,
			}),
	});

	const searching: number[] = [],
		found: number[] = [],
		noMatch: number[] = [],
		incomplete: number[] = [],
		skipped: number[] = [],
		attention: number[] = [];
	for (const { episode, intentId, existing } of items) {
		const item = intentId ? byId.get(intentId) : undefined;
		const replacement = active.get(episode);
		if (
			!intentId ||
			!missingSet.has(episode) ||
			item?.error === "already_available" ||
			(existing && item && hasActiveDownload(item)) ||
			item?.error === "episode_downloading" ||
			(replacement &&
				replacement.id !== intentId &&
				hasActiveDownload(replacement))
		)
			skipped.push(episode);
		else if (!item || item.state === "discovering") searching.push(episode);
		else if (item.error === "no_eligible_release") noMatch.push(episode);
		else if (item.canSupplyManualSource || isDiscoveryIncomplete(item.error))
			incomplete.push(episode);
		else if (
			item.error ||
			["blocked", "missing", "unknown"].includes(item.state)
		)
			attention.push(episode);
		else found.push(episode);
	}
	const remaining = [...noMatch, ...incomplete].sort((a, b) => a - b);

	if (!missing.length && !items.length) return null;
	return (
		<>
			<Button variant="outline" size="sm" onClick={() => setOpen(true)}>
				<Download aria-hidden="true" />
				{t("acquisition.batch.action")}
			</Button>
			<Dialog open={open && !manual} onOpenChange={setOpen}>
				<DialogContent className="flex max-h-[min(85dvh,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden">
					<DialogHeader className="shrink-0 px-7 pt-2 pb-4 sm:pr-8 sm:pl-0 sm:pt-0">
						<DialogTitle>{t("acquisition.batch.title")}</DialogTitle>
						{workTitle && (
							<DialogDescription className="wrap-anywhere">
								{workTitle}
							</DialogDescription>
						)}
					</DialogHeader>
					<div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-1 pb-3">
						{items.length > 0 && (
							<div className="space-y-2 border-b pb-3 text-sm">
								<div
									aria-live="polite"
									className="space-y-1 wrap-anywhere text-muted-foreground"
								>
									{(
										[
											["searchingEpisodes", searching],
											["foundEpisodes", found],
											["skippedEpisodes", skipped],
											["notFoundEpisodes", noMatch],
											["incompleteEpisodes", incomplete],
											["attentionEpisodes", attention],
										] as const
									).map(
										([key, episodes]) =>
											episodes.length > 0 && (
												<p key={key}>
													{t(`acquisition.batch.${key}`, {
														episodes: episodes.join(", "),
													})}
												</p>
											),
									)}
								</div>
								{remaining.length > 0 && (
									<div className="flex flex-wrap gap-2">
										<Button
											size="sm"
											variant={incomplete.length ? "outline" : "ghost"}
											disabled={download.isPending}
											onClick={() =>
												download.mutate({ episodes: remaining, retry: true })
											}
										>
											{t("acquisition.batch.retryRemaining")}
										</Button>
										<Button
											size="sm"
											variant={incomplete.length ? "ghost" : "outline"}
											disabled={download.isPending}
											onClick={() => setManual(remaining)}
										>
											{t("acquisition.batch.provide")}
										</Button>
									</div>
								)}
							</div>
						)}
						{activity.isError && (
							<p role="status" className="text-sm text-muted-foreground">
								{t("acquisition.activity.statusUnavailable")}{" "}
								<Button
									size="sm"
									variant="ghost"
									onClick={() => void activity.refetch()}
								>
									{t("actions.retry")}
								</Button>
							</p>
						)}
						{eligible.length > 0 && (
							<ul
								aria-label={t("acquisition.batch.eligibleEpisodes")}
								className="grid grid-cols-[repeat(auto-fill,minmax(2.875rem,1fr))] gap-2 p-0.5"
							>
								{eligible.map((episode) => {
									const checked = selectedSet.has(episode);
									return (
										<li key={episode} className="min-w-0">
											<Button
												variant={checked ? "accent-soft" : "secondary"}
												className="h-11 w-full border border-transparent px-0.5 tabular-nums aria-pressed:border-primary"
												aria-label={t("player.episodeTitle", {
													number: episode,
												})}
												aria-pressed={checked}
												disabled={download.isPending}
												onClick={() =>
													setSelected((values) =>
														checked
															? values.filter((value) => value !== episode)
															: [...values, episode],
													)
												}
											>
												{episode}
											</Button>
										</li>
									);
								})}
							</ul>
						)}
						{!eligible.length && !activity.isPending && (
							<p className="py-3 text-sm text-muted-foreground">
								{t("acquisition.batch.noMissing")}
							</p>
						)}
						{download.error && (
							<p role="alert" className="text-sm text-destructive">
								{t(
									getErrorTranslationKey(download.error) ??
										"acquisition.episode.failed",
								)}
							</p>
						)}
					</div>
					<div className="grid shrink-0 gap-2 border-t pt-3 sm:flex sm:flex-wrap sm:items-center">
						<div className="flex flex-wrap items-center gap-x-1">
							<p
								role="status"
								className="text-sm text-muted-foreground tabular-nums"
							>
								{t("acquisition.batch.selected", { count: requested.length })}
							</p>
							{eligible.length > 0 && (
								<Button
									size="sm"
									variant="ghost"
									aria-label={t(
										allSelected
											? "acquisition.batch.clear"
											: "acquisition.batch.selectAll",
									)}
									disabled={download.isPending}
									onClick={() => setSelected(allSelected ? [] : eligible)}
								>
									{t(
										allSelected
											? "acquisition.batch.clear"
											: "acquisition.batch.selectAllShort",
									)}
								</Button>
							)}
						</div>
						<div className="grid grid-cols-2 gap-2 sm:ml-auto sm:flex">
							<Button
								variant="outline"
								className="h-auto min-h-10 whitespace-normal px-3 py-2"
								disabled={download.isPending || !requested.length}
								onClick={() => setManual(requested)}
							>
								{t("acquisition.batch.provide")}
							</Button>
							<Button
								className="h-auto min-h-10 whitespace-normal px-3 py-2"
								aria-busy={download.isPending}
								disabled={download.isPending || !requested.length}
								onClick={() => download.mutate({ episodes: requested })}
							>
								{t(
									download.error ? "actions.retry" : "acquisition.batch.search",
								)}
							</Button>
						</div>
					</div>
				</DialogContent>
			</Dialog>
			{manual && (
				<ManualEpisodeDialog
					workKey={workKey}
					{...(workTitle ? { workTitle } : {})}
					episodes={manual}
					onClose={() => setManual(null)}
					onAccepted={(result: EpisodeBatchResult) => {
						accepted(result, "manual");
						setManual(null);
					}}
				/>
			)}
		</>
	);
}

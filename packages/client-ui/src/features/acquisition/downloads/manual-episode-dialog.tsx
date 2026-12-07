import { maximumAcquisitionTorrentBytes } from "@anishelf/contracts/schemas/downloads";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { v4 as uuidv4 } from "uuid";
import {
	ApiClientError,
	isRequestCancelled,
} from "../../../shared/api/client.js";
import type {
	EpisodeBatchResult,
	EpisodeDownloadResult,
	ManualBatchDownloadInput,
	ManualBatchPreviewResult,
	ManualEpisodeDownloadInput,
	ManualEpisodePreviewInput,
	ManualEpisodePreviewResult,
} from "../../../shared/api/contracts.js";
import { Button } from "../../../shared/components/ui/button.js";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../../../shared/components/ui/dialog.js";
import { Input } from "../../../shared/components/ui/input.js";
import {
	RadioGroup,
	RadioGroupItem,
} from "../../../shared/components/ui/radio-group.js";
import { getErrorTranslationKey } from "../../../shared/lib/error-translation.js";
import {
	previewManualBatch,
	previewManualEpisode,
	requestManualBatch,
	requestManualEpisode,
} from "./downloads-api.js";
import {
	EpisodeFileMapping,
	suggestedEpisodeMapping,
} from "./episode-file-mapping.js";

function readTorrent(file: File) {
	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			const data = String(reader.result);
			resolve(data.slice(data.indexOf(",") + 1));
		};
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(file);
	});
}

type ManualDialogScope =
	| {
			episode: number;
			task?: ManualEpisodePreviewInput["task"];
			onAccepted(result: EpisodeDownloadResult): void;
	  }
	| { episodes: number[]; onAccepted(result: EpisodeBatchResult): void };

export function ManualEpisodeDialog(
	props: {
		workKey: string;
		workTitle?: string;
		onClose(): void;
	} & ManualDialogScope,
) {
	const { workKey, workTitle, onClose } = props;
	const episode = "episode" in props ? props.episode : null;
	const { t } = useTranslation();
	const inputId = useId();
	const [magnet, setMagnet] = useState("");
	const [file, setFile] = useState<File | null>(null);
	const [preview, setPreview] = useState<Extract<
		ManualEpisodePreviewResult | ManualBatchPreviewResult,
		{ code: null }
	> | null>(null);
	const [videoIndex, setVideoIndex] = useState("");
	const [mapping, setMapping] = useState<Record<number, string>>({});
	const batchCommand = useRef<{ key: string; id: string } | null>(null);
	const [slowPreview, setSlowPreview] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const command = useRef<{
		previewId: string;
		index: number;
		id: string;
	} | null>(null);
	const request = useRef<AbortController | null>(null);
	const torrentInput = useRef<HTMLInputElement>(null);
	useEffect(() => () => request.current?.abort(), []);

	const inspect = useMutation({
		mutationFn: async () => {
			const controller = new AbortController();
			request.current = controller;
			setSlowPreview(false);
			const source: ManualEpisodePreviewInput["source"] = file
				? { kind: "torrent", base64: await readTorrent(file) }
				: { kind: "magnet", uri: magnet.trim() };
			controller.signal.throwIfAborted();
			const options = { signal: controller.signal };
			if ("episodes" in props)
				return previewManualBatch(
					{ workKey, episodes: props.episodes, source },
					options,
				);
			const { episode, task } = props;
			return previewManualEpisode(
				{ workKey, episode, source, ...(task ? { task } : {}) },
				options,
			);
		},
		onSuccess: (result) => {
			if (result.code !== null) {
				const key = `acquisition.manual.errors.${result.code}`;
				const shared = `acquisition.activity.errors.${result.code}`;
				setMessage(
					t([key, shared], {
						defaultValue: t("acquisition.manual.previewFailed"),
					}),
				);
				return;
			}
			setPreview(result);
			if ("episodes" in result) {
				setMapping(suggestedEpisodeMapping(result.videos));
				return;
			}
			const suggested = result.videos.filter((video) => video.suggested);
			const [choice] = suggested;
			if (suggested.length === 1 && choice) setVideoIndex(String(choice.index));
		},
		onError: (error) => {
			if (!isRequestCancelled(error))
				setMessage(
					t(
						getErrorTranslationKey(error) ?? "acquisition.manual.previewFailed",
					),
				);
		},
	});
	const submit = useMutation<
		EpisodeDownloadResult | EpisodeBatchResult,
		Error,
		ManualEpisodeDownloadInput | ManualBatchDownloadInput
	>({
		mutationFn: (
			input: ManualEpisodeDownloadInput | ManualBatchDownloadInput,
		) =>
			"selections" in input
				? requestManualBatch(input)
				: requestManualEpisode(input),
		onError: (error) => {
			const conflict =
				error instanceof ApiClientError &&
				error.code === "ACQUISITION_CONFLICT";
			if (conflict) setPreview(null);
			setMessage(
				t(
					conflict
						? "acquisition.manual.previewChanged"
						: (getErrorTranslationKey(error) ??
								"acquisition.manual.submitFailed"),
				),
			);
		},
	});
	useEffect(() => {
		if (!inspect.isPending || file) return;
		const timer = setTimeout(() => setSlowPreview(true), 10_000);
		return () => clearTimeout(timer);
	}, [inspect.isPending, file]);
	const busy = inspect.isPending || submit.isPending;
	const selected = preview?.videos.find(
		(video) => String(video.index) === videoIndex,
	);
	const title =
		(preview && "workTitle" in preview ? preview.workTitle : undefined) ??
		workTitle;
	function resetPreview() {
		setPreview(null);
		setVideoIndex("");
		setMapping({});
		setMessage(null);
	}
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !submit.isPending) onClose();
			}}
		>
			<DialogContent className="max-h-[85dvh] overflow-y-auto">
				<DialogHeader>
					<DialogTitle>
						{episode === null
							? t("acquisition.batch.provide")
							: t("acquisition.manual.title", { episode })}
					</DialogTitle>
					{title && (
						<DialogDescription className="wrap-anywhere">
							{title}
						</DialogDescription>
					)}
				</DialogHeader>
				<form
					className="space-y-4"
					onSubmit={(event) => {
						event.preventDefault();
						if (busy || (!magnet.trim() && !file)) return;
						resetPreview();
						if (
							file &&
							(file.size > maximumAcquisitionTorrentBytes || !file.size)
						) {
							setMessage(t("acquisition.manual.errors.torrent_too_large"));
							return;
						}
						inspect.mutate();
					}}
				>
					<div className="space-y-1.5 text-sm">
						<label htmlFor={`${inputId}-magnet`}>
							{t("acquisition.manual.magnet")}
						</label>
						<Input
							id={`${inputId}-magnet`}
							value={magnet}
							placeholder="magnet:?xt=…"
							maxLength={8192}
							disabled={busy}
							onChange={(event) => {
								setMagnet(event.target.value);
								setFile(null);
								if (torrentInput.current) torrentInput.current.value = "";
								resetPreview();
							}}
						/>
					</div>
					<div className="space-y-1.5 text-sm">
						<label htmlFor={`${inputId}-torrent`}>
							{t("acquisition.manual.torrent")}
						</label>
						<Input
							ref={torrentInput}
							id={`${inputId}-torrent`}
							type="file"
							accept=".torrent,application/x-bittorrent"
							disabled={busy}
							onChange={(event) => {
								const chosen = event.target.files?.[0];
								setFile(chosen ?? null);
								if (chosen) setMagnet("");
								resetPreview();
							}}
						/>
					</div>
					<Button
						type="submit"
						variant="outline"
						disabled={busy || (!file && !magnet.trim())}
						aria-busy={inspect.isPending}
					>
						{t(
							inspect.isPending
								? "acquisition.manual.inspecting"
								: "acquisition.manual.inspect",
						)}
					</Button>
					{inspect.isPending && (
						<Button
							type="button"
							variant="ghost"
							onClick={() => request.current?.abort()}
						>
							{t("actions.cancel")}
						</Button>
					)}
					{inspect.isPending && slowPreview && (
						<p role="status" className="text-sm text-muted-foreground">
							{t("acquisition.manual.waitingForMetadata")}
						</p>
					)}
				</form>
				{preview && "episodes" in preview && "episodes" in props && (
					<EpisodeFileMapping
						preview={preview}
						mapping={mapping}
						onChange={setMapping}
						busy={submit.isPending}
						onSubmit={(selections) => {
							setMessage(null);
							const key = JSON.stringify([preview.previewId, selections]);
							if (batchCommand.current?.key !== key)
								batchCommand.current = { key, id: uuidv4() };
							submit.mutate(
								{
									previewId: preview.previewId,
									selections,
									commandId: batchCommand.current.id,
								},
								{
									onSuccess: (result) => {
										if ("items" in result) props.onAccepted(result);
									},
								},
							);
						}}
					/>
				)}
				{preview && "episode" in preview && "episode" in props && (
					<div className="min-w-0 space-y-4">
						{(preview.videos.length > 1 || !preview.videos[0]?.suggested) && (
							<RadioGroup
								aria-label={t("acquisition.manual.chooseVideo")}
								value={videoIndex}
								onValueChange={(value) => {
									setVideoIndex(value);
									setMessage(null);
								}}
								disabled={busy}
								className="max-h-64 space-y-1 overflow-y-auto rounded-lg border p-2"
							>
								{preview.videos.map((video) => (
									<label
										key={video.index}
										className="touch-control flex items-start gap-2 rounded p-2 text-sm"
										htmlFor={`${inputId}-video-${video.index}`}
									>
										<RadioGroupItem
											id={`${inputId}-video-${video.index}`}
											value={String(video.index)}
										/>
										<span className="min-w-0 wrap-anywhere">
											{video.path}
											{video.suggested && (
												<span className="block text-xs text-muted-foreground">
													{t("acquisition.manual.suggested")}
												</span>
											)}
										</span>
									</label>
								))}
							</RadioGroup>
						)}
						{selected && (
							<div className="space-y-2 rounded-lg border bg-muted/40 p-3 wrap-anywhere">
								<dl className="min-w-0 space-y-2 text-sm">
									<div>
										<dt className="text-muted-foreground">
											{t("acquisition.manual.selectedVideo")}
										</dt>
										<dd className="font-medium">{selected.path}</dd>
									</div>
									<div>
										<dt className="text-muted-foreground">
											{t("acquisition.manual.targetEpisode")}
										</dt>
										<dd>{t("player.episodeTitle", { number: episode })}</dd>
									</div>
								</dl>
								{selected.subtitles.length > 0 && (
									<div className="space-y-1 text-xs text-muted-foreground">
										<p>{t("acquisition.manual.subtitles")}</p>
										<ul>
											{selected.subtitles.map((path) => (
												<li key={path}>{path}</li>
											))}
										</ul>
									</div>
								)}
							</div>
						)}
						<Button
							disabled={busy || !selected}
							aria-busy={submit.isPending}
							onClick={() => {
								if (!selected || busy) return;
								setMessage(null);
								const index = selected.index;
								if (
									command.current?.previewId !== preview.previewId ||
									command.current.index !== index
								)
									command.current = {
										previewId: preview.previewId,
										index,
										id: uuidv4(),
									};
								submit.mutate(
									{
										previewId: preview.previewId,
										videoIndex: index,
										commandId: command.current.id,
									},
									{
										onSuccess: (result) => {
											if ("intentId" in result) props.onAccepted(result);
										},
									},
								);
							}}
						>
							{t(
								submit.isPending
									? "acquisition.manual.submitting"
									: "acquisition.manual.title",
								{ episode },
							)}
						</Button>
					</div>
				)}
				{message && (
					<p role="alert" className="text-sm text-destructive">
						{message}
					</p>
				)}
			</DialogContent>
		</Dialog>
	);
}

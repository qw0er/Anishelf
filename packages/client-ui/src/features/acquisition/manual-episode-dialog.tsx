import { maximumAcquisitionTorrentBytes } from "@anishelf/contracts/schemas/downloads";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiClientError, isRequestCancelled } from "../../shared/api/client.js";
import type {
	EpisodeDownloadResult,
	ManualEpisodePreviewInput,
	ManualEpisodePreviewResult,
} from "../../shared/api/contracts.js";
import { Button } from "../../shared/components/ui/button.js";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "../../shared/components/ui/dialog.js";
import { Input } from "../../shared/components/ui/input.js";
import {
	RadioGroup,
	RadioGroupItem,
} from "../../shared/components/ui/radio-group.js";
import { getErrorTranslationKey } from "../../shared/lib/error-translation.js";
import { previewManualEpisode, requestManualEpisode } from "./downloads-api.js";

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

export function ManualEpisodeDialog({
	workKey,
	workTitle,
	episode,
	task,
	onClose,
	onAccepted,
}: {
	workKey: string;
	workTitle?: string;
	episode: number;
	task?: ManualEpisodePreviewInput["task"];
	onClose(): void;
	onAccepted(result: EpisodeDownloadResult): void;
}) {
	const { t } = useTranslation();
	const inputId = useId();
	const [magnet, setMagnet] = useState("");
	const [file, setFile] = useState<File | null>(null);
	const [preview, setPreview] = useState<Extract<
		ManualEpisodePreviewResult,
		{ code: null }
	> | null>(null);
	const [videoIndex, setVideoIndex] = useState("");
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
			const source: ManualEpisodePreviewInput["source"] = file
				? { kind: "torrent", base64: await readTorrent(file) }
				: { kind: "magnet", uri: magnet.trim() };
			controller.signal.throwIfAborted();
			return previewManualEpisode(
				{ workKey, episode, source, ...(task ? { task } : {}) },
				{ signal: controller.signal },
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
			const [only] = result.videos;
			if (result.videos.length === 1 && only) setVideoIndex(String(only.index));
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
	const submit = useMutation({
		mutationFn: requestManualEpisode,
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
	const busy = inspect.isPending || submit.isPending;
	const selected = preview?.videos.find(
		(video) => String(video.index) === videoIndex,
	);
	const title = preview?.workTitle ?? workTitle;
	function resetPreview() {
		setPreview(null);
		setVideoIndex("");
		setMessage(null);
	}
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !submit.isPending) onClose();
			}}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>
						{t("acquisition.manual.title", { episode })}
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
				</form>
				{preview && (
					<div className="min-w-0 space-y-4">
						{preview.videos.length > 1 && (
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
										id: crypto.randomUUID(),
									};
								submit.mutate(
									{
										previewId: preview.previewId,
										videoIndex: index,
										commandId: command.current.id,
									},
									{ onSuccess: onAccepted },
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

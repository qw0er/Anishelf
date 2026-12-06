import { useId } from "react";
import { useTranslation } from "react-i18next";
import type {
	ManualBatchDownloadInput,
	ManualBatchPreviewResult,
} from "../../../shared/api/contracts.js";
import { Button } from "../../../shared/components/ui/button.js";
import { Input } from "../../../shared/components/ui/input.js";

type Preview = Extract<ManualBatchPreviewResult, { code: null }>;

export function suggestedEpisodeMapping(videos: Preview["videos"]) {
	const counts = new Map<number, number>();
	for (const { suggestedEpisode } of videos) {
		if (suggestedEpisode !== null)
			counts.set(suggestedEpisode, (counts.get(suggestedEpisode) ?? 0) + 1);
	}
	return Object.fromEntries(
		videos.flatMap(({ index, suggestedEpisode }) =>
			suggestedEpisode !== null && counts.get(suggestedEpisode) === 1
				? [[index, String(suggestedEpisode)]]
				: [],
		),
	);
}

export function EpisodeFileMapping({
	preview,
	mapping,
	busy,
	onChange,
	onSubmit,
}: {
	preview: Preview;
	mapping: Record<number, string>;
	busy: boolean;
	onChange(value: Record<number, string>): void;
	onSubmit(value: ManualBatchDownloadInput["selections"]): void;
}) {
	const { t } = useTranslation();
	const fieldId = useId();
	const episodes = new Set(preview.episodes);
	const selections = preview.videos.flatMap(({ index }) =>
		mapping[index]
			? [{ videoIndex: index, episode: Number(mapping[index]) }]
			: [],
	);
	const valid =
		selections.every(({ episode }) => episodes.has(episode)) &&
		new Set(selections.map(({ episode }) => episode)).size ===
			selections.length;

	return (
		<div className="space-y-3">
			<p className="text-sm text-muted-foreground">
				{t("acquisition.batch.mappingHelp", {
					episodes: preview.episodes.join(", "),
				})}
			</p>
			<ul className="max-h-64 divide-y overflow-y-auto rounded-lg border">
				{preview.videos.map(({ index, path, subtitles }) => (
					<li key={index} className="px-3 py-2">
						<label
							htmlFor={`${fieldId}-${index}`}
							className="grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-3 text-sm"
						>
							<span className="wrap-anywhere">
								{path}
								{mapping[index] && subtitles.length > 0 && (
									<span className="block text-xs text-muted-foreground">
										{subtitles.join(", ")}
									</span>
								)}
							</span>
							<Input
								id={`${fieldId}-${index}`}
								aria-label={t("acquisition.batch.mapFile", { path })}
								type="number"
								min={1}
								max={10000}
								step={1}
								value={mapping[index] ?? ""}
								disabled={busy}
								onChange={(event) =>
									onChange({ ...mapping, [index]: event.target.value })
								}
							/>
						</label>
					</li>
				))}
			</ul>
			{!valid && (
				<p role="alert" className="text-sm text-destructive">
					{t("acquisition.batch.mappingInvalid")}
				</p>
			)}
			<Button
				disabled={busy || !valid || selections.length === 0}
				aria-busy={busy}
				onClick={() => onSubmit(selections)}
			>
				{busy
					? t("acquisition.manual.submitting")
					: t("acquisition.batch.submitMapped", { count: selections.length })}
			</Button>
		</div>
	);
}

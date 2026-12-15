import { posix } from "node:path";
import type { ManualBatchPreviewResult } from "@anishelf/contracts/http";
import { matchVideoSidecars } from "../../../../shared/video-sidecars.js";
import type {
	AcquisitionTarget,
	ReleaseAssessmentApi,
} from "../../../identification/public.js";
import type { TorrentManifest } from "../../torrent-clients/public.js";

export type ManualVideo = Extract<
	ManualBatchPreviewResult,
	{ code: null }
>["videos"][number];

export function mapManualPreview({
	manifest,
	videoFiles,
	episodes,
	target,
	assessment,
}: {
	manifest: TorrentManifest;
	videoFiles: TorrentManifest["files"];
	episodes: readonly number[];
	target: AcquisitionTarget;
	assessment: Pick<
		ReleaseAssessmentApi,
		"assessReleaseTitle" | "mapReleaseFiles"
	>;
}) {
	const subtitles = matchVideoSidecars(manifest.files, videoFiles);
	const requested = new Set(episodes);
	const roots = new Set(manifest.files.map(({ path }) => path.split("/")[0]));
	const [root] = roots;
	const mapped =
		root && roots.size === 1
			? assessment.mapReleaseFiles?.(root, target, manifest.files)
			: undefined;
	const mappedEpisodes = new Map(
		mapped?.videos.flatMap((video) =>
			video.episodes.length === 1
				? [[video.index, video.episodes[0]] as const]
				: [],
		),
	);
	const videos = videoFiles.map(({ index, path, sizeBytes }): ManualVideo => {
		const title = assessment.assessReleaseTitle(posix.basename(path), target);
		const mappedEpisode =
			mappedEpisodes.get(index) ?? (title.eligible ? title.episode : null);
		const suggestedEpisode =
			mappedEpisode && requested.has(mappedEpisode) ? mappedEpisode : null;
		return {
			index,
			path,
			sizeBytes,
			suggested: suggestedEpisode !== null,
			suggestedEpisode,
			subtitles: (subtitles.get(index) ?? []).map(
				(sidecar) => manifest.files[sidecar]?.path ?? "",
			),
		};
	});
	return { videos, subtitles };
}

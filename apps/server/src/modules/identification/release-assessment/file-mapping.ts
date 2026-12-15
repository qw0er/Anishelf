import {
	mapReleaseVideos,
	type ReleaseParser,
} from "@anishelf/anime-identification";
import type { Logger } from "pino";
import { matchVideoSidecars } from "../../../shared/video-sidecars.js";
import { getVideoMimeType } from "../../resources/public.js";
import type {
	AcquisitionTarget,
	ReleaseAssessmentApi,
	ReleaseFileCoverage,
} from "./public.js";

type ManifestFile = Parameters<
	NonNullable<ReleaseAssessmentApi["mapReleaseFiles"]>
>[2][number];

export function mapReleaseFiles(
	parser: ReleaseParser,
	title: string,
	target: AcquisitionTarget,
	files: readonly ManifestFile[],
	logger?: Logger,
): ReleaseFileCoverage {
	const videos = files.filter(({ path }) => getVideoMimeType(path));
	const sidecars = matchVideoSidecars(files, videos);
	const mapped = mapReleaseVideos(parser, title, target.work, videos);
	const converted = mapped.videos.filter(
		({ numberingOffset }) => numberingOffset !== undefined,
	).length;
	if (converted)
		logger?.debug(
			{
				event: "acquisition.manifest_numbering_offsets_applied",
				count: converted,
			},
			"Corroborated directory offsets resolved torrent episode numbering.",
		);

	return {
		episodes: mapped.episodes,
		complete: mapped.complete,
		videos: mapped.videos.map(({ index, episodes, attributes }) => ({
			index,
			episodes,
			subtitleIndices: sidecars.get(index) ?? [],
			attributes,
		})),
	};
}

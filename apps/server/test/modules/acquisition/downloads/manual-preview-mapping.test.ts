import { expect, test, vi } from "vitest";
import { mapManualPreview } from "../../../../src/modules/acquisition/downloads/application/manual-preview-mapping.js";
import type {
	AcquisitionTarget,
	ReleaseAssessmentApi,
} from "../../../../src/modules/identification/public.js";

const target: AcquisitionTarget = {
	searchTitles: ["Series"],
	work: {
		reference: { id: "series" },
		snapshotId: "snapshot",
		titles: ["Series"],
		year: null,
		format: "TV",
		episodeCount: 12,
		season: null,
		part: null,
	},
	availableEpisodes: [],
	revision: "revision",
};

const attributes = {
	subtitleLanguages: [],
	subtitleFormats: [],
	resolutions: [],
	videoCodecs: [],
	sources: [],
	releaseGroups: [],
	revision: 1,
};

test.each([
	["one root", "Batch", [3, null, 4, null]],
	["multiple roots", "Different", [2, 2, 4, null]],
] as const)(
	"suggests requested episodes and pairs subtitles for a manifest with %s",
	(rootCount, lastRoot, expectedEpisodes) => {
		const files = [
			"Batch/Series - 02.mkv",
			"Batch/Series - 02.zh.ass",
			"Batch/Alternate - 02.mkv",
			"Batch/Series - 04.mkv",
			`${lastRoot}/Special.mkv`,
		].map((path, index) => ({ index, path, sizeBytes: 100 }));
		const assessReleaseTitle = vi.fn<
			ReleaseAssessmentApi["assessReleaseTitle"]
		>((title) => ({
			eligible: title !== "Special.mkv",
			episode: title.endsWith("04.mkv") ? 4 : 2,
			inspectionCandidate: false,
			reasons: [],
			version: "1",
		}));
		const mapReleaseFiles = vi.fn<
			NonNullable<ReleaseAssessmentApi["mapReleaseFiles"]>
		>(() => ({
			episodes: [3, 5],
			complete: false,
			videos: [
				{ index: 0, episodes: [3], subtitleIndices: [1], attributes },
				{ index: 2, episodes: [5], subtitleIndices: [], attributes },
				{ index: 3, episodes: [3, 4], subtitleIndices: [], attributes },
			],
		}));
		const { videos, subtitles } = mapManualPreview({
			manifest: { hash: "hash", indexSource: "client", files },
			videoFiles: files.filter(({ path }) => path.endsWith(".mkv")),
			episodes: [2, 3, 4],
			target,
			assessment: { assessReleaseTitle, mapReleaseFiles },
		});
		expect(videos.map(({ suggestedEpisode }) => suggestedEpisode)).toEqual(
			expectedEpisodes,
		);
		expect(videos.map(({ suggested }) => suggested)).toEqual(
			expectedEpisodes.map((episode) => episode !== null),
		);
		expect(videos[0]?.subtitles).toEqual(["Batch/Series - 02.zh.ass"]);
		expect(subtitles).toEqual(new Map([[0, [1]]]));
		expect(assessReleaseTitle).toHaveBeenCalledWith("Series - 02.mkv", target);
		if (rootCount === "one root")
			expect(mapReleaseFiles).toHaveBeenCalledExactlyOnceWith(
				"Batch",
				target,
				files,
			);
		else expect(mapReleaseFiles).not.toHaveBeenCalled();
	},
);

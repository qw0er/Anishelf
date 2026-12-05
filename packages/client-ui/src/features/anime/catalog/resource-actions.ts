import type { ReactNode } from "react";
/** File-scoped commands are composed by App; Anime owns episode/version selection. */
export type AnimeResourceActionSlot = (
	source: {
		fileId: string;
		sourceVersion: string;
		evidence: { originalName: string };
	},
	identificationMenu?: ReactNode,
) => ReactNode;

export type AnimeEpisodeActionSlot = (target: {
	workKey: string;
	episode: number;
	workTitle?: string;
}) => ReactNode;

export type AnimeWorkDownloadSlot = (target: {
	workKey: string;
	workTitle?: string;
	missing: number[];
}) => ReactNode;

export function missingRegularEpisodes(
	episodes: readonly import("./detail-format.js").Episode[],
) {
	return episodes.flatMap(({ kind, number, versions }) =>
		kind === "regular" &&
		/^[1-9][0-9]*$/.test(number) &&
		Number(number) <= 10000 &&
		!versions.some(({ available }) => available)
			? [Number(number)]
			: [],
	);
}

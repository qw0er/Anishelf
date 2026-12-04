import {
	type ExtractionEvidence,
	normalizeTitle,
	titleEvidence,
} from "@anishelf/anime-identification";
import { fingerprint } from "../../../../shared/fingerprint.js";
import { catalogDefaults } from "../defaults.js";
import type {
	ReviewGroupMember,
	ReviewGroupSummary,
	ReviewRecord,
} from "./model.js";

export interface ReviewGroupCandidate
	extends Pick<
		ReviewRecord,
		| "id"
		| "revision"
		| "scopeId"
		| "relativePath"
		| "fileId"
		| "sourceVersion"
		| "available"
	> {
	titles: NonNullable<ExtractionEvidence["titleSources"]>;
	numbers: string[];
	seasons: string[];
	parts: string[];
	years: string[];
}

export function reviewGroupIdentity(
	candidate: ReviewGroupCandidate,
	path: readonly string[] | null,
) {
	const filename = path?.at(-1);
	const token = candidate.numbers[0];
	if (
		!path ||
		!filename ||
		candidate.numbers.length !== 1 ||
		!token ||
		!/^\d+$/u.test(token)
	)
		return null;
	const episode = Number(token);
	if (
		!Number.isSafeInteger(episode) ||
		episode < 1 ||
		episode > catalogDefaults.maximumEpisode
	)
		return null;

	const filenameTitle = candidate.titles.find(
		({ mode, title }) => mode === "basename" && normalizeTitle(title),
	)?.title;
	const folderTitle = /^\d+\.[^.]+$/u.test(filename)
		? candidate.titles
				.filter(
					({ mode, title }) => mode === "ancestor" && normalizeTitle(title),
				)
				.sort((a, b) => a.distance - b.distance)[0]?.title
		: undefined;
	const title = filenameTitle ?? folderTitle;
	if (!title) return null;
	const titleSource: ReviewGroupMember["titleSource"] = filenameTitle
		? "filename"
		: "directory";
	const parsedTitle = titleEvidence(title);
	const seasons = new Set([...candidate.seasons, ...parsedTitle.seasons]);
	const parts = new Set([...candidate.parts, ...parsedTitle.parts]);
	const years = new Set(candidate.years);
	if (
		seasons.size > 1 ||
		parts.size > 1 ||
		years.size > 1 ||
		(titleSource === "directory" && seasons.size !== 1)
	)
		return null;

	const normalized = normalizeTitle(parsedTitle.title);
	if (!normalized) return null;
	const [season = null] = seasons;
	const [part = null] = parts;
	const [year = null] = years;
	const directory = path.slice(0, -1).join("/");
	return {
		identity: {
			id: fingerprint([
				candidate.scopeId,
				directory,
				normalized,
				season,
				part,
				year,
			]),
			title: parsedTitle.title,
			directory,
			season,
			part,
			year,
		} satisfies Omit<ReviewGroupSummary, "fileCount">,
		member: { filename, episode: String(episode), titleSource },
	};
}

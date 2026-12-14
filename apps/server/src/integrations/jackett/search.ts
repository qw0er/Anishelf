import { createHash } from "node:crypto";
import {
	type SearchCursor,
	type SourceEntry,
	SourceError,
	sourcePolicy,
} from "../../modules/acquisition/sources/domain/model.js";
import type { SearchCoverage } from "./model.js";
import { jackettPolicy } from "./policy.js";
import type { releases } from "./xml.js";

export type JackettPage = ReturnType<typeof releases>;
export type ReadJackettPage = (
	title: string,
	offset: number,
) => Promise<JackettPage>;

export function pageFingerprint(page: JackettPage) {
	return createHash("sha256")
		.update(
			page.entries
				.map((entry) => entry.id)
				.sort()
				.join("\n"),
		)
		.digest("hex");
}

export function canResume(error: unknown): error is SourceError {
	return (
		error instanceof SourceError &&
		["request_timeout", "upstream_failure", "rate_limited"].includes(error.code)
	);
}

export async function readSearch(
	titles: readonly string[],
	readPage: ReadJackettPage,
	resume?: SearchCursor,
) {
	const coverage: SearchCoverage = {
		limited: resume?.reason != null,
		reason: resume?.reason ?? null,
		pages: 0,
		queries: 0,
	};
	const found = new Map<string, SourceEntry>();
	let itemCount = 0;
	let resumable = resume?.resumable ?? false;
	outer: for (
		let keyword = resume?.keyword ?? 0;
		keyword < titles.length;
		keyword++
	) {
		const title = titles[keyword];
		if (title === undefined) break;
		const position = resume?.keyword === keyword ? resume : undefined;
		coverage.queries++;
		let offset = position?.offset ?? 0;
		const seen = new Set(position?.fingerprints);
		for (
			let page = position?.page ?? 0;
			page < jackettPolicy.maximumPagesPerKeyword;
			page++
		) {
			let result: JackettPage;
			try {
				result = await readPage(title, offset);
			} catch (error) {
				if (!canResume(error) || found.size === 0) throw error;
				return {
					entries: [...found.values()],
					coverage: {
						...coverage,
						limited: true,
						interruption: error.code,
						resumable: true,
					},
					outcome: "matches" as const,
					resume: {
						keyword,
						offset,
						page,
						fingerprints: [...seen],
						resumable,
						reason: coverage.reason,
					},
					failure: error,
				};
			}
			coverage.pages++;
			const fingerprint = pageFingerprint(result);
			if (seen.has(fingerprint) && result.count > 0) {
				coverage.limited = true;
				coverage.reason = "repeated_page";
				break;
			}
			seen.add(fingerprint);
			for (const entry of result.entries) {
				if (++itemCount > sourcePolicy.maximumItems) {
					coverage.limited = true;
					coverage.reason = "item_limit";
					break outer;
				}
				found.set(entry.id, {
					...entry,
					download: entry.download ? { ...entry.download } : null,
				});
			}
			if (!result.count) break;
			if (result.offset !== null && result.offset !== offset) {
				coverage.limited = true;
				coverage.reason = "repeated_page";
				break;
			}
			offset += result.count;
			if (result.total !== null && offset >= result.total) break;
			if (result.total === null) {
				coverage.limited = true;
				coverage.reason = "missing_pagination";
				break;
			}
			if (page + 1 === jackettPolicy.maximumPagesPerKeyword) {
				coverage.limited = true;
				coverage.reason = "page_limit";
				resumable = true;
			}
		}
	}
	if (resumable && coverage.reason !== "page_limit") coverage.resumable = true;
	return {
		entries: [...found.values()],
		coverage,
		outcome: found.size ? ("matches" as const) : ("no_match" as const),
	};
}

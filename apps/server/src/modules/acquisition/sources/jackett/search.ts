import { createHash } from "node:crypto";
import { type SourceEntry, sourcePolicy } from "../domain/model.js";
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

export async function readSearch(
	titles: readonly string[],
	readPage: ReadJackettPage,
) {
	const coverage: SearchCoverage = {
		limited: false,
		reason: null,
		pages: 0,
		queries: 0,
	};
	const found = new Map<string, SourceEntry>();
	let itemCount = 0;
	outer: for (const title of titles) {
		coverage.queries++;
		let offset = 0;
		const seen = new Set<string>();
		for (let page = 0; page < jackettPolicy.maximumPagesPerKeyword; page++) {
			const result = await readPage(title, offset);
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
			}
		}
	}
	return {
		entries: [...found.values()],
		coverage,
		outcome: found.size ? ("matches" as const) : ("no_match" as const),
	};
}

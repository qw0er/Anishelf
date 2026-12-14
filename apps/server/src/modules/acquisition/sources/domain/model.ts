import type { ReleaseDownload } from "./download.js";
import type { ReleaseAttributes, SearchCoverage } from "./evidence.js";
/** Private adapter evidence. Locators must never cross the consumer boundary. */
export interface SourceEntry extends ReleaseAttributes {
	guid?: string;
	sourceId?: string;
	generation?: string;
	observedAt?: number;
	download?: ReleaseDownload | null;
	downloadUrl: string | null;
}
export type HistoryCursorStop = "end" | "missing_pagination" | "repeated_page";
export interface HistoryCursor {
	/** Indexed by the immutable, normalized title order in the source binding. */
	keywords: readonly (
		| { offset: number; overlap: number; fingerprints: readonly string[] }
		| { stop: HistoryCursorStop }
		| null
	)[];
	firstKeyword: number;
	interrupted?: { keyword: number; offset: number };
}
export interface SearchCursor {
	keyword: number;
	offset: number;
	page: number;
	fingerprints: string[];
	resumable?: boolean;
	reason: SearchCoverage["reason"];
}
export interface SourceRecord {
	jackettSearchResume?: SearchCursor;
	jackettHistory?: { scan: HistoryCursor; active: boolean };
	coverage?: SearchCoverage;
	outcome?: "matches" | "no_match";
	id: string;
	revision: string;
	label: string;
	entries: readonly SourceEntry[];
	checkedAt: number | null;
	nextAttemptAt: number;
	error: string | null;
}
export interface FeedRecord {
	revision: string;
	id: string;
	url: string;
	etag: string | null;
	lastModified: string | null;
	checkedAt: number | null;
	nextAttemptAt: number;
	failures: number;
	error: string | null;
	entries: SourceEntry[];
}
export class SourceError extends Error {
	constructor(
		readonly code: string,
		readonly retryAt?: number,
	) {
		super("Source operation failed.");
		this.name = "SourceError";
	}
}

export const sourcePolicy = {
	historyIntervalMs: 15 * 60_000,
	refreshIntervalMs: 30 * 60_000,
	requestIntervalMs: 5000,
	retryMaximumMs: 60 * 60_000,
	concurrentRefreshes: 2,
	tickMs: 30_000,
	maximumItems: 1000,
	maximumRetainedItems: 2000,
	maximumBodyBytes: 5 * 1024 * 1024,
	timeoutMs: 30_000,
} as const;
export const hasMoreHistory = (scan: HistoryCursor) =>
	scan.keywords.some((cursor) => !cursor || "offset" in cursor);

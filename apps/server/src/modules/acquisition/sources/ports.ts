import type { SourceQuery } from "./domain/binding.js";
import type { ReleaseDownload } from "./domain/download.js";
import type { DownloadContent, SearchCoverage } from "./domain/evidence.js";
import type {
	HistoryCursor,
	SearchCursor,
	SourceEntry,
	SourceError,
} from "./domain/model.js";

export interface SourceContentReader {
	current(generation: string): boolean;
	readTorrent(
		generation: string,
		descriptor: ReleaseDownload,
		signal: AbortSignal,
	): Promise<DownloadContent>;
}
export interface SourceSearch {
	sourceId(plan: SourceQuery): string;
	current(generation: string): boolean;
	close(): Promise<void>;
	plan(input: SourceQuery): SourceQuery;
	search(
		input: SourceQuery,
		scan?: HistoryCursor,
		resume?: SearchCursor,
		freshLatest?: boolean,
	): Promise<{
		entries: SourceEntry[];
		coverage: SearchCoverage;
		scan?: HistoryCursor;
		resume?: SearchCursor;
		failure?: SourceError;
	}>;
}
export type SourceConnection = SourceSearch & SourceContentReader;

/** Public redirects must share the same origin and indexer admission budgets. */
export interface SourceRequestBudget {
	runMany<T>(
		keys: readonly string[],
		signal: AbortSignal,
		operation: () => Promise<T>,
	): Promise<T>;
}
export interface PublicTorrentReader {
	read(
		input: string,
		signal: AbortSignal,
		keys: readonly string[],
		budget: SourceRequestBudget,
	): Promise<Uint8Array<ArrayBuffer>>;
	close(): Promise<void>;
}

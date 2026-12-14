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

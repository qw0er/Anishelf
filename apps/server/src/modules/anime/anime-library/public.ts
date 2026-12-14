import type { AnimeLibraryQuery, LibraryResult } from "./domain/model.js";
export interface AnimeLibraryApi {
	list(query?: AnimeLibraryQuery, generation?: string): Promise<LibraryResult>;
}

export interface ScheduleReader {
	supports(provider: string): boolean;
	batch(
		provider: string,
		keys: readonly string[],
		start: number,
		end: number,
	): Promise<{ mediaId: string; episode: number; airingAt: number }[]>;
}

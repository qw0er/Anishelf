import { type RequestOptions, request } from "../../../shared/api/client.js";
import type { AnimeLibraryResponse } from "../../../shared/api/contracts.js";

export interface LibraryFilters {
	schedule?: "true";
	scheduleStart?: string;
	scheduleEnd?: string;
	scope?: "local" | "all";
	viewingStatus?:
		| "all"
		| "watching"
		| "planned"
		| "completed"
		| "paused"
		| "dropped"
		| "rewatching"
		| "untracked";
	query?: string;
	format?: string;
	year?: string;
	availability?: "available" | "unavailable";
	sort: "title" | "recent" | "updated" | "unwatched";
	page: number;
}
export function activeLibraryFilters(
	filters: LibraryFilters,
	viewingEnabled: boolean,
) {
	return (
		["query", "format", "year", "availability", "viewingStatus"] as const
	).filter(
		(key) =>
			filters[key] &&
			(key !== "viewingStatus" ||
				(viewingEnabled && filters.viewingStatus !== "all")),
	);
}
export function libraryFilters(params: URLSearchParams): LibraryFilters {
	const year = params.get("year") ?? "";
	const page = params.get("page") ?? "1";
	const availability = params.get("availability");
	const query = params.get("query")?.trim().slice(0, 200);
	const format = params.get("format")?.slice(0, 50);
	const requestedViewingStatus = params.get("viewingStatus");
	const viewingStatus =
		requestedViewingStatus === "all"
			? "all"
			: [
						"watching",
						"planned",
						"completed",
						"paused",
						"dropped",
						"rewatching",
						"untracked",
					].includes(requestedViewingStatus ?? "watching")
				? (requestedViewingStatus ?? "watching")
				: "watching";
	return {
		scope: params.get("scope") === "local" ? "local" : "all",
		viewingStatus: viewingStatus as NonNullable<
			LibraryFilters["viewingStatus"]
		>,
		...(query ? { query } : {}),
		...(format ? { format } : {}),
		...(/^[1-9][0-9]{0,3}$/.test(year) ? { year } : {}),
		...(availability === "available" || availability === "unavailable"
			? { availability }
			: {}),
		sort: ["title", "recent", "updated", "unwatched"].includes(
			params.get("sort") ?? "",
		)
			? (params.get("sort") as LibraryFilters["sort"])
			: "unwatched",
		page: /^[1-9][0-9]{0,4}$/.test(page) ? Number(page) : 1,
	};
}
export function librarySearch(filters: LibraryFilters): string {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(filters)) {
		if (
			(key === "page" && value === 1) ||
			(key === "sort" && value === "unwatched")
		)
			continue;
		if (value) params.set(key, String(value));
	}
	return params.toString();
}
export function getAnimeLibrary(
	filters: LibraryFilters,
	generation: string | undefined,
	options?: RequestOptions,
): Promise<AnimeLibraryResponse> {
	const params = new URLSearchParams(librarySearch(filters));
	if (filters.viewingStatus === "all") params.delete("viewingStatus");
	params.set("perPage", filters.schedule ? "50" : "24");
	if (generation) params.set("generation", generation);
	else params.set("includeTracking", "false");
	return request(`/api/anime/library?${params}`, "GET", options);
}

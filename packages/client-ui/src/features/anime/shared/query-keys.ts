import type { QueryClient } from "@tanstack/react-query";
export const animeScheduleQueryKey = ["anime-schedule"] as const;
export const animeLibraryQueryKey = ["anime-library"] as const;
export function invalidateAnimeQueries(
	client: QueryClient,
	change: "info" | "local" | "viewing" | "acquisition" = "local",
	workKey?: string,
): Promise<unknown[]> {
	const keys: readonly (readonly string[])[] =
		change === "acquisition"
			? [["anime-status"]]
			: change === "viewing"
				? [
						["anime-status"],
						animeLibraryQueryKey,
						animeScheduleQueryKey,
						["tracking", "entry"],
						["tracking", "operations"],
					]
				: [
						["anime-detail"],
						animeLibraryQueryKey,
						animeScheduleQueryKey,
						["catalog"],
						["metadata-detail"],
						["metadata-relations"],
						["metadata-airing"],
					];
	return Promise.all(
		keys.map((queryKey) =>
			client.invalidateQueries({
				queryKey,
				...(workKey && queryKey[0] === "anime-status"
					? { predicate: (query) => query.queryKey[2] === workKey }
					: {}),
			}),
		),
	);
}

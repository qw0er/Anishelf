import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { DownloadActivity } from "../../../shared/api/contracts.js";
import { invalidateAnimeQueries } from "../../anime/public.js";
import { downloadKeys, getWorkDownloadActivity } from "./downloads-api.js";

type ActivityItem = DownloadActivity["items"][number];

export function hasActiveDownload(item: ActivityItem) {
	return !["blocked", "missing", "available"].includes(item.state);
}

export function currentEpisodeActivity(items: ActivityItem[]) {
	const current = new Map<number, ActivityItem>();
	for (const item of items) {
		const previous = current.get(item.episode);
		if (
			!previous ||
			(hasActiveDownload(item) && !hasActiveDownload(previous)) ||
			(hasActiveDownload(item) === hasActiveDownload(previous) &&
				item.updatedAt > previous.updatedAt)
		)
			current.set(item.episode, item);
	}
	return current;
}

export function useWorkDownloadActivity(workKey: string, enabled = true) {
	const client = useQueryClient();
	const queryKey = [...downloadKeys, workKey, "episodes"];
	return useQuery({
		queryKey,
		enabled,
		queryFn: async ({ signal }) => {
			const previous = client.getQueryData<DownloadActivity>(queryKey);
			const result = await getWorkDownloadActivity(workKey, { signal });
			const known = new Set(
				previous?.items
					.filter(({ state }) => state === "available")
					.map(({ id }) => id),
			);
			if (
				result.items.some(
					({ id, state }) => state === "available" && !known.has(id),
				)
			)
				void invalidateAnimeQueries(client, "acquisition", workKey);
			return result;
		},
		staleTime: 5000,
		refetchInterval: (query) => (query.state.data?.active ? 5000 : 60000),
	});
}

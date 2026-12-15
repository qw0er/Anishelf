import type { AnimeScheduleResponse } from "@anishelf/contracts/http";
import { trackingScopeId } from "@anishelf/contracts/tracking";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiClientError, request } from "../../../shared/api/client.js";
import { boundedSignal, useQueryScope } from "../../../shared/api/queries.js";
import { readRetryOptions } from "../../../shared/api/read-retry.js";
import {
	animeScheduleQueryKey,
	invalidateAnimeQueries,
} from "../shared/query-keys.js";
import {
	accountQuery,
	reportTrackingReadFailure,
	reportTrackingRefresh,
} from "../tracking/public.js";
import type { scheduleWindow } from "./schedule.js";

const retry = readRetryOptions("anime-schedule");
export function useSchedule(window: ReturnType<typeof scheduleWindow>) {
	const account = useQuery(accountQuery());
	const client = useQueryClient();
	const id = trackingScopeId(account.data);
	const generation = account.data?.generation ?? "";
	const params = new URLSearchParams({ ...window, generation });
	const queryKey = [
		...animeScheduleQueryKey,
		useQueryScope(),
		id,
		generation,
		window,
	] as const;
	const query = useQuery({
		queryKey,
		enabled: Boolean(id),
		...retry,
		retry: (count, error) =>
			error instanceof ApiClientError && error.code === "PLAYBACK_CONFLICT"
				? count < 1
				: retry.retry(count, error),
		queryFn: async ({ signal }) => {
			try {
				const result = await request<AnimeScheduleResponse>(
					`/api/anime/schedule?${params}`,
					"GET",
					{ signal: boundedSignal(signal) },
				);
				signal.throwIfAborted();
				reportTrackingRefresh(client, result.tracking);
				return result;
			} catch (error) {
				const cached = client.getQueryData<AnimeScheduleResponse>(queryKey);
				if (cached && !signal.aborted)
					reportTrackingReadFailure(
						client,
						generation,
						error,
						cached.tracking.fetchedAt,
					);
				throw error;
			}
		},
		gcTime: 15 * 60_000,
		refetchOnWindowFocus: true,
		refetchInterval: ({ state }) =>
			state.data?.scheduleRefreshing || state.data?.tracking.refreshing
				? 1500
				: 5 * 60_000,
	});
	const refresh = useMutation({
		mutationKey: queryKey,
		mutationFn: () =>
			request<AnimeScheduleResponse>(
				`/api/anime/schedule/refresh?${params}`,
				"POST",
				{},
			),
		onSuccess: (result) => reportTrackingRefresh(client, result.tracking, true),
		onSettled: async () => {
			await Promise.all([
				client.invalidateQueries({ queryKey: ["tracking"] }),
				invalidateAnimeQueries(client, "viewing"),
			]);
		},
	});
	return {
		...query,
		account: account.data,
		accountError: account.isError && !account.data,
		retryAccount: account.refetch,
		refresh,
	};
}

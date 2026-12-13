import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { TrackingEntryResponse } from "../../../shared/api/contracts.js";
import { invalidateAnimeQueries } from "../shared/query-keys.js";
import { refreshTrackingList } from "./queries.js";
import { type ViewingState, viewingTarget } from "./use-viewing-state.js";

export function useDetailViewing(
	snapshot: TrackingEntryResponse | undefined,
	mediaId: string,
	retry: () => void,
	error: Error | null = null,
): ViewingState {
	const client = useQueryClient();
	const refresh = useMutation({
		mutationFn: () =>
			snapshot
				? refreshTrackingList(snapshot.generation)
				: Promise.reject(new Error("Viewing state is unavailable.")),
		onSettled: () => invalidateAnimeQueries(client, "viewing"),
	});
	const {
		binding,
		unmapped,
		mediaId: effectiveMediaId,
	} = viewingTarget(snapshot, mediaId);
	return {
		disconnected: snapshot?.accountId === null,
		mediaId: effectiveMediaId,
		sourceKey: mediaId,
		binding,
		visible: true,
		unmapped,
		loading: snapshot === undefined && !error,
		refreshing: refresh.isPending || Boolean(snapshot?.refreshing),
		reconnect: snapshot?.state === "authorization-required",
		snapshot,
		error: error ?? refresh.error,
		retry,
		refresh: () => refresh.mutate(),
	};
}

import { useQuery } from "@tanstack/react-query";
import type {
	TrackingBindingSummary,
	TrackingEntryResponse,
} from "../../../shared/api/contracts.js";
import { accountQuery, entryQuery, trackingIdentity } from "./queries.js";
import { useTrackingRefresh } from "./use-list-refresh.js";

export interface ViewingState {
	mediaId?: string | undefined;
	sourceKey?: string | undefined;
	binding?: TrackingBindingSummary | undefined;
	visible: boolean;
	unmapped?: boolean;
	disconnected?: boolean;
	loading: boolean;
	refreshing: boolean;
	reconnect: boolean;
	snapshot: TrackingEntryResponse | undefined;
	error: Error | null;
	retry(): void;
	refresh?(): void;
}

/** Both detail routes share account-scoped reads and distinguish unknown from absent entries. */
export function useViewingState(mediaId: string | undefined): ViewingState {
	const account = useQuery({ ...accountQuery(), enabled: Boolean(mediaId) });
	const entry = useQuery({
		...entryQuery(
			mediaId ?? "",
			account.data
				? trackingIdentity(account.data)
				: { accountId: null, generation: "" },
		),
		enabled: Boolean(mediaId && account.data?.account),
	});
	const refresh = useTrackingRefresh(account.data);
	const binding = entry.data?.binding;
	const unmapped = Boolean(
		mediaId &&
			account.data?.account &&
			(binding
				? binding.mode === "unmapped"
				: entry.data
					? !mediaId.startsWith(
							`${encodeURIComponent(account.data.provider.key)}:anime:`,
						)
					: false),
	);
	const effectiveMediaId = binding
		? (binding.targetMediaId ?? undefined)
		: mediaId;
	return {
		disconnected: account.data?.account === null,
		unmapped,
		mediaId: effectiveMediaId,
		sourceKey: mediaId,
		binding,
		visible: Boolean(mediaId),
		loading:
			account.isPending || (Boolean(account.data?.account) && entry.isPending),
		refreshing:
			refresh.isPending || entry.isFetching || Boolean(entry.data?.refreshing),
		refresh: () => refresh.mutate(),
		reconnect:
			account.data?.state === "authorization-required" ||
			entry.data?.state === "authorization-required",
		snapshot: entry.data,
		error: account.error ?? entry.error,
		retry: () => {
			if (account.isError) void account.refetch();
			else void entry.refetch();
		},
	};
}

import { trackingScopeId } from "@anishelf/contracts/tracking";

import { useQuery } from "@tanstack/react-query";
import type {
	TrackingBindingSummary,
	TrackingEntryResponse,
} from "../../../shared/api/contracts.js";
import { accountQuery, entryQuery, trackingIdentity } from "./queries.js";
import { useTrackingRefresh } from "./use-list-refresh.js";

export function viewingTarget(
	snapshot: TrackingEntryResponse | undefined,
	sourceKey: string | undefined,
) {
	const binding = snapshot?.binding;
	const unmapped = binding
		? binding.mode === "unmapped"
		: Boolean(
				sourceKey &&
					snapshot?.accountId &&
					snapshot.provider.capabilities.targetIdentity === "provider" &&
					!sourceKey.startsWith(
						`${encodeURIComponent(snapshot.provider.key)}:anime:`,
					),
			);
	return {
		binding,
		unmapped,
		mediaId: binding ? (binding.targetMediaId ?? undefined) : sourceKey,
	};
}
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
		enabled: Boolean(mediaId && trackingScopeId(account.data)),
	});
	const refresh = useTrackingRefresh(account.data);
	const {
		binding,
		unmapped,
		mediaId: effectiveMediaId,
	} = viewingTarget(entry.data, mediaId);
	return {
		disconnected: Boolean(account.data && !trackingScopeId(account.data)),
		unmapped,
		mediaId: effectiveMediaId,
		sourceKey: mediaId,
		binding,
		visible: Boolean(mediaId),
		loading:
			account.isPending ||
			(Boolean(trackingScopeId(account.data)) && entry.isPending),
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

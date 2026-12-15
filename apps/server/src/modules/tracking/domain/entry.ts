import type { TrackingBindingsApi, TrackingListsApi } from "../public.js";
export function bindingProvider(
	snapshot: Pick<
		ReturnType<TrackingListsApi["readList"]>,
		"provider" | "accountId"
	>,
) {
	return snapshot.accountId && snapshot.provider.capabilities.supportsBinding
		? snapshot.provider.key
		: undefined;
}

export async function readTrackingEntry(
	lists: Omit<TrackingListsApi, "refreshList">,
	sourceKey: string,
	bindings?: Pick<TrackingBindingsApi, "resolve">,
	signal?: AbortSignal,
	generation?: string,
) {
	const list = lists.readList(generation);
	const { entries, ...snapshot } = list;
	snapshot.refreshing = lists.requestRefreshIfStale(list);
	const targetProvider = bindingProvider(snapshot);
	const binding =
		targetProvider && bindings
			? await bindings.resolve(sourceKey, { targetProvider, signal })
			: undefined;
	if (binding) lists.assertCurrent(snapshot.generation);
	const target = binding ? binding.targetMediaId : sourceKey;
	return {
		...snapshot,
		entry: entries.find((item) => item.mediaId === target) ?? null,
		...(binding ? { binding } : {}),
	};
}

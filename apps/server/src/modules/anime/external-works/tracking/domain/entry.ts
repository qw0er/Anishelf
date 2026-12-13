import type { TrackingBindingsApi, TrackingListsApi } from "../public.js";
export function bindingProvider(
	snapshot: Pick<
		ReturnType<TrackingListsApi["list"]>,
		"provider" | "accountId"
	>,
) {
	return snapshot.accountId && snapshot.provider.capabilities.supportsBinding
		? snapshot.provider.key
		: undefined;
}

export async function readTrackingEntry(
	lists: Pick<TrackingListsApi, "list">,
	sourceKey: string,
	bindings?: Pick<TrackingBindingsApi, "resolve">,
	signal?: AbortSignal,
	generation?: string,
) {
	const { entries, ...snapshot } = lists.list(generation);
	const targetProvider = bindingProvider(snapshot);
	const binding =
		targetProvider && bindings
			? await bindings.resolve(sourceKey, { targetProvider, signal })
			: undefined;
	if (binding) lists.list(snapshot.generation, false);
	const target = binding ? binding.targetMediaId : sourceKey;
	return {
		...snapshot,
		entry: entries.find((item) => item.mediaId === target) ?? null,
		...(binding ? { binding } : {}),
	};
}

import { type RequestOptions, request } from "../../../shared/api/client.js";
import type {
	AcquisitionProfileCatalog,
	SubscriptionSaveInput,
	SubscriptionView,
} from "../../../shared/api/contracts.js";

export type SubscriptionListItem = { title: string; view: SubscriptionView };

const path = "/api/acquisition/subscriptions";
export const subscriptionKeys = ["acquisition", "subscription"] as const;
export const subscriptionListKey = [...subscriptionKeys, "list"] as const;
export const subscriptionWorkKey = (workKey: string) =>
	[...subscriptionKeys, workKey] as const;
export const getSubscription = (
	workKey: string,
	page: number,
	options?: RequestOptions,
	diagnostics = false,
): Promise<SubscriptionView> =>
	request(
		`${path}?${new URLSearchParams({ workKey, page: String(page), diagnostics: String(diagnostics) })}`,
		"GET",
		options,
	);
export const saveSubscription = (
	input: SubscriptionSaveInput,
): Promise<SubscriptionView> => request(path, "PUT", {}, input);
export const toggleSubscription = (
	workKey: string,
	revision: string,
	enabled: boolean,
): Promise<SubscriptionView> =>
	request(path, "PATCH", {}, { workKey, revision, enabled });
export const refreshSubscription = (
	workKey: string,
	revision: string,
): Promise<SubscriptionView> =>
	request(`${path}/refresh`, "POST", {}, { workKey, revision });
export const removeSubscription = (
	workKey: string,
	revision: string,
): Promise<{ removed: true }> =>
	request(path, "DELETE", {}, { workKey, revision });

export const acquisitionProfilesQuery = () => ({
	queryKey: ["acquisition", "profiles"] as const,
	staleTime: 5 * 60_000,
	refetchOnWindowFocus: true,
	queryFn: ({ signal }: { signal: AbortSignal }) =>
		request<AcquisitionProfileCatalog>("/api/acquisition/profiles", "GET", {
			signal,
		}),
});

export const subscriptionListQuery = () => ({
	queryKey: subscriptionListKey,
	queryFn: ({ signal }: { signal: AbortSignal }) =>
		request<SubscriptionListItem[]>(`${path}/list`, "GET", { signal }),
	refetchInterval: 15000,
});

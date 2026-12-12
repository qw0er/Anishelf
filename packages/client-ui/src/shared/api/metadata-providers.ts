import { queryOptions } from "@tanstack/react-query";
import { request } from "./client.js";
import type { MetadataProvidersResponse } from "./contracts.js";
import { boundedSignal } from "./queries.js";

export const metadataProvidersQuery = () =>
	queryOptions({
		queryKey: ["metadata-providers"],
		queryFn: ({ signal }) =>
			request<MetadataProvidersResponse>("/api/metadata/providers", "GET", {
				signal: boundedSignal(signal),
			}),
	});

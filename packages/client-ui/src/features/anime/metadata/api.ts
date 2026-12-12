import { type RequestOptions, request } from "../../../shared/api/client.js";
import type {
	IdentificationStatusResponse,
	MetadataAiringResponse,
	MetadataDetailsResponse,
	MetadataEpisodesResponse,
	MetadataRelationsResponse,
	MetadataSearchResponse,
} from "../../../shared/api/contracts.js";

export function getRelations(
	id: string,
	page: number,
	options?: RequestOptions,
): Promise<MetadataRelationsResponse> {
	return request(
		`/api/metadata/${encodeURIComponent(id)}/relations?perPage=25&page=${page}`,
		"GET",
		options,
	);
}

export const searchMetadata = (
	query: string,
	page: number,
	options?: RequestOptions,
	provider?: string,
): Promise<MetadataSearchResponse> =>
	request(
		`/api/metadata/search?${new URLSearchParams({ query, page: String(page), perPage: "10", ...(provider ? { provider } : {}) })}`,
		"GET",
		options,
	);
export const metadataDetail = (
	reference: { id: string },
	options?: RequestOptions,
): Promise<MetadataDetailsResponse> =>
	request(`/api/metadata/${encodeURIComponent(reference.id)}`, "GET", options);
export const getIdentificationStatus = (
	options?: RequestOptions,
): Promise<IdentificationStatusResponse> =>
	request("/api/anime/identification", "GET", options);

export function getEpisodes(
	id: string,
	refresh: boolean,
	options: RequestOptions,
): Promise<MetadataEpisodesResponse> {
	return request(
		`/api/metadata/${encodeURIComponent(id)}/episodes${refresh ? "?refresh=true" : ""}`,
		"GET",
		options,
	);
}
export const getAiring = (
	id: string,
	page: number,
	options?: RequestOptions,
): Promise<MetadataAiringResponse> =>
	request(
		`/api/metadata/${encodeURIComponent(id)}/airing?perPage=25&page=${page}`,
		"GET",
		options,
	);

export const resolveMetadataReference = (
	value: string,
	options?: RequestOptions,
) =>
	request<
		import("../../../shared/api/contracts.js").MetadataDetailsResponse["data"]["reference"]
	>(
		`/api/metadata/reference?${new URLSearchParams({ value })}`,
		"GET",
		options,
	);

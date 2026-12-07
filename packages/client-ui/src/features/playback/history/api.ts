import { type RequestOptions, request } from "../../../shared/api/client.js";
import type { HistoryResponse } from "../../../shared/api/contracts.js";

const historyPageSize = 20;

export function getHistory(
	cursor: string,
	options?: RequestOptions,
): Promise<HistoryResponse> {
	const query = new URLSearchParams({ limit: String(historyPageSize), cursor });
	return request(`/api/history?${query}`, "GET", options);
}

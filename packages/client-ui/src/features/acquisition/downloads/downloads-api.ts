import { v4 as uuidv4 } from "uuid";
import { type RequestOptions, request } from "../../../shared/api/client.js";
import type {
	DownloadActivity,
	DownloadSettings,
	EpisodeBatchRequest,
	EpisodeBatchResult,
	EpisodeDownloadRequest,
	EpisodeDownloadResult,
	ManualBatchDownloadInput,
	ManualBatchPreviewInput,
	ManualBatchPreviewResult,
	ManualEpisodeDownloadInput,
	ManualEpisodePreviewInput,
	ManualEpisodePreviewResult,
} from "../../../shared/api/contracts.js";

const path = "/api/acquisition/downloads";
export const downloadKeys = ["acquisition", "downloads"] as const;
export const getDownloadSettings = (
	options?: RequestOptions,
): Promise<DownloadSettings> => request(`${path}/settings`, "GET", options);
export const saveDownloadDestination = (input: {
	revision: string | null;
	scopeId: string;
	path: string;
}): Promise<NonNullable<DownloadSettings["destination"]>> =>
	request(`${path}/settings`, "PUT", {}, input);
export const validateDownloadDestination = (
	revision: string,
): Promise<NonNullable<DownloadSettings["destination"]>> =>
	request(`${path}/validate`, "POST", {}, { revision });
export const getDownloadActivity = (
	workKey: string,
	page: number,
	options?: RequestOptions,
): Promise<DownloadActivity> =>
	request(
		`${path}?${new URLSearchParams({ workKey, page: String(page) })}`,
		"GET",
		options,
	);
export const retryDownload = (
	id: string,
	revision: string,
	kind: "acquisition" | "import",
): Promise<{ accepted: boolean }> =>
	request(
		`${path}/${encodeURIComponent(id)}/retry`,
		"POST",
		{},
		{ revision, kind, commandId: uuidv4() },
	);

export const requestEpisodeBatch = (
	input: EpisodeBatchRequest,
): Promise<EpisodeBatchResult> => request(`${path}/batch`, "POST", {}, input);
export const previewManualBatch = (
	input: ManualBatchPreviewInput,
	options?: RequestOptions,
): Promise<ManualBatchPreviewResult> =>
	request(`${path}/batch/manual/preview`, "POST", options, input);
export const requestManualBatch = (
	input: ManualBatchDownloadInput,
): Promise<EpisodeBatchResult> =>
	request(`${path}/batch/manual`, "POST", {}, input);

export const requestEpisodeDownload = (
	input: EpisodeDownloadRequest,
): Promise<EpisodeDownloadResult> =>
	request(`${path}/episodes`, "POST", {}, input);
export const previewManualEpisode = (
	input: ManualEpisodePreviewInput,
	options?: RequestOptions,
): Promise<ManualEpisodePreviewResult> =>
	request(`${path}/episodes/manual/preview`, "POST", options, input);
export const requestManualEpisode = (
	input: ManualEpisodeDownloadInput,
): Promise<EpisodeDownloadResult> =>
	request(`${path}/episodes/manual`, "POST", {}, input);

/** Fetch every page so episodes outside the first activity page retain their state. */
export async function getWorkDownloadActivity(
	workKey: string,
	options?: RequestOptions,
): Promise<DownloadActivity> {
	const first = await getDownloadActivity(workKey, 1, options);
	const items = [...first.items];
	for (let page = 2; (page - 1) * 20 < first.total; page++) {
		const next = await getDownloadActivity(workKey, page, options);
		items.push(...next.items);
	}
	return { ...first, items };
}

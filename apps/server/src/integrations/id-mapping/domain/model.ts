export type { IdMappingEdge } from "../../../modules/identity/public.js";
export interface IdMappingDatasetState {
	datasetId: string;
	etag: string | null;
	lastModified: string | null;
	fetchedAt: number | null;
	nextAttemptAt: number;
	failures: number;
	entryCount: number;
	error: string | null;
}

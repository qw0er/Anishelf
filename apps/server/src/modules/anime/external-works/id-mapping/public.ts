import type { OfflineMappingResult } from "./domain/model.js";

export interface IdMappingApi {
	lookup(
		source: { provider: string; id: string },
		targetProvider: string,
	): OfflineMappingResult;
	syncNow(datasetId?: string): Promise<void>;
	close(): Promise<void>;
}

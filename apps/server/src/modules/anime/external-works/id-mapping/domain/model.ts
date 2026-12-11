export interface IdMappingEdge {
	datasetId: string;
	sourceProvider: string;
	sourceId: string;
	targetProvider: string;
	targetId: string;
	season: number | null;
	episodeOffset: number | null;
	episodeRanges: Record<string, string> | null;
}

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

export interface OfflineMappingCandidate {
	id: string;
	season: number | null;
	episodeOffset: number | null;
	episodeRanges: Record<string, string> | null;
	datasets: string[];
	hopCount: 1 | 2 | 3;
	bridgeProvider: string | null;
}

export interface OfflineMappingResult {
	candidates: OfflineMappingCandidate[];
	conflicted: boolean;
}

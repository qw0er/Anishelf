import type { IdMappingDatasetState, IdMappingEdge } from "./domain/model.js";

export interface IdMappingStore {
	dataset(datasetId: string): IdMappingDatasetState | null;
	replaceDataset(
		state: IdMappingDatasetState,
		edges: readonly IdMappingEdge[],
	): void;
	saveDatasetState(state: IdMappingDatasetState): void;
	findEdges(
		sourceProvider: string,
		sourceId: string,
		targetProvider?: string,
	): IdMappingEdge[];
}

export interface IdMappingDatasetDefinition {
	id: string;
	url: string;
	parse(payload: unknown): IdMappingEdge[];
}

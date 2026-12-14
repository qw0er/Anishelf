import type { ExternalWorkReference } from "@anishelf/contracts/references";
import type { MetadataFailure } from "../../shared/metadata-error.js";
import type { IdMappingEdge } from "./domain/mapping.js";
import type { WorkDetails, WorkSummary } from "./domain/model.js";

export interface ReferenceStore {
	identify(reference: ExternalWorkReference): string;
	identity(id: string): string | null;
	references(id: string): ExternalWorkReference[];
}
export interface MappingLookup {
	findEdges(
		sourceProvider: string,
		sourceId: string,
		targetProvider?: string,
	): IdMappingEdge[];
}
export interface Observation<T> {
	snapshotId: string;
	stale: boolean;
	refreshing: boolean;
	refreshError: MetadataFailure | null;
	data: T;
}
export interface ReadOptions {
	signal?: AbortSignal;
	refresh?: boolean;
	cachedOnly?: boolean;
}
export interface CorrespondenceSource {
	providers(): { key: string; search: boolean; details: boolean }[];
	current(reference: ExternalWorkReference): Observation<WorkDetails> | null;
	get(
		reference: ExternalWorkReference,
		options?: ReadOptions,
	): Promise<Observation<WorkDetails>>;
	search(
		request: { provider: string; query: string; page: number; perPage: number },
		options?: ReadOptions,
	): Promise<Observation<{ items: WorkSummary[]; hasNextPage: boolean }>>;
}
interface OfflineCorrespondenceCandidate {
	id: string;
	episodeOffset?: number | null;
	episodeRanges?: Record<string, string> | null;
	datasets: readonly string[];
	hopCount: 1 | 2 | 3;
}

export interface OfflineCorrespondenceLookup {
	lookup(
		source: { provider: string; id: string },
		targetProvider: string,
	): {
		candidates: readonly OfflineCorrespondenceCandidate[];
		conflicted: boolean;
	};
}

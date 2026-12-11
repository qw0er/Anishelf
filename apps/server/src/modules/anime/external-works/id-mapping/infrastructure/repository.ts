import { and, eq } from "drizzle-orm";
import type { Store } from "../../../../../platform/database/store.js";
import { idMappingDefaults } from "../defaults.js";
import type { IdMappingDatasetState, IdMappingEdge } from "../domain/model.js";
import type { IdMappingStore } from "../ports.js";
import { idMappingDatasets, idMappingEdges } from "./schema.js";

export class IdMappingRepository implements IdMappingStore {
	constructor(private readonly cache: Store) {}

	dataset(datasetId: string): IdMappingDatasetState | null {
		const row = this.cache
			.select()
			.from(idMappingDatasets)
			.where(eq(idMappingDatasets.datasetId, datasetId))
			.get();
		if (!row) return null;
		return {
			datasetId: row.datasetId,
			etag: row.etag,
			lastModified: row.lastModified,
			fetchedAt: row.fetchedAt,
			nextAttemptAt: row.nextAttemptAt,
			failures: row.failures,
			entryCount: row.entryCount,
			error: row.error,
		};
	}

	replaceDataset(
		state: IdMappingDatasetState,
		edges: readonly IdMappingEdge[],
	): void {
		this.cache.transaction((tx) => {
			tx.delete(idMappingEdges)
				.where(eq(idMappingEdges.datasetId, state.datasetId))
				.run();
			const batchSize = idMappingDefaults.insertBatchSize;
			for (let i = 0; i < edges.length; i += batchSize) {
				const chunk = edges.slice(i, i + batchSize);
				tx.insert(idMappingEdges)
					.values(
						chunk.map((edge) => ({
							datasetId: edge.datasetId,
							sourceProvider: edge.sourceProvider,
							sourceId: edge.sourceId,
							targetProvider: edge.targetProvider,
							targetId: edge.targetId,
							season: edge.season,
							episodeOffset: edge.episodeOffset,
							episodeRanges: edge.episodeRanges,
						})),
					)
					.run();
			}
			this.upsertDataset(tx, state);
		});
	}

	saveDatasetState(state: IdMappingDatasetState): void {
		this.upsertDataset(this.cache, state);
	}

	findEdges(
		sourceProvider: string,
		sourceId: string,
		targetProvider?: string,
	): IdMappingEdge[] {
		const condition = targetProvider
			? and(
					eq(idMappingEdges.sourceProvider, sourceProvider),
					eq(idMappingEdges.sourceId, sourceId),
					eq(idMappingEdges.targetProvider, targetProvider),
				)
			: and(
					eq(idMappingEdges.sourceProvider, sourceProvider),
					eq(idMappingEdges.sourceId, sourceId),
				);
		return this.cache
			.select()
			.from(idMappingEdges)
			.where(condition)
			.all()
			.map((row) => ({
				datasetId: row.datasetId,
				sourceProvider: row.sourceProvider,
				sourceId: row.sourceId,
				targetProvider: row.targetProvider,
				targetId: row.targetId,
				season: row.season,
				episodeOffset: row.episodeOffset,
				episodeRanges: row.episodeRanges ?? null,
			}));
	}

	private upsertDataset(db: Store, state: IdMappingDatasetState): void {
		const row = {
			datasetId: state.datasetId,
			etag: state.etag,
			lastModified: state.lastModified,
			fetchedAt: state.fetchedAt,
			nextAttemptAt: state.nextAttemptAt,
			failures: state.failures,
			entryCount: state.entryCount,
			error: state.error,
		};
		db.insert(idMappingDatasets)
			.values(row)
			.onConflictDoUpdate({
				target: idMappingDatasets.datasetId,
				set: row,
			})
			.run();
	}
}

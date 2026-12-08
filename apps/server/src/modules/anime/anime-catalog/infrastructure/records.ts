import { basename } from "node:path";
import type { Store } from "../../../../platform/database/store.js";
import type { MetadataWorkRow } from "../../external-works/metadata/persistence.js";
import { airedEpisodeCount } from "../../external-works/metadata/public.js";
import type { Association, LocalWork } from "../domain/model.js";
import type { StoredReviewResult } from "./cache-schema.js";
import * as s from "./schema.js";

export function readCatalogWorks(
	row: typeof s.catalogWorks.$inferSelect,
	info: MetadataWorkRow | undefined,
	fallbackTitle: string,
): LocalWork {
	if (!info) {
		return {
			...row,
			providerTitle: fallbackTitle,
			titleVariants: [],
			searchTitles: [],
			format: null,
			year: null,
			episodeCount: null,
			airedEpisodeCount: null,
		};
	}
	const nextAiringEpisode =
		info.nextAiringEpisode !== null && info.nextAiringAt !== null
			? { episode: info.nextAiringEpisode, airingAt: info.nextAiringAt }
			: null;
	return {
		...row,
		providerTitle: info.providerTitle,
		titleVariants: info.titles,
		searchTitles: info.titles.map((title) => title.value),
		format: info.format,
		year: info.year,
		episodeCount: info.episodeCount,
		airedEpisodeCount: airedEpisodeCount({
			status: info.status,
			episodeCount: info.episodeCount,
			nextAiringEpisode,
		}),
	};
}

export function writeCatalogWorks(store: Store, value: LocalWork): void {
	const row = {
		id: value.id,
		revision: value.revision,
		createdAt: value.createdAt,
		updatedAt: value.updatedAt,
	};
	store
		.insert(s.catalogWorks)
		.values(row)
		.onConflictDoUpdate({ target: s.catalogWorks.id, set: row })
		.run();
}

export function readCatalogAssociations(
	row: typeof s.catalogAssociations.$inferSelect,
): Association & { id: string } {
	return {
		id: row.id,
		sourceId: row.sourceId,
		episodeId: row.episodeId,
		rawNumbers: row.rawNumbers ?? [],
		reason: row.reason,
		operationKey: row.operationKey,
		offset: row.offset,
	};
}

export function writeCatalogAssociations(
	store: Store,
	value: Association & { id: string },
): void {
	const row = {
		id: value.id,
		sourceId: value.sourceId,
		episodeId: value.episodeId,
		rawNumbers: value.rawNumbers ?? [],
		reason: value.reason,
		operationKey: value.operationKey,
		offset: value.offset,
	};
	store
		.insert(s.catalogAssociations)
		.values(row)
		.onConflictDoUpdate({ target: s.catalogAssociations.id, set: row })
		.run();
}

export function fallbackReviewResult(relativePath: string): StoredReviewResult {
	return {
		status: "unresolved",
		metadataStatus: "not-configured",
		evidence: {
			parser: "anitomy",
			parserVersion: "cache-cleared",
			normalizationVersion: "cache-cleared",
			contextFingerprint: "",
			originalName: basename(relativePath),
			relativePath,
			inputs: [],
			titles: [],
			years: [],
			seasons: [],
			parts: [],
			rawEpisodes: [],
			numbering: "unknown",
			contentKind: "unknown",
		},
		proposals: [],
		unresolved: [],
	};
}

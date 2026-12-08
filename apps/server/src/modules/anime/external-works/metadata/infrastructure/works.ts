import { workKey } from "@anishelf/contracts/references";
import { and, eq } from "drizzle-orm";
import type { Store } from "../../../../../platform/database/store.js";
import { type WorkSummary, workTitle } from "../domain/source-model.js";
import { metadataReferences, metadataWorks } from "./schema.js";

export type MetadataWorkRow = typeof metadataWorks.$inferSelect;

export type WorkSummaryInput = Pick<
	WorkSummary,
	| "reference"
	| "titles"
	| "format"
	| "year"
	| "episodeCount"
	| "status"
	| "nextAiringEpisode"
	| "coverUrl"
>;

/** Only the Metadata adapter writes the shared index, including summaries supplied by Tracking. */
export function saveWorkSummary(
	cacheStore: Store,
	mainStore: Store,
	work: WorkSummaryInput,
	fetchedAt: number,
	detail = false,
	detailSnapshotId: string | null = null,
	onSaved?: (row: MetadataWorkRow) => void,
): void {
	const key = workKey(work.reference);
	const previous = cacheStore
		.select()
		.from(metadataWorks)
		.where(eq(metadataWorks.key, key))
		.get();
	// A partial list/search response cannot replace authoritative detail fields, even when newer.
	if (
		previous &&
		((previous.detail && !detail) ||
			(previous.detail === detail && previous.fetchedAt > fetchedAt))
	)
		return;
	const value: MetadataWorkRow = {
		key,
		provider: work.reference.provider,
		providerId: work.reference.id,
		providerTitle: workTitle(work.titles, key),
		titles: work.titles,
		format: work.format,
		year: work.year,
		episodeCount: work.episodeCount,
		status: work.status,
		nextAiringEpisode: work.nextAiringEpisode?.episode ?? null,
		nextAiringAt: work.nextAiringEpisode?.airingAt ?? null,
		coverUrl: work.coverUrl,
		fetchedAt,
		detail,
		detailSnapshotId,
	};
	cacheStore
		.insert(metadataWorks)
		.values(value)
		.onConflictDoUpdate({ target: metadataWorks.key, set: value })
		.run();
	onSaved?.(value);
	// A source update also refreshes its single project summary.
	if (work.reference.provider !== "metadata") {
		const identity = mainStore
			.select()
			.from(metadataReferences)
			.where(
				and(
					eq(metadataReferences.provider, work.reference.provider),
					eq(metadataReferences.providerId, work.reference.id),
				),
			)
			.get();
		if (identity) {
			saveWorkSummary(
				cacheStore,
				mainStore,
				{
					...work,
					reference: {
						provider: "metadata",
						mediaType: "anime",
						id: identity.workId,
					},
				},
				fetchedAt,
				detail,
				detailSnapshotId,
				onSaved,
			);
		}
	}
}

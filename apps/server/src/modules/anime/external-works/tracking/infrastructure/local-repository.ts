import { eq } from "drizzle-orm";
import type { Store } from "../../../../../platform/database/store.js";
import type { MetadataWorkIndex } from "../../metadata/persistence.js";
import type { TrackingListEntry } from "../domain/list.js";
import type { LocalTrackingEntry, LocalTrackingStore } from "../ports.js";
import { localTrackingEntries } from "./schema.js";

export class LocalTrackingRepository implements LocalTrackingStore {
	constructor(
		private readonly store: Store,
		private readonly metadata: Pick<MetadataWorkIndex, "workSummary">,
	) {}

	list(): TrackingListEntry[] {
		return this.store
			.select()
			.from(localTrackingEntries)
			.all()
			.map((row) => {
				const { workKey, title, ...viewing } = row;
				const work = this.metadata.workSummary(workKey);
				const titles = work?.titles.map(({ value }) => value) ?? [];
				if (title && !titles.includes(title)) titles.push(title);
				return {
					...viewing,
					...(work?.nextAiringEpisode && work.nextAiringAt
						? {
								nextAiringEpisode: {
									episode: work.nextAiringEpisode,
									airingAt: work.nextAiringAt,
								},
								airingFetchedAt: work.fetchedAt,
							}
						: {}),
					id: workKey,
					mediaId: workKey,
					titles,
					...(work ? { titleVariants: work.titles } : {}),
					format: work?.format ?? null,
					year: work?.year ?? null,
					episodeCount: work?.episodeCount ?? null,
					coverUrl: work?.coverUrl ?? null,
				};
			});
	}

	get(mediaId: string): LocalTrackingEntry | null {
		const row = this.store
			.select()
			.from(localTrackingEntries)
			.where(eq(localTrackingEntries.workKey, mediaId))
			.get();
		return row
			? {
					mediaId,
					status: row.status,
					progress: row.progress,
					updatedAt: row.updatedAt,
				}
			: null;
	}

	save({ mediaId, ...viewing }: LocalTrackingEntry): void {
		const titles = this.metadata.workSummary(mediaId)?.titles;
		const title =
			titles?.find(({ kind }) => kind === "native")?.value ??
			titles?.[0]?.value;
		this.store
			.insert(localTrackingEntries)
			.values({ workKey: mediaId, ...viewing, title })
			.onConflictDoUpdate({
				target: localTrackingEntries.workKey,
				set: { ...viewing, ...(title ? { title } : {}) },
			})
			.run();
	}
}

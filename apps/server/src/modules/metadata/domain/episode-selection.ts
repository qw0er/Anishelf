import {
	type EpisodeCatalog,
	preferredWorkTitle,
	type TitleDisplayPreference,
	workTitle,
} from "./model.js";
import type { SourceEpisode, SourceEpisodeCatalog } from "./source-model.js";

type EpisodeFields = Omit<SourceEpisode, "id" | "sort">;

/** One read owns the projection. The separate snapshots retain source IDs and verification evidence. */
export class EpisodeSelection {
	private readonly slots = new Map<number, EpisodeFields>();
	private available = false;

	constructor(private readonly preference: TitleDisplayPreference) {}

	add(catalog: SourceEpisodeCatalog) {
		this.available = true;
		for (const {
			number,
			titles,
			description,
			durationSeconds,
			airDate,
		} of catalog.items) {
			const slot = this.slots.get(number);
			if (!slot) {
				this.slots.set(number, {
					number,
					titles: [...titles],
					description,
					durationSeconds,
					airDate,
				});
				continue;
			}
			slot.titles.push(...titles);
			slot.description ??= description;
			slot.durationSeconds ??= durationSeconds;
			slot.airDate ??= airDate;
		}
	}

	/** Only missing titles trigger another provider. Other fields are filled from the same responses. */
	needs(
		count: number | null | undefined,
		roles: readonly TitleDisplayPreference[] | undefined,
	) {
		if (!this.slots.size || (count && this.slots.size < count)) return true;
		for (const { titles } of this.slots.values()) {
			if (preferredWorkTitle(titles, this.preference)) continue;
			if (!roles || roles.includes(this.preference)) return true;
			if (!preferredWorkTitle(titles, "native") && roles.includes("native"))
				return true;
			if (!titles.length && roles.length) return true;
		}
		return false;
	}

	project(): EpisodeCatalog {
		return {
			unavailable: !this.available,
			items: [...this.slots.values()]
				.sort((a, b) => a.number - b.number)
				.map(({ titles, ...fields }) => ({
					...fields,
					title: workTitle(titles, "", this.preference) || null,
					originalTitle: preferredWorkTitle(titles, "native"),
				})),
		};
	}
}

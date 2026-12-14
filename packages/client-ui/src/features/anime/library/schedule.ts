import { format } from "date-fns";
import type { AnimeLibraryResponse } from "../../../shared/api/contracts.js";

type Card = AnimeLibraryResponse["items"][number];
export type Broadcast = Card & { airing: NonNullable<Card["airing"]> };
export function scheduleDays(items: Card[], now: number) {
	const days = new Map<string, Broadcast[]>();
	const pending: Broadcast[] = [];
	const broadcasts = items
		.filter((item): item is Broadcast => Boolean(item.airing))
		.sort((a, b) => a.airing.airingAt - b.airing.airingAt);
	for (const item of broadcasts) {
		const { airingAt, fetchedAt } = item.airing;
		if (airingAt <= now) {
			if (airingAt > fetchedAt) pending.push(item);
			continue;
		}
		const day = format(airingAt, "yyyy-MM-dd");
		const group = days.get(day) ?? [];
		group.push(item);
		days.set(day, group);
	}
	return { days, pending };
}

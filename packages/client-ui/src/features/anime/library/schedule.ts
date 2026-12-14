import { addDays, format, startOfDay } from "date-fns";
import type { AnimeLibraryResponse } from "../../../shared/api/contracts.js";

type Card = AnimeLibraryResponse["items"][number];
export type Broadcast = Card & { airing: NonNullable<Card["airing"]> };
export function scheduleWindow(now: number) {
	const start = startOfDay(now);
	return {
		scheduleStart: String(start.getTime()),
		scheduleEnd: String(addDays(start, 14).getTime()),
	};
}
export function scheduleDays(items: Card[], now: number) {
	const days = new Map<string, Broadcast[]>();
	const pending: Broadcast[] = [];
	const { scheduleStart, scheduleEnd } = scheduleWindow(now);
	const broadcasts = items
		.flatMap<Broadcast>((item) => {
			if (item.broadcasts)
				return item.broadcasts.map(({ nextPlayback, ...airing }) => ({
					...item,
					airing,
					nextPlayback,
				}));
			return item.airing ? [{ ...item, airing: item.airing }] : [];
		})
		.filter(
			({ airing }) =>
				airing.airingAt >= Number(scheduleStart) &&
				airing.airingAt < Number(scheduleEnd),
		)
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

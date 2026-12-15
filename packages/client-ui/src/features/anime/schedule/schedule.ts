import type { AnimeScheduleResponse } from "@anishelf/contracts/http";
import { addDays, format, startOfDay } from "date-fns";

type Row = AnimeScheduleResponse["rows"][number];
export type Broadcast = AnimeScheduleResponse["works"][string] & {
	airing: Row;
	nextPlayback: Row["nextPlayback"];
};
export function scheduleWindow(now: number) {
	const start = startOfDay(now);
	return {
		timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
		scheduleStart: String(start.getTime()),
		scheduleEnd: String(addDays(start, 14).getTime()),
	};
}
export function scheduleDays(
	data: AnimeScheduleResponse | undefined,
	now: number,
) {
	const days = new Map<string, Broadcast[]>();
	const pending: Broadcast[] = [];
	const { scheduleStart, scheduleEnd } = scheduleWindow(now);
	for (const airing of data?.rows ?? []) {
		const work = data?.works[airing.workKey];
		const { airingAt, nextPlayback } = airing;
		if (
			!work ||
			airingAt < Number(scheduleStart) ||
			airingAt >= Number(scheduleEnd)
		)
			continue;
		const item = { ...work, airing, nextPlayback };
		if (airingAt <= now) {
			if (!airing.confirmed) pending.push(item);
			continue;
		}
		const day = format(airingAt, "yyyy-MM-dd");
		const group = days.get(day) ?? [];
		group.push(item);
		days.set(day, group);
	}
	return { days, pending };
}

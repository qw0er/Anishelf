import { describe, expect, test } from "vitest";
import {
	formatAiringDateTime,
	formatDate,
	formatDateTime,
	formatFuzzyDate,
	formatRelativeTime,
	formatTime,
	getDayBucket,
	getShortTimeZoneName,
	toIsoDateTime,
} from "../../../src/shared/lib/time.js";

describe("shared time utilities", () => {
	test("formats epoch ms instants consistently across helpers", () => {
		const instant = Date.UTC(2026, 9, 24, 15, 30, 0);
		expect(toIsoDateTime(instant)).toBe("2026-10-24T15:30:00.000Z");
		expect(formatDateTime(instant, "en-US")).toBe(
			new Date(instant).toLocaleString("en-US"),
		);
		expect(
			formatDate(instant, "en-US", { year: "numeric", month: "short" }),
		).toBe(
			new Date(instant).toLocaleDateString("en-US", {
				year: "numeric",
				month: "short",
			}),
		);
		expect(
			formatTime(instant, "en-US", { hour: "2-digit", minute: "2-digit" }),
		).toBe(
			new Date(instant).toLocaleTimeString("en-US", {
				hour: "2-digit",
				minute: "2-digit",
			}),
		);
		expect(formatAiringDateTime(instant, "en-US", "Asia/Tokyo")).toContain(
			"Asia/Tokyo",
		);
		expect(getShortTimeZoneName(instant, "en-US")).toBeTruthy();
	});

	test("localizes recent times and countdowns within seven days", () => {
		const now = Date.UTC(2026, 10, 1, 5, 30);
		const week = 7 * 24 * 60 * 60_000;
		expect(formatRelativeTime(now - 59_999, now, "elapsed", "zh-CN")).toBe(
			"刚刚",
		);
		expect(formatRelativeTime(now - 60_000, now, "elapsed", "en")).toBe(
			"1 minute ago",
		);
		expect(formatRelativeTime(now + 1, now, "countdown", "en")).toBe(
			"in 1 minute",
		);
		expect(formatRelativeTime(now + week, now, "countdown", "zh-CN")).toBe(
			"7天后",
		);
		expect(
			formatRelativeTime(now + week + 1, now, "countdown", "en"),
		).toBeNull();
		expect(formatRelativeTime(now - week - 1, now, "elapsed", "en")).toBeNull();
		expect(formatRelativeTime(now, now, "countdown", "en")).toBeNull();
		expect(formatRelativeTime(now + 1, now, "elapsed", "en")).toBeNull();
	});

	test("formatFuzzyDate formats partial calendar dates", () => {
		expect(formatFuzzyDate(null)).toBeNull();
		expect(formatFuzzyDate({ year: null, month: 4, day: 1 })).toBeNull();
		expect(formatFuzzyDate({ year: 2026, month: null, day: null })).toBe(
			"2026",
		);
		expect(formatFuzzyDate({ year: 2026, month: 4, day: null })).toBe(
			"2026-04",
		);
		expect(formatFuzzyDate({ year: 2026, month: 4, day: 5 })).toBe(
			"2026-04-05",
		);
	});

	test("getDayBucket classifies calendar days without fixed 24h drift", () => {
		const ref = new Date(2026, 10, 2, 14, 0, 0);
		const todayMorning = new Date(2026, 10, 2, 1, 0, 0).getTime();
		const yesterdayLate = new Date(2026, 10, 1, 23, 59, 0).getTime();
		const twoDaysAgo = new Date(2026, 9, 31, 23, 59, 0).getTime();

		expect(getDayBucket(todayMorning, ref)).toBe("today");
		expect(getDayBucket(yesterdayLate, ref)).toBe("yesterday");
		expect(getDayBucket(twoDaysAgo, ref)).toBe("earlier");
		expect(getDayBucket(null, ref)).toBe("earlier");
	});
});

import { describe, expect, test } from "vitest";
import {
	isValidEpochMs,
	parseDateMs,
	parseRetryAfterMs,
	secondsToMs,
} from "../../src/shared/time.js";

describe("shared time helpers", () => {
	test("secondsToMs converts seconds to integer milliseconds", () => {
		expect(secondsToMs(0)).toBe(0);
		expect(secondsToMs(1700000000)).toBe(1700000000000);
		expect(secondsToMs(1.5)).toBe(1500);
	});

	test("isValidEpochMs validates non-negative safe integers", () => {
		expect(isValidEpochMs(0)).toBe(true);
		expect(isValidEpochMs(1700000000000)).toBe(true);
		expect(isValidEpochMs(-1)).toBe(false);
		expect(isValidEpochMs(1.5)).toBe(false);
		expect(isValidEpochMs(Number.NaN)).toBe(false);
		expect(isValidEpochMs("1700000000000")).toBe(false);
	});

	test("parseDateMs parses valid date strings and rejects invalid or pre-epoch dates", () => {
		expect(parseDateMs("2026-10-24T00:00:00Z")).toBe(
			Date.parse("2026-10-24T00:00:00Z"),
		);
		expect(parseDateMs("")).toBeNull();
		expect(parseDateMs(null)).toBeNull();
		expect(parseDateMs(undefined)).toBeNull();
		expect(parseDateMs("not-a-date")).toBeNull();
		expect(parseDateMs("1969-12-31T23:59:59Z")).toBeNull();
	});

	test("parseRetryAfterMs handles numeric delays, HTTP dates, and fallbacks", () => {
		const now = 1_700_000_000_000;
		expect(parseRetryAfterMs("30", now)).toBe(now + 30_000);
		expect(parseRetryAfterMs("1.5", now)).toBe(now + 1_500);
		expect(parseRetryAfterMs("Wed, 15 Nov 2023 00:00:00 GMT", now)).toBe(
			Date.parse("Wed, 15 Nov 2023 00:00:00 GMT"),
		);
		expect(parseRetryAfterMs("Thu, 01 Jan 1970 00:00:00 GMT", now)).toBe(now);
		expect(parseRetryAfterMs("invalid", now, 45_000)).toBe(now + 45_000);
		expect(parseRetryAfterMs(undefined, now)).toBe(now + 60_000);
	});
});

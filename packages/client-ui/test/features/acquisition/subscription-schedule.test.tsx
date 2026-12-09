// @vitest-environment happy-dom

import { cleanup } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { formatAiringTime } from "../../../src/features/acquisition/subscriptions/subscription-schedule.js";
import "../../../src/shared/i18n.js";

afterEach(cleanup);
const instant = Date.UTC(2026, 10, 1, 5, 30);
const _schedule = {
	reason: "waiting_for_episode" as const,
	episode: 3,
	airingAt: instant,
	nextCheckAt: instant + 900_000,
	metadataCheckAt: instant,
	metadataFetchedAt: instant - 3600_000,
	metadataFresh: true,
	assessedAt: instant,
	lastAttemptAt: null,
	wakeAt: null,
};
test("absolute airing instants display an explicit browser or selected IANA time zone", () => {
	expect(formatAiringTime(instant, "en", "Asia/Tokyo")).toContain("Asia/Tokyo");
	expect(formatAiringTime(instant, "en", "UTC")).not.toBe(
		formatAiringTime(instant, "en", "Asia/Tokyo"),
	);
	const first = formatAiringTime(instant, "en", "America/New_York"),
		second = formatAiringTime(instant + 3600_000, "en", "America/New_York");
	expect(first).toContain("EDT");
	expect(second).toContain("EST");
});

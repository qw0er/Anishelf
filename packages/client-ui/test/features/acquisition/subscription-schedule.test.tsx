// @vitest-environment happy-dom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { SubscriptionSchedule } from "../../../src/features/acquisition/subscriptions/subscription-schedule.js";
import i18n from "../../../src/shared/i18n.js";
import { formatAiringDateTime } from "../../../src/shared/lib/time.js";

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});
const instant = Date.UTC(2026, 10, 1, 5, 30);
const schedule = {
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
	expect(formatAiringDateTime(instant, "en", "Asia/Tokyo")).toContain(
		"Asia/Tokyo",
	);
	expect(formatAiringDateTime(instant, "en", "UTC")).not.toBe(
		formatAiringDateTime(instant, "en", "Asia/Tokyo"),
	);
	const first = formatAiringDateTime(instant, "en", "America/New_York"),
		second = formatAiringDateTime(instant + 3600_000, "en", "America/New_York");
	expect(first).toContain("EDT");
	expect(second).toContain("EST");
});

test("refreshes the next check countdown and switches to the due state", async () => {
	await i18n.changeLanguage("en");
	vi.useFakeTimers();
	vi.setSystemTime(instant);
	render(<SubscriptionSchedule schedule={schedule} />);
	const check = screen.getByText(/Next resource check/);
	expect(check.textContent).toContain("in 15 minutes");
	expect(check.getAttribute("title")).toBe(
		formatAiringDateTime(schedule.nextCheckAt, "en"),
	);
	act(() => vi.advanceTimersByTime(60_000));
	expect(check.textContent).toContain("in 14 minutes");
	act(() => vi.advanceTimersByTime(14 * 60_000));
	expect(screen.queryByText(/Next resource check/)).toBeNull();
	expect(
		screen.getByText(i18n.t("acquisition.schedule.checkDue")),
	).toBeTruthy();
});

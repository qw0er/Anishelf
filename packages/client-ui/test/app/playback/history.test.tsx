// @vitest-environment happy-dom

import { expect, test } from "vitest";
import { fireEvent, screen } from "../../support/query-test-utils.js";
import { setupAppTest } from "../support/lifecycle.js";
import { renderApp } from "../support/render-app.js";
import { fetcher, file, json } from "../support/state.js";

setupAppTest();

test("history displays saved progress and opens the player with its directory context", async () => {
	const implementation = fetcher.getMockImplementation();
	fetcher.mockImplementation((input, init) => {
		if (String(input) === "/api/history?limit=20&cursor=")
			return Promise.resolve(
				json({
					availability: "checked",
					items: [
						{
							file: file.file,
							progress: {
								positionMs: 40000,
								durationMs: 100000,
								lastViewedAtMs: 1000,
								generation: 1,
								lastSequence: 1,
							},
						},
					],
				}),
			);
		if (!implementation) throw new Error("Missing mock");
		return implementation(input, init);
	});
	renderApp("/history");
	await screen.findByRole("heading", { name: "Playback history" });
	expect(screen.getByText("0:40 / 1:40")).toBeTruthy();
	fireEvent.click(screen.getByRole("link", { name: "Resume: Episode 01.mp4" }));
	await screen.findByLabelText("Video: Episode 01.mp4");
	expect(screen.getByTestId("location").textContent).toContain(
		"/files/file-1?directory=season-1",
	);
});

test("history replaces the current page and can return to the first page", async () => {
	const implementation = fetcher.getMockImplementation();
	fetcher.mockImplementation((input, init) => {
		const url = String(input);
		if (url.startsWith("/api/history?limit=20&cursor=")) {
			const first = url.endsWith("cursor=");
			return Promise.resolve(
				json({
					availability: "checked",
					...(first ? { nextCursor: "older" } : {}),
					items: [
						{
							file: { ...file.file, name: first ? "Newest.mp4" : "Older.mp4" },
							progress: {
								positionMs: 40000,
								durationMs: 100000,
								lastViewedAtMs: 1000,
								generation: 1,
								lastSequence: 1,
							},
						},
					],
				}),
			);
		}
		if (!implementation) throw new Error("Missing mock");
		return implementation(input, init);
	});
	renderApp("/history");
	await screen.findByRole("link", { name: "Resume: Newest.mp4" });
	fireEvent.click(screen.getByRole("button", { name: "Next" }));
	await screen.findByRole("link", { name: "Resume: Older.mp4" });
	expect(screen.queryByRole("link", { name: "Resume: Newest.mp4" })).toBeNull();
	expect(
		screen.getByRole<HTMLButtonElement>("button", { name: "Next" }).disabled,
	).toBe(true);
	fireEvent.click(screen.getByRole("button", { name: "Previous" }));
	await screen.findByRole("link", { name: "Resume: Newest.mp4" });
});

test("history displays enriched anime artwork, title link, and episode details", async () => {
	const implementation = fetcher.getMockImplementation();
	fetcher.mockImplementation((input, init) => {
		if (String(input) === "/api/history?limit=20&cursor=")
			return Promise.resolve(
				json({
					availability: "checked",
					items: [
						{
							file: file.file,
							progress: {
								positionMs: 600_000,
								durationMs: 1_440_000,
								lastViewedAtMs: Date.now(),
								generation: 1,
								lastSequence: 1,
							},
							anime: {
								workId: "work-1",
								workTitle: "Frieren",
								coverUrl: "/api/catalog/works/work-1/artwork/cover",
								episodeId: "ep-1",
								kind: "regular",
								number: "1",
								label: "Episode 1",
							},
						},
					],
				}),
			);
		if (!implementation) throw new Error("Missing mock");
		return implementation(input, init);
	});
	renderApp("/history");
	const workLink = await screen.findByRole("link", { name: "Frieren" });
	expect(workLink.getAttribute("href")).toBe("/anime/work-1");
	expect(screen.getByText(/Episode 1/)).toBeTruthy();
	expect(screen.getByText(/14m left/)).toBeTruthy();
	const resume = screen.getByRole("link", { name: "Resume: Episode 01.mp4" });
	expect(resume.getAttribute("href")).toContain("anime=work-1");
	expect(resume.getAttribute("href")).toContain("episode=ep-1");
});

test.each([
	{ positionMs: 87000, completed: true, action: "Rewatch" },
	{ positionMs: 99000, completed: false, action: "Resume" },
])(
	"history uses the saved completion state to show $action",
	async ({ positionMs, completed, action }) => {
		const implementation = fetcher.getMockImplementation();
		fetcher.mockImplementation((input, init) => {
			if (String(input) === "/api/history?limit=20&cursor=")
				return Promise.resolve(
					json({
						availability: "checked",
						items: [
							{
								file: file.file,
								progress: {
									completed,
									positionMs,
									durationMs: 100000,
									lastViewedAtMs: 1000,
									generation: 1,
									lastSequence: 1,
								},
							},
						],
					}),
				);
			if (!implementation) throw new Error("Missing mock");
			return implementation(input, init);
		});
		renderApp("/history");
		await screen.findByRole("link", { name: `${action}: Episode 01.mp4` });
	},
);

test.each(["checked", "unknown"])(
	"history explains its %s empty state",
	async (availability) => {
		const implementation = fetcher.getMockImplementation();
		fetcher.mockImplementation((input, init) => {
			if (String(input) === "/api/history?limit=20&cursor=")
				return Promise.resolve(json({ availability, items: [] }));
			if (!implementation) throw new Error("Missing mock");
			return implementation(input, init);
		});
		renderApp("/history");
		await screen.findByText(
			availability === "unknown"
				? "Scan your library to check which watched files are available."
				: "No playback history yet. Watch a file from your library to see it here.",
		);
	},
);

import { readFile } from "node:fs/promises";
import type {
	AuthSessionResponse,
	MetadataAiringResponse,
	SavePlaybackProgressRequest,
	TrackingPreviewResponse,
} from "@anishelf/contracts/http";
import { expect, type Page } from "@playwright/test";
import {
	fixtureWork,
	fixtureWorkId,
	sampleName,
	secondEpisode,
	test,
} from "./fixtures.mts";
import {
	player,
	position,
	seek,
	signIn,
	waitForPlayer,
} from "./playback-helpers.mts";

test.use({ media: "episodes" });

test("selects Local without a token and edits a work without media files", async ({
	page,
	backend,
}) => {
	await signIn(page, "/settings", backend.password);
	await page.getByRole("link", { name: "Account", exact: true }).click();
	const service = page.getByRole("combobox", { name: "Tracking service" });
	await service.selectOption("local");
	await expect(page.locator("#tracking-credential")).toHaveCount(0);
	await page.getByRole("button", { name: "Use local tracking" }).click();
	await expect(page.getByText("Local tracking active")).toBeVisible();
	await page.goto(
		`/anime/tracked/${encodeURIComponent(`bangumi:anime:${fixtureWorkId}`)}`,
	);
	await expect(
		page.getByRole("heading", { name: fixtureWork, exact: true }),
	).toBeVisible();
	await expect(page.getByText("No local viewing record")).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Refresh the tracking service list" }),
	).toHaveCount(0);
	await page.getByRole("button", { name: "Edit progress" }).click();
	const editor = page.getByRole("dialog", { name: "Edit progress" });
	const status = editor.getByLabel("Tracking status");
	await expect(status.locator("option")).toHaveText([
		"Watching",
		"Planning",
		"Completed",
		"Paused",
		"Dropped",
		"Rewatching",
	]);
	await editor.getByLabel("Episodes watched", { exact: true }).fill("2");
	await status.selectOption("completed");
	await editor.getByRole("button", { name: "Save", exact: true }).click();
	await expect(
		editor.getByText("Current: 2 episodes · Completed"),
	).toBeVisible();
	await status.selectOption("paused");
	await editor.getByRole("button", { name: "Save", exact: true }).click();
	await expect(editor.getByText("Current: 2 episodes · Paused")).toBeVisible();
	await page.reload();
	await expect(page.getByText("Paused", { exact: true })).toBeVisible();
	const libraryRequests: string[] = [];
	await page.route("**/api/anime/library?*", (route) => {
		libraryRequests.push(route.request().url());
		return route.abort();
	});
	const calendar = page.waitForResponse((response) =>
		response.url().includes("/api/anime/schedule?"),
	);
	await page.goto("/schedule");
	expect((await calendar).status()).toBe(200);
	await expect(
		page.getByRole("heading", { name: "No upcoming broadcasts" }),
	).toBeVisible();
	expect(libraryRequests).toEqual([]);
});

async function connectTracking(page: Page, origin: string) {
	const session = await page.request.get("/api/auth/session");
	await expect(session).toBeOK();
	const { csrfToken }: AuthSessionResponse = await session.json();
	if (!csrfToken) throw new Error("Missing CSRF token after sign-in.");
	const headers = { origin, "x-csrf-token": csrfToken };
	const preview = await page.request.post("/api/tracking/account/preview", {
		headers,
		data: { providerKey: "bangumi", credential: "playwright-fixture-token" },
	});
	await expect(preview).toBeOK();
	const { candidateId, generation }: TrackingPreviewResponse =
		await preview.json();
	const confirmation = await page.request.post(
		"/api/tracking/account/confirm",
		{
			headers,
			data: { candidateId, generation },
		},
	);
	await expect(confirmation).toBeOK();
}

async function confirmEpisode(page: Page, fileName: string, number: string) {
	await page.getByRole("link", { name: "Review", exact: true }).click();
	const row = page.getByRole("listitem").filter({ hasText: fileName });
	await row.getByRole("link", { name: "Inspect resource" }).click();
	await page
		.getByLabel("Provider ID or work URL")
		.fill(`https://bgm.tv/subject/${fixtureWorkId}`);
	await page.getByRole("button", { name: "Look up", exact: true }).click();
	await page.getByLabel("Episode numbers").fill(number);
	const reason = page.getByLabel("Correction reason");
	if (await reason.isVisible())
		await reason.fill("Confirmed fixture episode number");
	await page
		.getByRole("button", { name: "Preview association", exact: true })
		.click();
	await expect(
		page.getByText(`Episode ${number}`, { exact: true }),
	).toBeVisible();
	await page
		.getByRole("button", { name: "Confirm association", exact: true })
		.click();
	const showEvidence = page.getByRole("button", { name: /Show evidence/ });
	if (await showEvidence.isVisible()) await showEvidence.click();
	// The link appears after the review reloads with the saved association and
	// remains available after the success notification expires.
	const associatedWork = page.getByRole("link", {
		name: fixtureWork,
		exact: true,
	});
	await expect(
		associatedWork,
		`Saved association for ${fileName}`,
	).toBeVisible();
	await associatedWork.click();
	await expect(
		page.getByRole("heading", { name: fixtureWork, exact: true }),
	).toBeVisible();
}

test("review drafts survive disclosure and work details support keyboard tabs", async ({
	page,
	backend,
}) => {
	await page.setViewportSize({ width: 375, height: 720 });
	await signIn(page, "/review", backend.password);
	await page
		.getByRole("listitem")
		.filter({ hasText: sampleName })
		.getByRole("link", { name: "Inspect resource" })
		.click();
	await page.getByRole("button", { name: /Show evidence/ }).click();
	await page.getByRole("button", { name: "Reject with reason" }).click();
	const reason = page.getByLabel("Reason (optional)");
	await reason.fill("Draft reason");
	await expect(page.locator("#rejection-reason")).toHaveCount(1);
	await page.getByRole("button", { name: /Hide evidence/ }).click();
	await expect(reason).toBeHidden();
	await page.getByRole("button", { name: /Show evidence/ }).click();
	await expect(reason).toBeVisible();
	await expect(reason).toHaveValue("Draft reason");

	await page.setViewportSize({ width: 1100, height: 800 });
	await confirmEpisode(page, sampleName, "1");
	await expect(
		page.getByRole("heading", { name: "Episode 1 · First Light" }),
	).toBeVisible();
	await page.getByRole("heading", { name: "Episode 1 · First Light" }).click({
		button: "right",
	});
	await expect(
		page.getByRole("menuitem", { name: "Show in Files" }),
	).toBeVisible();
	await page.keyboard.press("Escape");
	const related = page.getByRole("button", { name: "Related works" });
	await expect(related).toBeVisible();
	await page.setViewportSize({ width: 375, height: 720 });
	const tabs = page.getByRole("tablist").filter({ hasText: "Schedule & info" });
	const episodes = tabs.getByRole("tab", { name: "Episodes and versions" });
	const schedule = tabs.getByRole("tab", { name: "Schedule & info" });
	await expect(episodes).toHaveAttribute("aria-selected", "true");
	await episodes.focus();
	await episodes.press("ArrowRight");
	await expect(schedule).toBeFocused();
	await schedule.press("Enter");
	await expect(schedule).toHaveAttribute("aria-selected", "true");
	await expect(
		page.getByRole("tabpanel", { name: "Schedule & info" }),
	).toBeVisible();
	await expect(related).toBeHidden();
	await page.setViewportSize({ width: 1100, height: 800 });
	await expect(related).toBeVisible();
});

for (const viewport of [
	{ width: 1100, height: 800 },
	{ width: 375, height: 720 },
]) {
	test(`manual episode mapping fits a ${viewport.width}px viewport`, async ({
		page,
		backend,
	}) => {
		await page.route("**/api/metadata/*/airing?*", (route) =>
			route.fulfill({
				json: {
					snapshotId: "airing-fixture",
					fetchedAt: Date.now(),
					stale: false,
					refreshing: false,
					refreshError: null,
					data: {
						items: [{ id: "aired-2", episode: 2, airingAt: 1 }],
						page: 1,
						perPage: 25,
						hasNextPage: false,
					},
				} satisfies MetadataAiringResponse,
			}),
		);
		await signIn(page, "/review", backend.password);
		await confirmEpisode(page, sampleName, "1");
		await page.setViewportSize(viewport);
		const api = "/api/acquisition/downloads/batch/manual";
		const video = `Batch/${"LongReleaseName".repeat(10)}-19.mkv`;
		const subtitle = video.replace(/\.mkv$/, ".zh.ass");
		await page.route(`**${api}/preview`, async (route) => {
			expect(route.request().postDataJSON()).toMatchObject({
				episodes: [2],
				source: { kind: "magnet" },
			});
			await route.fulfill({
				json: {
					code: null,
					previewId: "preview-1",
					episodes: [2],
					videos: [
						{
							index: 0,
							path: video,
							sizeBytes: 100,
							suggested: false,
							suggestedEpisode: null,
							subtitles: [subtitle],
						},
					],
				},
			});
		});
		await page.route(`**${api}`, async (route) => {
			expect(route.request().postDataJSON()).toMatchObject({
				previewId: "preview-1",
				selections: [{ episode: 2, videoIndex: 0 }],
			});
			await route.fulfill({
				json: { items: [{ episode: 2, existing: false, intentId: "task-1" }] },
			});
		});
		await expect(
			page.getByRole("button", { name: "Download episode 2" }),
		).toHaveText("Download");
		await page.getByRole("button", { name: "Download…", exact: true }).click();
		const scope = page.getByRole("dialog", { name: "Download episodes" });
		const episode = scope.getByRole("button", {
			name: "Episode 2",
			exact: true,
		});
		await expect(scope.getByText("0 selected", { exact: true })).toBeVisible();
		await expect(
			scope.getByRole("button", { name: "Find and download" }),
		).toBeDisabled();
		await episode.press("Space");
		await expect(episode).toHaveAttribute("aria-pressed", "true");
		await expect(scope.getByText("1 selected", { exact: true })).toBeVisible();
		await scope.getByRole("button", { name: "Clear selection" }).click();
		await expect(episode).toHaveAttribute("aria-pressed", "false");
		await scope
			.getByRole("button", { name: "Select all aired missing episodes" })
			.click();
		await expect(episode).toHaveAttribute("aria-pressed", "true");
		expect(
			await scope.evaluate((node) => node.scrollWidth - node.clientWidth),
		).toBeLessThanOrEqual(1);
		await scope.getByRole("button", { name: "Provide torrent…" }).click();
		const panel = page.getByRole("dialog", { name: "Provide torrent…" });
		await expect(panel).toBeVisible();
		await panel
			.getByLabel("Magnet link")
			.fill(`magnet:?xt=urn:btih:${"a".repeat(40)}`);
		await panel.getByRole("button", { name: "Read file list" }).click();
		await expect(panel.getByText(video, { exact: true })).toBeVisible();
		await panel
			.getByRole("spinbutton", { name: `Episode number for ${video}` })
			.fill("2");
		await expect(panel.getByText(subtitle, { exact: true })).toBeVisible();
		expect(
			await panel.evaluate((node) => node.scrollWidth - node.clientWidth),
		).toBeLessThanOrEqual(1);
		await expect
			.poll(async () => {
				const box = await panel.boundingBox();
				if (!box || box.x < -1 || box.x + box.width > viewport.width + 1)
					return false;
				return viewport.width < 640
					? Math.abs(box.y + box.height - viewport.height) < 2
					: Math.abs(box.x + box.width / 2 - viewport.width / 2) < 2;
			})
			.toBe(true);
		const submit = page.waitForResponse(
			(response) => response.url().endsWith(api) && response.ok(),
		);
		await panel
			.getByRole("button", { name: "Download 1 episode", exact: true })
			.click();
		await submit;
		await expect(scope).toBeVisible();
	});
}

test("resumes the last unfinished episode directly from its Library poster", async ({
	page,
	backend,
}) => {
	await signIn(page, "/review", backend.password);
	await confirmEpisode(page, sampleName, "1");
	await page
		.getByRole("link", { name: "Play: Episode 1 · First Light", exact: true })
		.click();
	const title = `${fixtureWork} — Episode 1`;
	await waitForPlayer(page, title);
	await seek(page, 0.4, title);
	await expect
		.poll(async () => Number(await position(page, title).inputValue()))
		.toBeGreaterThan(12000);
	await page.getByRole("link", { name: "Library", exact: true }).click();
	const resume = page.getByRole("link", {
		name: /^Resume Ep\. 1 at .*Playwright Fixture Anime$/,
	});
	await expect(resume).toBeVisible();
	await resume.click();
	await waitForPlayer(page, title);
	await expect
		.poll(async () => Number(await position(page, title).inputValue()))
		.toBeGreaterThan(12000);
	await expect(player(page, title).locator(".lmp-transport")).toHaveAttribute(
		"aria-label",
		"Pause",
	);
});

test("confirms episode associations, records a natural completion and plays the next episode on request", async ({
	page,
	backend,
}) => {
	test.setTimeout(120_000);
	await signIn(page, "/review", backend.password);
	await confirmEpisode(page, sampleName, "1");
	await confirmEpisode(page, secondEpisode, "2");

	await page.getByRole("link", { name: "Library", exact: true }).click();
	await page.getByRole("link", { name: fixtureWork, exact: true }).click();
	await expect(
		page.getByRole("link", { name: "Play: Episode 2", exact: true }),
	).toBeVisible();
	await connectTracking(page, backend.origin);
	await page
		.getByRole("link", { name: "Play: Episode 1 · First Light", exact: true })
		.click();
	const first = `${fixtureWork} — Episode 1`;
	const second = `${fixtureWork} — Episode 2`;
	await waitForPlayer(page, first);
	await expect(player(page, first).locator(".lmp-transport")).toHaveAttribute(
		"aria-label",
		"Play",
	);

	const nearEnd = page.waitForResponse((response) => {
		if (!response.ok() || !response.url().endsWith("/progress")) return false;
		const body: SavePlaybackProgressRequest = response.request().postDataJSON();
		return !!body.durationMs && body.positionMs / body.durationMs > 0.87;
	});
	await seek(page, 0.95, first);
	await nearEnd;
	const completionCount = async () =>
		(await readFile(backend.logPath, "utf8")).split(
			'"event":"playback.completion_queued"',
		).length - 1;
	expect(await completionCount()).toBe(0);

	await seek(page, 0, first);
	await expect
		.poll(async () => Number(await position(page, first).inputValue()))
		.toBeLessThan(500);
	const naturalEnd = page.waitForResponse(
		(response) => {
			if (!response.ok() || !response.url().endsWith("/progress")) return false;
			const body: SavePlaybackProgressRequest = response
				.request()
				.postDataJSON();
			return body.naturalEnd === true && (body.normalPlayedMs ?? 0) >= 30_000;
		},
		{ timeout: 50_000 },
	);
	await player(page, first).locator(".lmp-transport").click();
	await naturalEnd;
	await expect.poll(completionCount).toBe(1);
	await expect(player(page, first).locator(".lmp-transport")).toHaveAttribute(
		"aria-label",
		"Replay",
	);
	await expect(player(page, second)).toHaveCount(0);

	await player(page, first)
		.getByRole("button", { name: "Next: Episode 2", exact: true })
		.click();
	await waitForPlayer(page, second);
	await expect
		.poll(async () => Number(await position(page, second).inputValue()))
		.toBeGreaterThan(2_000);
});

// @vitest-environment happy-dom

import { expect, test } from "vitest";
import type { AnimeLibraryResponse } from "../../../src/shared/api/contracts.js";
import { animeFixture } from "../../fixtures/anime.js";
import {
	fireEvent,
	screen,
	waitFor,
	within,
} from "../../support/query-test-utils.js";
import { trackingProvider } from "../../support/tracking-fixture.js";
import { mockAnime } from "../support/anime.js";
import { setupAppTest } from "../support/lifecycle.js";
import { renderApp } from "../support/render-app.js";
import { appFixture, fetcher, json, requiredFetch } from "../support/state.js";

setupAppTest();

test("AniList library shows status and remote-only details, keeps filters and refreshes", async () => {
	const detail = animeFixture();
	mockAnime(detail);
	const fallback = fetcher.getMockImplementation();
	const tracking: AnimeLibraryResponse["tracking"] = {
		provider: trackingProvider,
		accountId: "anilist:7",
		generation: "list-fixture",
		state: "connected",
		fetchedAt: 1000,
		stale: true,
		refreshing: false,
		error: { code: "unavailable", retryAt: 2000 },
	};
	const remote = {
		...detail.work,
		id: "anilist-2",
		localWorkId: null,
		displayTitle: "Remote work",
		reference: { provider: "anilist", mediaType: "anime", id: "2" },
		availableEpisodes: 0,
		availableRegularEpisodes: 0,
		viewing: { status: "planned", progress: 0, updatedAt: 1 },
	};
	fetcher.mockImplementation(async (input, init) => {
		const path = String(input);
		if (path === "/api/tracking/account")
			return json({
				provider: trackingProvider,
				generation: tracking.generation,
				account: { id: "anilist:7", name: "Fixture" },
				state: "connected",
				connectivity: "available",
				checkedAt: 0,
			});
		if (path.startsWith("/api/anime/library?")) {
			const params = new URL(path, "http://localhost").searchParams;
			return json({
				items:
					params.get("scope") === "all"
						? [
								remote,
								{
									...detail.work,
									localWorkId: detail.work.id,
									viewing: { status: "watching", progress: 3, updatedAt: 1 },
								},
							]
						: [
								{
									...detail.work,
									localWorkId: detail.work.id,
									viewing: { status: "watching", progress: 3, updatedAt: 1 },
								},
							],
				page: 1,
				perPage: 24,
				total: params.get("scope") === "all" ? 2 : 1,
				hasNextPage: false,
				localState: "available",
				tracking,
			});
		}
		if (path === "/api/tracking/refresh") {
			tracking.fetchedAt = Date.now();
			tracking.stale = false;
			tracking.error = null;
			return json({ ...tracking, entries: [] });
		}
		if (path.startsWith("/api/tracking/entries/anilist%3Aanime%3A2?"))
			return json({
				...tracking,
				entry: {
					id: 1,
					mediaId: 2,
					progress: 0,
					status: "planned",
					updatedAt: 1,
					titles: ["Remote work"],
					format: "TV",
					year: 2025,
					episodeCount: 12,
					coverUrl: null,
				},
			});
		if (path.startsWith("/api/metadata/missing-2"))
			return json(
				{ message: "Unavailable", code: "METADATA_UNAVAILABLE" },
				503,
			);
		if (!fallback) throw new Error("Missing fetch fixture");
		return fallback(input, init);
	});
	renderApp("/");
	const localCard = await screen.findByRole("link", { name: "Frieren" });
	const localItem = localCard.closest("li") as HTMLElement;
	expect(within(localItem).getByTitle("Watching")).toBeTruthy();
	expect(within(localCard).getByText("3/3")).toBeTruthy();
	const localDescription = document.getElementById(
		localCard.getAttribute("aria-describedby") ?? "",
	);
	expect(localDescription?.textContent).toContain("Watching");
	expect(localDescription?.textContent).toContain("3 / 3 episodes");
	const toolbar = within(
		screen.getByRole("group", { name: "Library controls" }),
	);
	expect(toolbar.getByRole("button", { name: "Search" })).toBeTruthy();
	expect(toolbar.getByRole("button", { name: "Filters" })).toBeTruthy();
	expect(toolbar.getByRole("button", { name: "Sort by" })).toBeTruthy();
	const refreshButton = screen.getByRole("button", {
		name: "Refresh the tracking service list",
	});
	expect(refreshButton.textContent).toBe("AniList");
	expect(screen.queryByRole("group", { name: "Library scope" })).toBeNull();
	expect(screen.queryByRole("group", { name: "Viewing status" })).toBeNull();
	expect(screen.getByRole("link", { name: "Remote work" })).toBeTruthy();
	fireEvent.click(screen.getByRole("button", { name: "Filters" }));
	const scopeGroup = screen.getByRole("group", { name: "Library scope" });
	expect(
		within(scopeGroup)
			.getByRole("button", { name: "All works" })
			.getAttribute("aria-pressed"),
	).toBe("true");
	fireEvent.click(
		within(scopeGroup).getByRole("button", { name: "Local library" }),
	);
	fireEvent.click(
		screen.getAllByRole("button", { name: "Close" })[0] as Element,
	);
	await waitFor(() =>
		expect(screen.queryByRole("link", { name: "Remote work" })).toBeNull(),
	);
	fireEvent.click(screen.getByRole("button", { name: "Filters" }));
	fireEvent.click(
		within(screen.getByRole("group", { name: "Library scope" })).getByRole(
			"button",
			{ name: "All works" },
		),
	);
	fireEvent.click(
		within(screen.getByRole("group", { name: "Viewing status" })).getByRole(
			"button",
			{ name: "Planning" },
		),
	);
	fireEvent.click(
		screen.getAllByRole("button", { name: "Close" })[0] as Element,
	);
	const remoteLink = await screen.findByRole("link", { name: "Remote work" });
	expect(remoteLink.getAttribute("href")).toContain(
		"/anime/tracked/anilist%3Aanime%3A2?",
	);
	await waitFor(() =>
		expect(screen.getByTestId("location").textContent).toContain(
			"viewingStatus=planned",
		),
	);
	fireEvent.click(
		screen.getByRole("button", { name: "Refresh the tracking service list" }),
	);
	await waitFor(() =>
		expect(
			fetcher.mock.calls.some(
				([url, init]) =>
					url === "/api/tracking/refresh" && init?.method === "POST",
			),
		).toBe(true),
	);
	await waitFor(() =>
		expect(
			screen.queryByText("Showing cached the tracking service viewing state."),
		).toBeNull(),
	);
	await screen.findByText("the tracking service list refreshed.", {
		selector: "[data-slot=toast-title]",
	});
	fireEvent.click(await screen.findByRole("link", { name: "Remote work" }));
	await screen.findByRole("heading", { name: "Remote work", level: 1 });
	const remoteState = within(
		screen.getByRole("region", { name: "the tracking service viewing state" }),
	);
	expect(remoteState.getByText("Planning")).toBeTruthy();
	expect(remoteState.getByText("0 / 12")).toBeTruthy();
	expect(remoteState.queryByRole("heading")).toBeNull();
	expect(
		screen.getByText("No local resources are associated with this work."),
	).toBeTruthy();
	expect(screen.queryByRole("button", { name: /Play:/ })).toBeNull();
	fireEvent.click(screen.getByRole("link", { name: "Back to library" }));
	await screen.findByRole("heading", { name: "Anime library" });
	expect(screen.getByTestId("location").textContent).toContain(
		"scope=all&viewingStatus=planned",
	);
	expect(
		fetcher.mock.calls.some(([url]) =>
			String(url).includes("/api/catalog/confirmations"),
		),
	).toBe(false);
});

test("posters load during an account lookup failure and restore the saved viewing filter on reconnection", async () => {
	mockAnime(animeFixture());
	const fallback = fetcher.getMockImplementation();
	let failed = true;
	fetcher.mockImplementation(async (input, init) => {
		if (String(input) === "/api/tracking/account") {
			if (failed)
				return json(
					{ error: { code: "TRACKING_UNAVAILABLE", message: "Unavailable" } },
					503,
				);
			return json({
				provider: trackingProvider,
				generation: "fixture",
				account: { id: "anilist:7", name: "Fixture" },
				state: "connected",
				connectivity: "available",
				checkedAt: 1,
			});
		}
		return requiredFetch(fallback)(input, init);
	});
	renderApp("/?scope=all&viewingStatus=planned&query=Frieren&page=2");
	const retry = await screen.findByRole("button", {
		name: "Refresh connection",
	});
	await screen.findByRole("link", { name: "Frieren" });
	expect(screen.getByTestId("location").textContent).toContain(
		"viewingStatus=planned",
	);
	expect(
		fetcher.mock.calls.some(([path]) => {
			const url = new URL(String(path), "http://localhost");
			return (
				url.pathname === "/api/anime/library" &&
				url.searchParams.get("includeTracking") === "false" &&
				!url.searchParams.has("viewingStatus") &&
				!url.searchParams.has("generation") &&
				url.searchParams.get("query") === "Frieren"
			);
		}),
	).toBe(true);
	failed = false;
	fireEvent.click(retry);
	await waitFor(() =>
		expect(
			fetcher.mock.calls.some(([path]) => {
				const url = new URL(String(path), "http://localhost");
				return (
					url.pathname === "/api/anime/library" &&
					url.searchParams.get("scope") === "all" &&
					url.searchParams.get("viewingStatus") === "planned" &&
					url.searchParams.get("query") === "Frieren" &&
					url.searchParams.get("page") === "2" &&
					url.searchParams.get("generation") === "fixture"
				);
			}),
		).toBe(true),
	);
	expect(
		fetcher.mock.calls.some(([path]) =>
			String(path).startsWith("/api/catalog/works?"),
		),
	).toBe(false);
});

test("Library filters allow All works before local setup and disable viewing state without an account", async () => {
	appFixture.settings = { resourceRoots: [] };
	renderApp("/");
	const filters = await screen.findByRole("button", { name: "Filters" });
	expect(screen.queryByRole("group", { name: "Library scope" })).toBeNull();
	fireEvent.click(filters);
	const viewingGroup = screen.getByRole("group", { name: "Viewing status" });
	const allStatus = within(viewingGroup).getByRole("button", { name: "All" });
	expect(allStatus.hasAttribute("disabled")).toBe(true);
	expect(allStatus.getAttribute("aria-pressed")).toBe("true");
	expect(
		within(screen.getByRole("group", { name: "Library scope" }))
			.getByRole("button", { name: "All works" })
			.getAttribute("aria-pressed"),
	).toBe("true");
	await waitFor(() =>
		expect(
			fetcher.mock.calls.some(([path]) => {
				const url = new URL(String(path), "http://localhost");
				return (
					url.pathname === "/api/anime/library" &&
					url.searchParams.get("scope") === "all"
				);
			}),
		).toBe(true),
	);
	await screen.findByText(/No associated anime yet/);
});

test("schedule groups local days, separates unconfirmed times and keeps the schedule return path", async () => {
	const fallback = requiredFetch(fetcher.getMockImplementation());
	const now = Date.now();
	const tomorrow = new Date(now);
	tomorrow.setDate(tomorrow.getDate() + 1);
	tomorrow.setHours(0, 0, 0, 0);
	const at = tomorrow.getTime();
	const works = ["Midnight", "Later", "Next day", "Expired", "Aired"];
	function row(workKey: string, airingAt: number, fetchedAt = now) {
		return {
			workKey,
			episode: 7,
			airingAt,
			fetchedAt,
			confirmed: airingAt <= fetchedAt,
			nextPlayback: null,
		};
	}
	fetcher.mockImplementation(async (input, init) => {
		const path = String(input);
		if (path === "/api/tracking/account")
			return json({
				provider: trackingProvider,
				account: { id: "anilist:7" },
				generation: "fixture",
				state: "connected",
			});
		if (path.startsWith("/api/anime/schedule?")) {
			const params = new URL(path, "http://localhost").searchParams;
			expect(params.get("generation")).toBe("fixture");
			expect(params.has("page")).toBe(false);
			return json({
				activeCount: works.length,
				works: Object.fromEntries(
					works.map((id) => [
						id,
						{ id, displayTitle: id, localWorkId: id, progress: 3 },
					]),
				),
				rows: [
					row("Aired", now - 5000),
					row("Expired", now - 3000, now - 6000),
					row("Midnight", at),
					row("Later", at + 3600000),
					row("Next day", at + 36 * 3600000),
				],
				tracking: {
					accountId: "anilist:7",
					provider: trackingProvider,
					generation: "fixture",
					fetchedAt: now,
					stale: true,
					refreshing: false,
					error: { code: "unavailable", retryAt: null },
				},
			});
		}
		return fallback(input, init);
	});
	renderApp("/schedule");
	await screen.findByText("Midnight");
	expect(screen.getByText(/Tomorrow/)).toBeTruthy();
	expect(
		screen.getByText(Intl.DateTimeFormat().resolvedOptions().timeZone),
	).toBeTruthy();
	expect(screen.getByText(/Cached schedule/)).toBeTruthy();
	expect(screen.getByText(/Awaiting confirmation/)).toBeTruthy();
	expect(screen.queryByText("Aired")).toBeNull();
	const main = within(screen.getByRole("main"));
	expect(main.getAllByRole("list")).toHaveLength(3);
	expect(main.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(
		["Midnight", "Later", "Next%20day", "Expired"].map(
			(id) => `/anime/${id}?library=%2Fschedule`,
		),
	);
});

test("disconnected schedule keeps the standard page panel and links to tracking setup", async () => {
	renderApp("/schedule");
	const title = await screen.findByRole("heading", {
		name: "Schedule unavailable",
	});
	expect(title.closest('[data-slot="card"]')).toBeTruthy();
	expect(
		screen
			.getByRole("heading", { name: "Airing schedule" })
			.closest(".page-header"),
	).toBeTruthy();
	expect(
		within(screen.getByRole("main"))
			.getByRole("link", { name: "Settings" })
			.getAttribute("href"),
	).toBe("/settings?section=account");
});

test("schedule with no announced broadcasts offers the library inside its empty state", async () => {
	const fallback = requiredFetch(fetcher.getMockImplementation());
	const account = {
		provider: trackingProvider,
		generation: "fixture",
		state: "connected",
		account: { id: "anilist:7" },
	};
	fetcher.mockImplementation(async (input, init) => {
		const path = String(input);
		if (path === "/api/tracking/account") return json(account);
		if (path.startsWith("/api/anime/schedule?"))
			return json({
				activeCount: 1,
				works: {},
				rows: [],
				tracking: {
					...account,
					accountId: account.account.id,
					fetchedAt: Date.now(),
					stale: false,
					refreshing: false,
					error: null,
				},
			});
		return fallback(input, init);
	});
	renderApp("/schedule");
	const empty = await screen.findByRole("region", {
		name: "No upcoming broadcasts",
	});
	expect(
		within(empty).getByRole("link", { name: "Library" }).getAttribute("href"),
	).toBe("/");
	expect(screen.getByRole("button", { name: "Refresh schedule" })).toBeTruthy();
});

test("schedule includes repeated broadcasts through day fourteen and excludes the following midnight", async () => {
	const fallback = requiredFetch(fetcher.getMockImplementation());
	const now = Date.now();
	const start = new Date(now);
	start.setHours(0, 0, 0, 0);
	const end = new Date(start);
	end.setDate(end.getDate() + 14);
	const episode = (episode: number, airingAt: number) => ({
		workKey: "local",
		episode,
		airingAt,
		fetchedAt: now,
		nextPlayback: null,
	});
	const account = {
		provider: trackingProvider,
		generation: "fixture",
		state: "connected",
		account: { id: "anilist:7" },
	};
	fetcher.mockImplementation(async (input, init) => {
		const path = String(input);
		if (path === "/api/tracking/account") return json(account);
		if (path.startsWith("/api/anime/schedule?")) {
			const params = new URL(path, "http://localhost").searchParams;
			expect(params.get("scheduleStart")).toBe(String(start.getTime()));
			expect(params.get("scheduleEnd")).toBe(String(end.getTime()));
			return json({
				activeCount: 1,
				works: {
					local: { ...animeFixture().work, localWorkId: "local", progress: 2 },
				},
				rows: [
					episode(7, now + 86400000),
					episode(8, end.getTime() - 1000),
					episode(9, end.getTime()),
				],
				tracking: {
					...account,
					accountId: account.account.id,
					fetchedAt: now,
					stale: false,
					refreshing: false,
					error: null,
				},
			});
		}
		return fallback(input, init);
	});
	renderApp("/schedule");
	await screen.findByText("Episode 7");
	expect(screen.getByText("Episode 8")).toBeTruthy();
	expect(screen.queryByText("Episode 9")).toBeNull();
	expect(screen.getAllByText("Frieren")).toHaveLength(2);
});

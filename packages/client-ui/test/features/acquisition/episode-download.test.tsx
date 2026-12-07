// @vitest-environment happy-dom
import { createHashRouter, RouterProvider } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import { EpisodeDownloadAction } from "../../../src/features/acquisition/downloads/episode-download-action.js";
import * as api from "../../../src/shared/api/client.js";
import type { DownloadActivity } from "../../../src/shared/api/contracts.js";
import { queryClient } from "../../setup.js";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "../../support/query-test-utils.js";

afterEach(() => {
	cleanup();
	queryClient.clear();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});
const item: DownloadActivity["items"][number] = {
	origin: "one-off",
	canRetryAcquisition: true,
	id: "task",
	revision: "one",
	workKey: "anilist:anime:1",
	candidateId: "candidate",
	episode: 3,
	title: "Release",
	state: "bound",
	transfer: "downloading",
	progress: 0.42,
	ingestion: "not-ready",
	error: null,
	attempts: 1,
	nextAttemptAt: 0,
	observedAt: 1,
	updatedAt: 1,
	createdAt: 1,
};
function activity(
	items: DownloadActivity["items"],
	total = items.length,
): DownloadActivity {
	return {
		authorized: false,
		destination: null,
		items,
		total,
		active: 1,
		attention: 0,
		managedCandidateIds: [],
		page: 1,
	};
}

test("renders and submits a download over HTTP without crypto.randomUUID", async () => {
	vi.stubGlobal("crypto", {
		getRandomValues: crypto.getRandomValues.bind(crypto),
	});
	const request = vi
		.spyOn(api, "request")
		.mockImplementation(async (_path, method) =>
			method === "POST"
				? { intentId: "download", existing: false }
				: activity([]),
		);

	render(<EpisodeDownloadAction workKey={item.workKey} episode={3} />);
	const download = screen.getByRole("button", { name: "Download episode 3" });
	await waitFor(() => expect(download.hasAttribute("disabled")).toBe(false));
	fireEvent.click(download);

	await waitFor(() =>
		expect(request).toHaveBeenCalledWith(
			"/api/acquisition/downloads/episodes",
			"POST",
			{},
			{
				workKey: item.workKey,
				episode: 3,
				commandId: expect.stringMatching(
					/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
				),
			},
		),
	);
});

test.each([
	[{}, "↓ 42%"],
	[{ progress: null }, "Downloading"],
	[{ state: "discovering" }, "Searching"],
	[{ state: "pending" }, "Waiting"],
	[{ progress: 1 }, "Processing"],
	[{ ingestion: "validating" }, "Processing"],
	[{ transfer: "pausedDL" }, "Paused"],
	[{ error: "file_size_conflict" }, "Needs attention"],
] as const)("shows compact episode state %j", async (override, label) => {
	vi.spyOn(api, "request").mockResolvedValue(
		activity([{ ...item, ...override }]),
	);
	render(<EpisodeDownloadAction workKey={item.workKey} episode={3} />);
	expect(await screen.findByText(label)).toBeTruthy();
	expect(screen.queryByRole("progressbar")).toBeNull();
});

test("shares all activity pages across rows and opens only the selected episode", async () => {
	const request = vi.spyOn(api, "request").mockImplementation(async (path) => {
		if (path === "/api/settings") return {};
		return path.endsWith("page=2")
			? activity([{ ...item, id: "second", episode: 22 }], 21)
			: activity([item], 21);
	});
	render(
		<>
			<EpisodeDownloadAction workKey={item.workKey} episode={3} />
			<EpisodeDownloadAction workKey={item.workKey} episode={22} />
		</>,
	);
	await waitFor(() => expect(screen.getAllByText("↓ 42%")).toHaveLength(2));
	expect(
		request.mock.calls.filter(([path]) => path.includes("/downloads?")),
	).toHaveLength(2);
	fireEvent.click(screen.getByRole("button", { name: /episode 22:/ }));
	await screen.findByRole("dialog", { name: "Episode 22 task" });
	expect(await screen.findByText(/Episode 22 ·/)).toBeTruthy();
	expect(screen.queryByText(/Episode 3 ·/)).toBeNull();
	expect(screen.queryByText("Diagnostics")).toBeNull();
});

test("task recovery opens Download settings through the desktop hash router", async () => {
	vi.spyOn(api, "request").mockResolvedValue(
		activity([{ ...item, state: "blocked", error: "discovery_unavailable" }]),
	);
	const originalUrl = window.location.href;
	window.history.replaceState(null, "", "#/");
	const router = createHashRouter([
		{
			path: "/",
			element: <EpisodeDownloadAction workKey={item.workKey} episode={3} />,
		},
		{ path: "/settings", element: <h1>Settings page</h1> },
	]);
	try {
		render(<RouterProvider router={router} />);
		fireEvent.click(
			await screen.findByRole("button", { name: /Task for episode 3:/ }),
		);
		const dialog = await screen.findByRole("dialog", {
			name: "Episode 3 task",
		});
		fireEvent.click(
			await within(dialog).findByRole("link", { name: "Settings" }),
		);
		await screen.findByRole("heading", { name: "Settings page" });
		expect(window.location.hash).toBe("#/settings?section=downloads");
		expect(screen.queryByRole("dialog")).toBeNull();
	} finally {
		cleanup();
		router.dispose();
		window.history.replaceState(null, "", originalUrl);
	}
});

test("episode retry invalidates downloads for the selected work only", async () => {
	const otherKey = ["acquisition", "downloads", "anilist:anime:2", "episodes"];
	const cached = activity([]);
	queryClient.setQueryData(otherKey, cached);
	const request = vi
		.spyOn(api, "request")
		.mockImplementation(async (path) =>
			path.endsWith("/retry")
				? { accepted: true }
				: activity([
						{ ...item, state: "blocked", error: "discovery_unavailable" },
					]),
		);
	render(<EpisodeDownloadAction workKey={item.workKey} episode={3} />);
	fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
	await waitFor(() => {
		expect(request).toHaveBeenCalledWith(
			"/api/acquisition/downloads/task/retry",
			"POST",
			{},
			expect.objectContaining({ revision: "one", kind: "acquisition" }),
		);
		expect(
			request.mock.calls.filter(([path]) => path.includes("/downloads?")),
		).toHaveLength(2);
	});
	expect(queryClient.getQueryState(otherKey)?.isInvalidated).toBe(false);
	expect(queryClient.getQueryData(otherKey)).toEqual(cached);
});

test("retains reported progress and marks it stale when a background read fails", async () => {
	const key = ["acquisition", "downloads", item.workKey, "episodes"];
	queryClient.setQueryDefaults(key, { retry: false });
	const request = vi.spyOn(api, "request").mockResolvedValue(activity([item]));
	render(<EpisodeDownloadAction workKey={item.workKey} episode={3} />);
	await screen.findByText("↓ 42%");
	request.mockRejectedValue(new Error("Offline"));
	await queryClient.invalidateQueries({ queryKey: key });
	expect(await screen.findByText("↓ 42% · Stale")).toBeTruthy();
	expect(screen.queryByText("Needs attention")).toBeNull();
});

test("batch results show coverage, retry only the remaining episodes, and prefill the manual scope", async () => {
	const { WorkDownloadAction } = await import(
		"../../../src/features/acquisition/downloads/work-download-action.js"
	);
	const statuses = [
		{ ...item, id: "found", episode: 1 },
		{
			...item,
			id: "no-match",
			episode: 2,
			state: "blocked",
			error: "no_eligible_release",
			canSupplyManualSource: true,
		},
		{
			...item,
			id: "incomplete",
			episode: 3,
			state: "blocked",
			error: "discovery_unavailable",
			canSupplyManualSource: true,
		},
	] satisfies DownloadActivity["items"];
	const searches: number[][] = [];
	let preview: unknown;
	const request = vi
		.spyOn(api, "request")
		.mockImplementation(async (path, method, _options, body) => {
			if (method === "POST" && path.endsWith("/batch")) {
				const { episodes } = body as { episodes: number[] };
				searches.push(episodes);
				return {
					items: statuses
						.filter(({ episode }) => episodes.includes(episode))
						.map(({ episode, id }) => ({
							episode,
							intentId: id,
							existing: false,
						})),
				};
			}
			if (path.endsWith("/batch/manual/preview")) {
				preview = body;
				return {
					code: null,
					previewId: "preview",
					episodes: [2, 3],
					videos: [
						{
							index: 0,
							path: "Pack/E02.mkv",
							sizeBytes: 1,
							suggested: true,
							suggestedEpisode: 2,
							subtitles: [],
						},
					],
				};
			}
			return activity(searches.length ? statuses : []);
		});
	render(<WorkDownloadAction workKey={item.workKey} missing={[1, 2, 3]} />);
	fireEvent.click(screen.getByRole("button", { name: "Download…" }));
	fireEvent.click(
		await screen.findByRole("button", {
			name: "Select all aired missing episodes",
		}),
	);
	fireEvent.click(screen.getByRole("button", { name: "Find and download" }));
	await screen.findByText("Downloads started or queued for episodes 1.");
	await screen.findByText("No matching release for episodes 2.");
	await screen.findByText("Search incomplete for episodes 3.");
	fireEvent.click(
		screen.getByRole("button", { name: "Retry remaining episodes" }),
	);
	await waitFor(() =>
		expect(searches).toEqual([
			[1, 2, 3],
			[2, 3],
		]),
	);
	const [recovery] = screen.getAllByRole("button", {
		name: "Provide torrent…",
	});
	if (!recovery) throw new Error("Missing recovery action.");
	fireEvent.click(recovery);
	const uri = "magnet:?xt=urn:btih:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
	fireEvent.change(await screen.findByLabelText("Magnet link"), {
		target: { value: uri },
	});
	fireEvent.click(screen.getByRole("button", { name: "Read file list" }));
	await screen.findByRole("button", { name: "Download 1 episode" });
	expect(preview).toMatchObject({
		episodes: [2, 3],
		source: { kind: "magnet", uri },
	});
	expect(
		request.mock.calls.filter(([path]) => path.endsWith("/batch")),
	).toHaveLength(2);
});

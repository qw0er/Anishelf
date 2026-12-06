// @vitest-environment happy-dom
import { MemoryRouter } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import { DownloadDestinationSettings } from "../../../src/features/acquisition/downloads/destination-settings.js";
import { DownloadActivityPanel } from "../../../src/features/acquisition/downloads/download-activity.js";
import * as api from "../../../src/shared/api/client.js";
import type {
	DownloadActivity,
	SubscriptionView,
} from "../../../src/shared/api/contracts.js";
import { queryClient } from "../../setup.js";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "../../support/query-test-utils.js";

afterEach(() => {
	cleanup();
	queryClient.clear();
	vi.restoreAllMocks();
});
const view: SubscriptionView = {
	subscription: {
		workKey: "anilist:anime:1",
		feedId: "feed",
		startEpisode: 1,
		enabled: true,
		revision: "one",
		source: "https://example.org",
		sourceKind: "feed",
		checkedAt: 1,
		nextAttemptAt: 2,
		error: null,
	},
	candidates: [],
	total: 0,
	page: 1,
};
const item: DownloadActivity["items"][number] = {
	origin: "subscription",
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
	observedAt: Date.now(),
	updatedAt: Date.now(),
	createdAt: Date.now(),
};
function fixture(override: Partial<typeof item> = {}, hasSubscription = true) {
	const activity: DownloadActivity = {
		authorized: hasSubscription,
		destination: "/downloads/Anime",
		items: [{ ...item, ...override }],
		total: 1,
		active: 1,
		attention: override.error ? 1 : 0,
		managedCandidateIds: ["candidate"],
		page: 1,
	};
	const request = vi
		.spyOn(api, "request")
		.mockImplementation(async (path, method) => {
			if (path === "/api/settings")
				return { qbittorrentWebUiUrl: "https://downloads.example.org/" };
			if (path.includes("/retry")) return { accepted: true };
			if (method === "GET") return activity;
			throw new Error("Unexpected request");
		});
	render(
		<MemoryRouter>
			<DownloadActivityPanel
				workKey="anilist:anime:1"
				view={hasSubscription ? view : { subscription: null }}
				reason={(code) => code}
				onConfigure={() => {}}
			/>
		</MemoryRouter>,
	);
	return request;
}
test("compact activity is collapsed, reports real progress and delegates transfer controls to WebUI", async () => {
	const request = fixture();
	await screen.findByText("Downloading 42%");
	const progress = screen.getByRole("progressbar", {
		name: "Episode 3 download progress",
	});
	expect(progress.getAttribute("aria-valuenow")).toBe("0.42");
	expect(progress.getAttribute("aria-valuemax")).toBe("1");
	expect(
		document
			.querySelector("[data-slot=collapsible-trigger]")
			?.getAttribute("aria-expanded"),
	).toBe("false");
	expect(
		screen.getByRole("link", { name: "Open WebUI" }).getAttribute("href"),
	).toBe("https://downloads.example.org/");
	expect(
		screen.queryByRole("button", { name: /pause|resume|cancel|delete|retry/i }),
	).toBeNull();
	expect(request.mock.calls.every((call) => call[1] === "GET")).toBe(true);
});
test("import failure offers only import recovery and settings, without resubmitting a download", async () => {
	const request = fixture({ ingestion: "failed", error: "file_size_conflict" });
	await screen.findByText("Import failed");
	fireEvent.click(await screen.findByRole("button", { name: "Retry import" }));
	await waitFor(() =>
		expect(
			request.mock.calls.some((call) => call[0].endsWith("/task/retry")),
		).toBe(true),
	);
	expect(
		request.mock.calls.find((call) => call[0].endsWith("/task/retry"))?.[3],
	).toMatchObject({
		revision: "one",
		kind: "import",
		commandId: expect.any(String),
	});
	expect(
		screen.queryByRole("button", { name: "Retry acquisition" }),
	).toBeNull();
});
test("externally removed tasks require explicit acquisition retry", async () => {
	fixture({
		state: "missing",
		transfer: "missing",
		error: "externally_removed",
	});
	await screen.findByText("Removed in qBittorrent");
	expect(
		screen.getByRole("button", { name: "Retry acquisition" }),
	).toBeTruthy();
	expect(screen.queryByRole("button", { name: "Retry import" })).toBeNull();
});

test("manifest activity shows both selected files and opens the affected Review item", async () => {
	fixture({
		ingestion: "review",
		error: "association_requires_review",
		progress: 1,
		reviewId: "review-file",
		sharedTransfer: true,
		selectedFiles: [
			{ path: "Season 2/03.mkv", role: "video", progress: 1 },
			{ path: "Season 2/03.zh.ass", role: "subtitle", progress: 1 },
		],
	});
	await screen.findByText("Season 2/03.mkv");
	expect(screen.getByText("Season 2/03.zh.ass")).toBeTruthy();
	expect(screen.getByText("Shared torrent task")).toBeTruthy();
	expect(
		screen.getByRole("link", { name: /review/i }).getAttribute("href"),
	).toBe("/review?item=review-file");
});
test("destination settings separate saving from validation and do not start downloads", async () => {
	let destination: null | {
		revision: string;
		scopeId: string;
		path: string;
		validated: boolean;
		visibilityVerified: boolean;
		connectionGeneration: string;
	} = null;
	const request = vi
		.spyOn(api, "request")
		.mockImplementation(async (path, method, _options, payload) => {
			if (method === "GET")
				return { destination, roots: [{ scopeId: "root", name: "Anime" }] };
			if (method === "PUT") {
				destination = {
					...(payload as { scopeId: string; path: string }),
					revision: "saved",
					validated: false,
					visibilityVerified: false,
					connectionGeneration: "one",
				};
				return destination;
			}
			if (path.endsWith("/validate")) {
				if (!destination) throw new Error();
				destination = { ...destination, validated: true };
				return destination;
			}
			throw new Error();
		});
	render(<DownloadDestinationSettings />);
	await screen.findByLabelText("qBittorrent completed path");
	expect(
		(screen.getByLabelText("qBittorrent completed path") as HTMLInputElement)
			.value,
	).toBe("/data/media");
	fireEvent.click(screen.getByRole("button", { name: "Save destination" }));
	await screen.findByText("Validation required");
	expect(request.mock.calls.some((call) => call[0].endsWith("/validate"))).toBe(
		false,
	);
	// The destination editor stays open after saving instead of collapsing to a summary.
	expect(screen.getByLabelText("qBittorrent completed path")).toBeTruthy();
	expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Validate destination" }));
	await screen.findByText(
		"Mapping configured · File visibility not yet verified",
	);
	expect(
		request.mock.calls
			.filter((call) => call[1] !== "GET")
			.map((call) => call[0]),
	).toEqual([
		"/api/acquisition/downloads/settings",
		"/api/acquisition/downloads/validate",
	]);
});

test("one-off discovery errors expose recovery without subscription permission", async () => {
	const request = fixture(
		{
			origin: "one-off",
			state: "blocked",
			progress: null,
			error: "no_eligible_release",
			canRetryAcquisition: true,
		},
		false,
	);
	await screen.findByText(/No release matches/);
	const retry = screen.getByRole("button", { name: "Retry acquisition" });
	expect(retry.hasAttribute("disabled")).toBe(false);
	fireEvent.click(retry);
	await waitFor(() =>
		expect(request).toHaveBeenCalledWith(
			"/api/acquisition/downloads/task/retry",
			"POST",
			{},
			expect.objectContaining({ revision: "one", kind: "acquisition" }),
		),
	);
});

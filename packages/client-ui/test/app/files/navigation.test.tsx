// @vitest-environment happy-dom

import { createMemoryRouter } from "react-router";
import { expect, test, vi } from "vitest";
import { ClientApp, createClientRoutes } from "../../../src/app/client-app.js";
import { queryClient } from "../../setup.js";
import { mockPlayer } from "../../support/mock-libmedia.js";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "../../support/query-test-utils.js";
import { setupAppTest } from "../support/lifecycle.js";
import { openFile, renderApp } from "../support/render-app.js";
import { appFixture, fetcher, file, json } from "../support/state.js";

setupAppTest();

test("Files searches the current directory and sorts files while keeping directories first", async () => {
	const directory = appFixture.directories.get("season-1");
	if (!directory) throw new Error("Missing test directory");
	appFixture.directories.set("season-1", {
		...directory,
		children: [
			{ kind: "directory", id: "sub", parentId: "season-1", name: "Folder" },
			{
				...file.file,
				id: "a",
				name: "Episode 2.mp4",
				sizeBytes: 200,
				modifiedAt: Date.UTC(2026, 0, 2),
			},
			{
				...file.file,
				id: "b",
				name: "Episode 10.mp4",
				sizeBytes: 100,
				modifiedAt: Date.UTC(2026, 0, 1),
			},
		],
	});
	appFixture.directories.set("sub", {
		directory: {
			kind: "directory",
			id: "sub",
			parentId: "season-1",
			name: "Folder",
		},
		children: [
			{
				...file.file,
				id: "nested",
				parentId: "sub",
				name: "Nested episode.mp4",
			},
		],
	});
	renderApp("/directories/season-1");
	await screen.findByRole("link", { name: "Episode 2.mp4" });
	const names = () =>
		Array.from(
			document.querySelectorAll("li[id^='file-'] a[aria-label]"),
			(link) => link.getAttribute("aria-label"),
		);
	expect(names()).toEqual(["Folder", "Episode 2.mp4", "Episode 10.mp4"]);
	const sort = screen.getByLabelText("Sort files");
	fireEvent.change(sort, { target: { value: "size-asc" } });
	expect(names()).toEqual(["Folder", "Episode 10.mp4", "Episode 2.mp4"]);
	const search = screen.getByLabelText(
		"Search names in this directory and subfolders",
	);
	vi.useFakeTimers();
	const searchFor = async (value: string) => {
		fireEvent.change(search, { target: { value } });
		await act(async () => {
			await vi.advanceTimersByTimeAsync(250);
		});
	};
	await searchFor("EPISODE 10");
	expect(names()).toEqual(["Episode 10.mp4"]);
	await searchFor("nested");
	const nested = screen.getByRole("link", { name: "Nested episode.mp4" });
	expect(nested.getAttribute("href")).toContain("sub");
	expect(within(nested).getByText("Folder")).toBeTruthy();
	await searchFor("missing");
	expect(screen.getByText("No names match your search.")).toBeTruthy();
	fireEvent.change(search, { target: { value: "Episode" } });
	fireEvent.click(screen.getByRole("link", { name: "Parent directory" }));
	vi.useRealTimers();
	await screen.findByText("Directory: media");
	expect(
		(
			screen.getByLabelText(
				"Search names in this directory and subfolders",
			) as HTMLInputElement
		).value,
	).toBe("");
	expect((screen.getByLabelText("Sort files") as HTMLSelectElement).value).toBe(
		"default",
	);
});

test("navigates directories, opens media, and returns to the original directory with media unloaded", async () => {
	renderApp("/directories/root", true);
	await openFile();
	// Wait until the provider loads its source, including StrictMode effect replay.
	await waitFor(() =>
		expect(
			screen.getByLabelText("Video: Episode 01.mp4").getAttribute("src"),
		).toBe(file.originalMediaUrl),
	);
	const video = screen.getByLabelText("Video: Episode 01.mp4");
	expect(video.getAttribute("src")).toBe(file.originalMediaUrl);
	expect(
		fetcher.mock.calls.some(([path]) => String(path).startsWith("/api/media/")),
	).toBe(false);
	fireEvent.click(screen.getByRole("link", { name: "Back to files" }));
	await screen.findByRole("link", { name: "Episode 01.mp4" });
	expect(screen.getByText("Directory: Season 1")).toBeTruthy();
	expect(video.getAttribute("src")).toBeNull();
	expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
	expect(HTMLMediaElement.prototype.load).toHaveBeenCalled();
	fireEvent.click(screen.getByRole("link", { name: "Parent directory" }));
	await screen.findByRole("link", { name: "Season 1" });
	expect(
		fetcher.mock.calls.some(([path]) => path === "/api/library/scan"),
	).toBe(false);
});

test("URL navigation supports history back/forward and unloads media when leaving the player", async () => {
	renderApp();
	await openFile();
	const video = await screen.findByLabelText("Video: Episode 01.mp4");
	expect(screen.getByTestId("location").textContent).toBe(
		"/files/file-1?directory=season-1",
	);
	fireEvent.click(screen.getByRole("button", { name: "History back" }));
	await screen.findByRole("link", { name: "Episode 01.mp4" });
	expect(screen.getByTestId("location").textContent).toBe(
		"/directories/season-1",
	);
	expect(video.getAttribute("src")).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "History forward" }));
	await screen.findByLabelText("Video: Episode 01.mp4");
	expect(screen.getByTestId("location").textContent).toBe(
		"/files/file-1?directory=season-1",
	);
});

test("direct directory links restore the view after remounting", async () => {
	const view = renderApp("/directories/season-1");
	await screen.findByRole("link", { name: "Episode 01.mp4" });
	const path = screen.getByTestId("location").textContent;
	view.unmount();
	view.router.dispose();
	renderApp(path ?? "/directories/root");
	await screen.findByRole("link", { name: "Episode 01.mp4" });
	expect(
		screen.getByRole("link", { name: "Parent directory" }).getAttribute("href"),
	).toBe("/directories/root");
});

test.each(["/files/file-1", "/files/file-1?directory=season-1"])(
	"direct file URL %s restores the player and its parent-directory return link",
	async (path) => {
		renderApp(path);
		await screen.findByLabelText("Video: Episode 01.mp4");
		const back = screen.getByRole("link", { name: "Back to files" });
		expect(back.getAttribute("href")).toBe("/directories/season-1");
		fireEvent.click(back);
		await screen.findByRole("link", { name: "Episode 01.mp4" });
	},
);

test("unknown URLs provide a root link", async () => {
	renderApp("/unknown/page");
	await screen.findByText("Page not found.");
	fireEvent.click(screen.getByRole("link", { name: "Go to root" }));
	await screen.findByRole("heading", { name: "Anime library" });
	expect(screen.getByTestId("location").textContent).toBe("/");
});

test("opening a file recovers automatically from a temporary server failure", async () => {
	const fallback = fetcher.getMockImplementation();
	let fileReads = 0;
	fetcher.mockImplementation(async (input, init) => {
		if (String(input) === "/api/files/file-1" && ++fileReads === 1)
			return json({}, 503);
		if (!fallback) throw new Error("Missing mock");
		return fallback(input, init);
	});
	renderApp();
	await openFile();
	await screen.findByLabelText("Video: Episode 01.mp4", {}, { timeout: 4000 });
	expect(fileReads).toBe(2);
	expect(screen.queryByText("Could not open this file.")).toBeNull();
});

test("a missing file shows safe feedback and can be retried", async () => {
	appFixture.fileError = true;
	renderApp();
	await openFile();
	await screen.findByText(
		"This file is no longer available. Scan the library again.",
	);
	expect(screen.queryByLabelText("Video: Episode 01.mp4")).toBeNull();
	expect(screen.getByText("Could not open this file.")).toBeTruthy();
	expect(
		fetcher.mock.calls.filter(([path]) => path === "/api/files/file-1"),
	).toHaveLength(1);
	appFixture.fileError = false;
	fireEvent.click(screen.getByRole("button", { name: "Retry file" }));
	await screen.findByLabelText("Video: Episode 01.mp4");
});

test.each([false, true])(
	"media errors remain scoped to the selected asset with missing=%s",
	async (missing) => {
		renderApp();
		await openFile();
		const video = await screen.findByLabelText("Video: Episode 01.mp4");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		appFixture.fileError = missing;
		const player = mockPlayer.instances.find(
			(instance) => instance.video === video,
		);
		if (!player) throw new Error("Missing player fixture.");
		await act(() =>
			player.error({
				operation: "playback",
				reason: "engine",
				message: "Decode failed.",
				fatal: true,
			}),
		);
		await screen.findByText(
			"This media version could not be decoded. Try another version or prepare a new copy.",
			{ selector: "[role=alert]" },
		);
		await waitFor(() =>
			expect(
				fetcher.mock.calls.filter(([path]) => path === "/api/files/file-1"),
			).toHaveLength(1),
		);
	},
);

test("a directory opens before its listing arrives and remains navigable", async () => {
	const implementation = fetcher.getMockImplementation();
	let signal: AbortSignal | null | undefined;
	fetcher.mockImplementation((input, init) => {
		if (String(input) === "/api/directories/season-1") {
			signal = init?.signal;
			return new Promise(() => {});
		}
		if (!implementation) throw new Error("Missing mock");
		return implementation(input, init);
	});
	renderApp();
	fireEvent.click(await screen.findByRole("link", { name: "Season 1" }));
	await screen.findByRole("status", { name: "Loading files…" });
	expect(screen.getByTestId("location").textContent).toBe(
		"/directories/season-1",
	);
	expect(signal?.aborted).toBe(false);
	fireEvent.click(screen.getByRole("button", { name: "History back" }));
	await screen.findByRole("link", { name: "Season 1" });
	expect(signal?.aborted).toBe(true);
});

test("an authenticated navigation shows history while its data is still pending", async () => {
	const implementation = fetcher.getMockImplementation();
	let historySignal: AbortSignal | null | undefined;
	fetcher.mockImplementation((input, init) => {
		if (input === "/api/history?limit=20&cursor=") {
			historySignal = init?.signal;
			return new Promise(() => {});
		}
		if (!implementation) throw new Error("Missing mock");
		return implementation(input, init);
	});
	const router = createMemoryRouter(
		createClientRoutes({ loginElement: <h1>Sign in</h1> }),
		{
			initialEntries: ["/directories/root"],
		},
	);
	try {
		render(<ClientApp router={router} />);
		await screen.findByRole("link", { name: "Season 1" });
		fireEvent.click(screen.getByRole("link", { name: "History" }));
		await screen.findByRole("heading", { name: "Playback history" });
		expect(router.state.location.pathname).toBe("/history");
		expect(historySignal?.aborted).toBe(false);
		expect(
			fetcher.mock.calls.filter(([path]) => path === "/api/auth/session"),
		).toHaveLength(1);
		fireEvent.click(screen.getByRole("link", { name: "Files" }));
		await screen.findByRole("link", { name: "Season 1" });
		expect(historySignal?.aborted).toBe(true);
	} finally {
		router.dispose();
	}
});

test("returning from the visible player shell aborts and discards pending file metadata", async () => {
	const implementation = fetcher.getMockImplementation();
	let signal: AbortSignal | null | undefined;
	let resolve: ((response: Response) => void) | undefined;
	fetcher.mockImplementation((input, init) => {
		if (String(input) === "/api/files/file-1") {
			signal = init?.signal;
			return new Promise<Response>((complete) => {
				resolve = complete;
			});
		}
		if (!implementation) throw new Error("Missing mock");
		return implementation(input, init);
	});
	renderApp();
	await openFile();
	await screen.findByRole("status", { name: "Loading file…" });
	expect(screen.getByTestId("location").textContent).toBe(
		"/files/file-1?directory=season-1",
	);
	fireEvent.click(screen.getByRole("link", { name: "Back to files" }));
	await screen.findByRole("link", { name: "Episode 01.mp4" });
	expect(signal?.aborted).toBe(true);
	await act(async () => {
		resolve?.(json(file));
	});
	expect(screen.queryByLabelText("Video: Episode 01.mp4")).toBeNull();
	expect(screen.queryByRole("alert")).toBeNull();
});

test("a removed directory after scanning allows returning to root", async () => {
	renderApp();
	fireEvent.click(await screen.findByRole("link", { name: "Season 1" }));
	await screen.findByRole("link", { name: "Episode 01.mp4" });
	appFixture.directories.delete("season-1");
	fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
	await screen.findByText("The resource was not found.");
	fireEvent.click(screen.getByRole("link", { name: "Go to root" }));
	await screen.findByRole("link", { name: "Season 1" });
});

test("Files shows root entries and an offline warning while healthy roots remain browsable", async () => {
	appFixture.settings = { resourceRoots: ["/disk-a/media", "/disk-b/media"] };
	appFixture.library = {
		...appFixture.library,
		roots: [
			{
				id: "scope-a",
				name: "Disk A",
				available: false,
				error: { code: "RESOURCE_ROOT_UNAVAILABLE", message: "Unavailable" },
			},
			{ id: "scope-b", name: "Disk B", available: true, error: null },
		],
	};
	appFixture.directories.set("root", {
		directory: {
			kind: "directory",
			id: "root",
			parentId: null,
			name: "Resources",
		},
		children: [
			{ kind: "directory", id: "disk-a", parentId: "root", name: "Disk A" },
			{ kind: "directory", id: "disk-b", parentId: "root", name: "Disk B" },
		],
	});
	appFixture.directories.set("disk-b", {
		directory: {
			kind: "directory",
			id: "disk-b",
			parentId: "root",
			name: "Disk B",
		},
		children: [{ ...file.file, parentId: "disk-b" }],
	});
	renderApp();
	await screen.findByText(
		"Disk A is unavailable. Its previous index is retained; other directories can still be used.",
	);
	fireEvent.click(await screen.findByRole("link", { name: "Disk B" }));
	await screen.findByRole("link", { name: "Episode 01.mp4" });
	expect(screen.getByTestId("location").textContent).toBe(
		"/directories/disk-b",
	);
});

test("a failed background file search preserves cached results and offers retry", async () => {
	const fallback = fetcher.getMockImplementation();
	if (!fallback) throw Error("Missing mock");
	let fail = false;
	fetcher.mockImplementation(async (input, init) => {
		if (fail && String(input).includes("/search?"))
			return json(
				{
					error: {
						code: "INTERNAL_ERROR",
						message: "Unavailable",
						requestId: "search-refresh",
					},
				},
				503,
			);
		return fallback(input, init);
	});
	renderApp("/directories/season-1");
	const search = await screen.findByRole("searchbox", {
		name: "Search names in this directory and subfolders",
	});
	fireEvent.change(search, { target: { value: "Episode" } });
	await waitFor(() =>
		expect(
			fetcher.mock.calls.some(([path]) => String(path).includes("/search?")),
		).toBe(true),
	);
	await screen.findByRole("link", { name: "Episode 01.mp4" });
	fail = true;
	await act(async () => {
		await queryClient.invalidateQueries({ queryKey: ["directory-search"] });
	});
	await screen.findByRole("alert");
	expect(screen.getByRole("link", { name: "Episode 01.mp4" })).toBeTruthy();
	expect(screen.queryByText("No names match your search.")).toBeNull();
	fail = false;
	fireEvent.click(screen.getByRole("button", { name: "Retry" }));
	await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
});

test("compact navigation groups file and review destinations under Manage", async () => {
	const match = window.matchMedia.bind(window);
	const spy = vi
		.spyOn(window, "matchMedia")
		.mockImplementation((query) =>
			match(query === "(width < 768px)" ? "all" : query),
		);
	try {
		renderApp("/manage");
		const main = await screen.findByRole("heading", { name: "Manage" });
		const page = within(main.closest("main") as HTMLElement);
		const nav = within(
			screen.getByRole("navigation", { name: "Primary navigation" }),
		);
		const manage = nav.getByRole("link", { name: "Manage" });
		expect(manage.getAttribute("aria-current")).toBe("page");
		expect(nav.queryByRole("link", { name: "Files" })).toBeNull();
		expect(main.parentElement?.querySelector('a[href="/review"]')).toBeTruthy();
		expect(
			nav.getByRole("link", { name: "Schedule" }).getAttribute("href"),
		).toBe("/schedule");
		expect(nav.queryByRole("link", { name: "Subscriptions" })).toBeNull();
		expect(
			main.parentElement?.querySelector('a[href="/subscriptions"]'),
		).toBeTruthy();
		expect(main.parentElement?.querySelectorAll("a")).toHaveLength(4);
		fireEvent.click(page.getByRole("link", { name: "Files" }));
		await waitFor(() =>
			expect(
				screen.getByRole("main").querySelector("h1")?.textContent,
			).not.toBe("Manage"),
		);
		expect(manage.getAttribute("aria-current")).toBe("page");
	} finally {
		spy.mockRestore();
	}
});

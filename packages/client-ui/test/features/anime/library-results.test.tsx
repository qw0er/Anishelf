// @vitest-environment happy-dom
import { MemoryRouter } from "react-router";
import { afterEach, expect, test } from "vitest";
import { LibraryResults } from "../../../src/features/anime/library/components/library-results.js";
import type { AnimeLibraryResponse } from "../../../src/shared/api/contracts.js";
import "../../../src/shared/i18n.js";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "../../support/query-test-utils.js";

afterEach(cleanup);
type Card = AnimeLibraryResponse["items"][number];
const work: Card = {
	id: "work",
	localWorkId: "work",
	reference: { provider: "anilist", mediaType: "anime", id: "9" },
	displayTitle: "Example",
	format: "TV",
	year: 2026,
	episodeCount: 12,
	airedEpisodeCount: 8,
	updatedAt: 1,
	availableEpisodes: 0,
	availableRegularEpisodes: 0,
	availableUnwatchedEpisodes: 0,
	nextPlayback: null,
	metadataStale: false,
	coverUrl: null,
	viewingAvailability: "tracked",
	viewing: { status: "watching", progress: 1, updatedAt: 1 },
};
function show(items: Card[]) {
	return render(
		<MemoryRouter>
			<LibraryResults items={items} librarySearch="?scope=all" viewingKnown />
		</MemoryRouter>,
	);
}
test("cards retain compact counts and accessible meaning without zero-count boilerplate or nested controls", () => {
	show([work]);
	const card = screen.getByRole("link", { name: "Example" });
	const item = card.closest("li") as HTMLElement;
	expect(within(item).getByTitle("Watching")).toBeTruthy();
	expect(within(card).getByText("1/12")).toBeTruthy();
	expect(within(item).getByText("TV · 2026 · 0/12")).toBeTruthy();
	expect(within(item).queryByText(/Aired/)).toBeNull();
	expect(within(item).queryByText(/unwatched available/)).toBeNull();
	expect(within(card).queryByRole("button")).toBeNull();
	expect(screen.queryByRole("link", { name: /Play episode/ })).toBeNull();
	expect(card.getAttribute("href")).toContain("library=");
	expect(card.getAttribute("aria-describedby")).toBeTruthy();
	const description = document.getElementById(
		card.getAttribute("aria-describedby") ?? "",
	);
	expect(description?.textContent).toContain("Watching");
	expect(description?.textContent).toContain(
		"0 / 8 (12) regular episodes available",
	);
	expect(description?.textContent).toContain("1 / 8 (12) episodes");
});
test("unknown totals and movies show compact local availability without invented totals", () => {
	show([
		{
			...work,
			id: "unknown",
			displayTitle: "Unknown",
			episodeCount: null,
			availableEpisodes: 2,
			availableUnwatchedEpisodes: 2,
		},
		{
			...work,
			id: "movie",
			displayTitle: "Movie",
			format: "MOVIE",
			episodeCount: 1,
			availableEpisodes: 1,
		},
	]);
	const unknown = screen.getByRole("link", { name: "Unknown" });
	const unknownItem = unknown.closest("li") as HTMLElement;
	const unknownDesc = document.getElementById(
		unknown.getAttribute("aria-describedby") ?? "",
	);
	expect(unknownDesc?.textContent).toContain("1 / 8 episodes");
	expect(within(unknownItem).getByText("TV · 2026 · 2")).toBeTruthy();
	expect(within(unknownItem).getByText("+2")).toBeTruthy();
	const movie = screen.getByRole("link", { name: "Movie" });
	const movieItem = movie.closest("li") as HTMLElement;
	expect(within(movieItem).getByText("MOVIE · 2026 · 1/1")).toBeTruthy();
	expect(within(movieItem).queryByText(/Aired/)).toBeNull();
});
test("remote-only cards keep their remote route and show local availability once", () => {
	show([
		{
			...work,
			localWorkId: null,
			viewing: null,
			viewingAvailability: "untracked",
		},
	]);
	const card = screen.getByRole("link", { name: "Example" });
	const item = card.closest("li") as HTMLElement;
	expect(card.getAttribute("href")).toContain(
		"/anime/tracked/anilist%3Aanime%3A9?",
	);
	const description = document.getElementById(
		card.getAttribute("aria-describedby") ?? "",
	);
	expect(description?.textContent).toContain("Not on the tracking service");
	expect(within(item).queryByText("No local resources")).toBeNull();
});

test("a missing cross-provider mapping is visible and is never presented as untracked", () => {
	show([{ ...work, viewing: null, viewingAvailability: "unsupported" }]);
	const card = screen.getByRole("link", { name: "Example" });
	const description = document.getElementById(
		card.getAttribute("aria-describedby") ?? "",
	);
	expect(description?.textContent).toContain(
		"This source does not support Tracking yet.",
	);
	expect(description?.textContent).not.toContain("Not on the tracking service");
});

test("a unique next playback links from the card directly to the player and remains outside the card link", () => {
	show([
		{
			...work,
			availableUnwatchedEpisodes: 2,
			nextPlayback: {
				episodeId: "episode-4",
				episodeNumber: "4",
				versionCount: 1,
				fileId: "file-4",
				sourceVersion: "source-v4",
			},
		},
	]);
	const card = screen.getByRole("link", { name: "Example" });
	const play = screen.getByRole("link", { name: "Play episode 4: Example" });
	const href = play.getAttribute("href") ?? "";
	expect(href).toContain("/files/file-4");
	expect(href).toContain("anime=work");
	expect(href).toContain("episode=episode-4");
	expect(href).toContain("version=source-v4");
	expect(href).toContain("library=%2F%3Fscope%3Dall");
	expect(card.contains(play)).toBe(false);
});

test("right-click actions preserve the work link and keep playback scoped to the poster", async () => {
	show([
		{
			...work,
			nextPlayback: {
				episodeId: "episode-4",
				episodeNumber: "4",
				versionCount: 2,
				fileId: null,
				sourceVersion: null,
			},
		},
	]);
	const card = screen.getByRole("link", { name: "Example" });
	expect(
		screen.queryByRole("button", { name: "Actions for Example" }),
	).toBeNull();
	fireEvent.keyDown(card, { key: "F10", shiftKey: true });
	fireEvent.contextMenu(card, { button: 0 });
	expect(screen.queryByRole("menu")).toBeNull();
	fireEvent.contextMenu(card, { button: 2, clientX: 100, clientY: 150 });
	const menu = await screen.findByRole("menu");
	const newTab = within(menu).getByRole("menuitem", {
		name: "Open in new tab",
	});
	expect(newTab.getAttribute("target")).toBe("_blank");
	expect(newTab.getAttribute("href")).toBe(card.getAttribute("href"));
	expect(
		within(menu)
			.getByRole("menuitem", { name: "Play episode 4" })
			.getAttribute("href"),
	).toContain("play=next");
});

test("a multi-version next playback sends the card to the detail version chooser", () => {
	show([
		{
			...work,
			availableUnwatchedEpisodes: 2,
			nextPlayback: {
				episodeId: "episode-4",
				episodeNumber: "4",
				versionCount: 2,
				fileId: null,
				sourceVersion: null,
			},
		},
	]);
	const play = screen.getByRole("link", { name: "Play episode 4: Example" });
	const href = play.getAttribute("href") ?? "";
	expect(href).toContain("/anime/work?");
	expect(href).toContain("play=next");
	expect(href).toContain("library=%2F%3Fscope%3Dall");
	expect(
		screen.getByRole("link", { name: "Example" }).getAttribute("href"),
	).not.toContain("play=");
});

test.each([false, true])(
	"poster resume pins the saved version as the single direct-play action (%s)",
	(differentEpisode) => {
		show([
			{
				...work,
				resumePlayback: {
					episodeId: "episode-3",
					episodeNumber: "3",
					episodeLabel: "Episode 3",
					fileId: "saved-file",
					sourceVersion: "saved-version",
					positionMs: 754000,
				},
				nextPlayback: {
					episodeId: differentEpisode ? "episode-9" : "episode-3",
					episodeNumber: differentEpisode ? "9" : "3",
					versionCount: 2,
					fileId: null,
					sourceVersion: null,
				},
			},
		]);
		const resume = screen.getByRole("link", {
			name: "Resume Ep. 3 at 12:34: Example",
		});
		const href = new URL(resume.getAttribute("href") ?? "", "http://localhost");
		expect(href.pathname).toBe("/files/saved-file");
		expect(href.searchParams.get("version")).toBe("saved-version");
		expect(href.searchParams.get("episode")).toBe("episode-3");
		expect(screen.getByRole("link", { name: "Example" }).contains(resume)).toBe(
			false,
		);
		expect(screen.queryByRole("link", { name: /Play episode/ })).toBeNull();
	},
);

test("card updates retain the image element and update its versioned URL", () => {
	const card = { ...work, coverUrl: "/cover?v=1" };
	const { rerender } = show([card]);
	const image = screen.getByRole("img", { name: "Example" });
	const update = (coverUrl: string) =>
		rerender(
			<MemoryRouter>
				<LibraryResults
					items={[{ ...card, updatedAt: 2, coverUrl }]}
					librarySearch="?scope=all"
					viewingKnown
				/>
			</MemoryRouter>,
		);
	update("/cover?v=1");
	expect(screen.getByRole("img", { name: "Example" })).toBe(image);
	update("/cover?v=2");
	expect(screen.getByRole("img", { name: "Example" })).toBe(image);
	expect(image.getAttribute("src")).toBe("/cover?v=2");
});

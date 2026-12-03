// @vitest-environment happy-dom
import { MemoryRouter } from "react-router";
import { afterEach, expect, test } from "vitest";
import { LibraryResults } from "../../../src/features/anime/library/components/library-results.js";
import type { AnimeLibraryResponse } from "../../../src/shared/api/contracts.js";
import "../../../src/shared/i18n.js";
import {
	cleanup,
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
	expect(within(card).getByText("Watching")).toBeTruthy();
	expect(within(card).getByText("1 / 8 (12)")).toBeTruthy();
	expect(within(card).queryByText(/Aired/)).toBeNull();
	expect(within(card).queryByText(/unwatched available/)).toBeNull();
	expect(within(card).queryByRole("button")).toBeNull();
	expect(screen.queryByRole("link", { name: /Play episode/ })).toBeNull();
	expect(card.getAttribute("href")).toContain("library=");
	expect(card.getAttribute("aria-describedby")).toBeTruthy();
	const description = document.getElementById(
		card.getAttribute("aria-describedby") ?? "",
	);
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
	expect(within(unknown).getByText("1 / 8")).toBeTruthy();
	expect(within(unknown).getByText("Local 2")).toBeTruthy();
	expect(
		within(screen.getByRole("link", { name: "Movie" })).getByText(
			"Local 1 / 1",
		),
	).toBeTruthy();
	expect(
		within(screen.getByRole("link", { name: "Movie" })).queryByText(/Aired/),
	).toBeNull();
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
	expect(card.getAttribute("href")).toContain(
		"/anime/tracked/anilist%3Aanime%3A9?",
	);
	expect(within(card).getByText("Not on the tracking service")).toBeTruthy();
	expect(within(card).queryByText("No local resources")).toBeNull();
});

test("a missing cross-provider mapping is visible and is never presented as untracked", () => {
	show([{ ...work, viewing: null, viewingAvailability: "unsupported" }]);
	const card = screen.getByRole("link", { name: "Example" });
	expect(
		within(card).getByText("This source does not support Tracking yet."),
	).toBeTruthy();
	expect(within(card).queryByText("Not on the tracking service")).toBeNull();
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

test("cards expose positive unwatched local availability", () => {
	show([{ ...work, availableUnwatchedEpisodes: 2 }]);
	expect(screen.getByText("2 unwatched available")).toBeTruthy();
});

test.each([false, true])(
	"poster resume pins the saved version with a distinct play action only for another episode (%s)",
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
		expect(
			screen.queryByRole("link", { name: "Play episode 3: Example" }),
		).toBeNull();
		if (differentEpisode)
			expect(
				screen.getByRole("link", { name: "Play episode 9: Example" })
					.textContent,
			).toBe("Ep. 9");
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

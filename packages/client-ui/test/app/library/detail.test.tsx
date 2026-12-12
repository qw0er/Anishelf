// @vitest-environment happy-dom

import { expect, test } from "vitest";
import {
	animeDetailFixture,
	animeFixture,
	reviewFixture,
} from "../../fixtures/anime.js";
import { queryClient } from "../../setup.js";
import {
	act,
	fireEvent,
	screen,
	waitFor,
	within,
} from "../../support/query-test-utils.js";
import { mockAnime } from "../support/anime.js";
import { setupAppTest } from "../support/lifecycle.js";
import { renderApp } from "../support/render-app.js";
import { appFixture, fetcher, json, requiredFetch } from "../support/state.js";
import { connectAnimeViewing } from "./support/app-catalog-fixture.js";

setupAppTest();

test.each([false, true])(
	"related works load on expansion and open the linked detail with local availability %s",
	async (hasLocal) => {
		const origin = animeFixture();
		const related = animeFixture();
		related.work.id = "work-2";
		related.work.displayTitle = "Frieren Season 2";
		related.work.reference.id = "metadata-work-2";
		related.metadata.data.reference.id = related.work.reference.id;
		related.metadata.data.titles[0] = {
			value: related.work.displayTitle,
			language: "en",
			kind: "english",
		};
		const detail = animeDetailFixture(related);
		detail.reference.id = "182255";
		mockAnime(origin);
		const fallback = requiredFetch(fetcher.getMockImplementation());
		const relationsPath = "/api/metadata/metadata-work-1/relations";
		fetcher.mockImplementation(async (input, init) => {
			const path = String(input);
			if (path === `${relationsPath}?perPage=25&page=1`)
				return json({
					snapshotId: "relations",
					fetchedAt: 1,
					stale: false,
					refreshing: false,
					refreshError: null,
					data: {
						items: [
							{ type: "SEQUEL", work: related.metadata.data },
							{
								type: "SOURCE",
								external: {
									url: "https://anilist.co/manga/118586",
									titles: [],
									displayTitle: "Frieren",
									format: "MANGA",
									year: 2020,
								},
							},
						],
						page: 1,
						perPage: 25,
						hasNextPage: false,
					},
				});
			if (path === "/api/anime/details/metadata/metadata-work-2")
				return json({ ...detail, local: hasLocal ? related : null });
			if (path === "/api/anime/details/local/work-2") return json(detail);
			return fallback(input, init);
		});
		const library = new URLSearchParams({ library: "/?query=Frieren" });
		renderApp(`/anime/work-1?${library}`);
		const section = await screen.findByRole("button", {
			name: "Related works",
		});
		expect(
			fetcher.mock.calls.some(([input]) =>
				String(input).startsWith(relationsPath),
			),
		).toBe(false);
		fireEvent.click(section);
		const link = await screen.findByRole("link", {
			name: "Sequel · Frieren Season 2",
		});
		const manga = screen.getByRole("link", {
			name: "Source material · Frieren · Manga · 2020",
		});
		expect(manga.getAttribute("href")).toBe("https://anilist.co/manga/118586");
		expect(manga.getAttribute("target")).toBe("_blank");
		expect(link.getAttribute("href")).toBe(
			`/anime/works/metadata-work-2?${library}`,
		);
		fireEvent.click(link);
		await screen.findByRole("heading", {
			name: related.work.displayTitle,
			level: 1,
		});
		const target = hasLocal ? "/anime/work-2" : "/anime/works/metadata-work-2";
		await waitFor(() =>
			expect(screen.getByTestId("location").textContent).toContain(
				`${target}?${library}`,
			),
		);
		expect(screen.getByRole("button", { name: "Related works" })).toBeTruthy();
	},
);

test("detail removes redundant episode labels and sanitizes provider descriptions", async () => {
	const detail = animeFixture();
	detail.metadata.data.titles.push({
		value: "An alternative title long enough to wrap on narrow screens",
		language: "en",
		kind: "alias",
	});
	mockAnime(detail);
	renderApp("/anime/work-1");
	await screen.findByRole("heading", { name: "Frieren", level: 1 });

	expect(screen.getByText("Safe synopsis").tagName).toBe("B");
	expect(document.querySelector("main script")).toBeNull();
	expect(
		document.querySelector('main img[src*="tracking.invalid"]'),
	).toBeNull();
	expect(document.querySelector('a[href^="javascript:"]')).toBeNull();
	expect(screen.getByText("Unknown")).toBeTruthy();
	expect(screen.getByText(/2 versions/)).toBeTruthy();
	expect(screen.queryByText("Hidden spoiler")).toBeNull();
	fireEvent.click(screen.getByText("More metadata"));
	fireEvent.click(screen.getByRole("button", { name: "Show spoiler tags" }));
	expect(screen.getByText("Hidden spoiler")).toBeTruthy();
});

test("a single usable version links directly to playback and provider refresh failure keeps it usable", async () => {
	const detail = animeFixture();
	const episode = detail.episodes[0];
	if (!episode) throw new Error("Missing fixture episode");
	episode.versions = episode.versions.slice(0, 1);
	mockAnime(detail);
	const fallback = fetcher.getMockImplementation();
	fetcher.mockImplementation(async (input, init) => {
		if (String(input) === "/api/catalog/works/work-1/refresh") {
			detail.metadata.refreshError = {
				code: "unavailable",
				message: "Unavailable",
				retryAt: null,
			};
			return json(detail);
		}
		return requiredFetch(fallback)(input, init);
	});
	renderApp("/anime/work-1?library=https%3A%2F%2Fevil.invalid");
	const play = await screen.findByRole("link", { name: "Play: Episode 1" });
	fireEvent.click(
		within(play.closest("li") as HTMLElement).getByRole("button", {
			name: "File actions",
		}),
	);
	expect(
		(
			await screen.findByRole("menuitem", { name: "Correct associations" })
		).getAttribute("href"),
	).toBe(`/review?item=${episode.versions[0]?.reviewId}&decision=confirmed`);
	fireEvent.keyDown(
		screen.getByRole("menuitem", { name: "Correct associations" }),
		{ key: "Escape" },
	);

	expect(play.getAttribute("href")).toContain("library=%2F");
	expect(
		screen.getByRole("link", { name: "Back to library" }).getAttribute("href"),
	).toBe("/");
	fireEvent.click(screen.getByRole("button", { name: "Refresh metadata" }));
	await screen.findByText(/Metadata could not be refreshed/, {
		selector: "[data-slot=toast-title]",
	});
	expect(within(screen.getByRole("main")).queryByRole("alert")).toBeNull();
	expect(screen.getByRole("link", { name: "Play: Episode 1" })).toBeTruthy();
});

test("unavailable anime playback retains its detail return link for choosing another version", async () => {
	mockAnime(animeFixture());
	appFixture.fileError = true;
	renderApp(
		"/files/file-1?anime=work-1&episode=ep-1&library=%2F%3Fquery%3DFrieren&version=source-v1",
	);
	await screen.findByRole("alert");
	const back = screen.getByRole("link", { name: "Back to anime" });
	expect(back.getAttribute("href")).toBe(
		"/anime/work-1?library=%2F%3Fquery%3DFrieren#episode-ep-1",
	);
	fireEvent.click(back);
	await screen.findByRole("heading", { name: "Frieren", level: 1 });
});

test("anime version links pin the selected source version and refuse a replaced source", async () => {
	const fallback = fetcher.getMockImplementation();
	fetcher.mockImplementation(async (input, init) => {
		if (String(input) === "/api/playback/selection") {
			const intent = JSON.parse(String(init?.body));
			expect(intent.sourceVersion).toBe("replaced-version");
			return json(
				{
					error: {
						code: "PLAYBACK_CONFLICT",
						message: "Source changed",
						requestId: "version-conflict",
					},
				},
				409,
			);
		}
		if (!fallback) throw new Error("Missing fixture");
		return fallback(input, init);
	});
	renderApp("/files/file-1?anime=work-1&episode=ep-1&version=replaced-version");
	await screen.findByRole("heading", { name: "Unable to play this video" });
	expect(screen.queryByLabelText("Video: Episode 01.mp4")).toBeNull();
	expect(screen.getByRole("link", { name: "Back to anime" })).toBeTruthy();
});

test("details hide upcoming empty episodes while retaining playable files and unresolved candidates", async () => {
	const detail = animeFixture();
	const item = reviewFixture();
	mockAnime(detail);
	const fallback = fetcher.getMockImplementation();
	fetcher.mockImplementation(async (input, init) => {
		const path = String(input);
		if (path.includes("/airing?"))
			return json({
				snapshotId: "airing",
				fetchedAt: Date.now(),
				stale: false,
				refreshing: false,
				refreshError: null,
				data: {
					items: [2, 3].map((episode) => ({
						id: String(episode),
						episode,
						airingAt: Date.now() + 86_400_000,
					})),
					page: 1,
					perPage: 25,
					hasNextPage: false,
				},
			});
		if (path.startsWith("/api/catalog/reviews?")) {
			expect(new URL(path, "http://localhost").searchParams.get("workId")).toBe(
				detail.work.id,
			);
			return json({ items: [item], page: 1, perPage: 20, hasNextPage: false });
		}
		if (!fallback) throw new Error("Missing fixture");
		return fallback(input, init);
	});
	renderApp("/anime/work-1");
	fireEvent.click(
		await screen.findByRole("button", { name: "Files to review" }),
	);
	await screen.findByRole("link", { name: item.relativePath });
	await waitFor(() =>
		expect(document.getElementById("episode-ep-3")).toBeNull(),
	);
	expect(document.getElementById("episode-ep-2")).toBeNull();
	expect(
		screen.getByRole("link", { name: item.relativePath }).getAttribute("href"),
	).toBe(`/review?item=${item.id}`);
	expect(screen.queryByRole("button", { name: "Play: Episode 3" })).toBeNull();
});

test("airing pagination shows future plans while omitting future download rows", async () => {
	mockAnime(animeFixture());
	const fallback = fetcher.getMockImplementation();
	fetcher.mockImplementation(async (input, init) => {
		const path = String(input);
		if (path.includes("/airing?")) {
			const page = Number(
				new URL(path, "http://localhost").searchParams.get("page"),
			);
			return json({
				snapshotId: "airing",
				fetchedAt: Date.now(),
				stale: false,
				refreshing: false,
				refreshError: null,
				data: {
					items:
						page === 1
							? []
							: [
									{
										id: "ep2",
										episode: 2,
										airingAt: Date.now() - 86_400_000,
									},
									{
										id: "ep3",
										episode: 3,
										airingAt: Date.now() + 86_400_000,
									},
								],
					page,
					perPage: 25,
					hasNextPage: page === 1,
				},
			});
		}
		if (!fallback) throw new Error("Missing fixture");
		return fallback(input, init);
	});
	renderApp("/anime/work-1");
	await screen.findByRole("heading", { name: "Frieren", level: 1 });
	expect(screen.getByRole("heading", { name: "Broadcast plans" })).toBeTruthy();
	expect(document.getElementById("episode-ep-3")).toBeTruthy();
	fireEvent.click(
		await screen.findByRole("button", { name: "Load more airing records" }),
	);
	await waitFor(() =>
		expect(document.getElementById("episode-ep-3")).toBeNull(),
	);
	const table = await screen.findByRole("table", {
		name: "Broadcast plans",
	});
	expect(within(table).getByText("Episode 3")).toBeTruthy();
	expect(within(table).getByText("Next")).toBeTruthy();
	expect(within(table).queryByText("Episode 2")).toBeNull();
	fireEvent.click(
		screen.getByRole("button", { name: "Aired history (1 episode)" }),
	);
	const history = await screen.findByRole("table", {
		name: "Aired history (1 episode)",
	});
	expect(within(history).getByText("Episode 2")).toBeTruthy();
	expect(screen.getByRole("button", { name: "Play: Episode 1" })).toBeTruthy();
});

test("detail shares one download status read across missing episode rows", async () => {
	mockAnime(animeFixture());
	renderApp("/anime/work-1");
	await screen.findByRole("heading", { name: "Frieren", level: 1 });
	await waitFor(() =>
		expect(
			fetcher.mock.calls.filter(([input]) =>
				String(input).startsWith("/api/anime/status/"),
			),
		).toHaveLength(1),
	);
	const paths = fetcher.mock.calls.map(([input]) => String(input));
	expect(
		paths.filter((path) => path === "/api/anime/details/local/work-1"),
	).toHaveLength(1);
	expect(
		paths.filter(
			(path) =>
				path.startsWith("/api/tracking/entries/") ||
				path.startsWith("/api/acquisition/subscriptions?") ||
				path === "/api/catalog/works/work-1",
		),
	).toEqual([]);
	expect(
		paths.filter((path) => path.startsWith("/api/acquisition/downloads?")),
	).toHaveLength(1);
});

test("work information recovers after a provider cooldown without replacing the work title", async () => {
	const local = animeFixture();
	mockAnime(local);
	const fallback = requiredFetch(fetcher.getMockImplementation());
	const detail = animeDetailFixture(local);
	let retryAt = 0;
	const reads: number[] = [];
	fetcher.mockImplementation(async (input, init) => {
		if (String(input) !== "/api/anime/details/works/anilist%3Aanime%3A154587")
			return fallback(input, init);
		reads.push(Date.now());
		if (reads.length > 1) return json({ ...detail, local: null });
		retryAt = Date.now() + 1200;
		return json({
			...detail,
			local: null,
			metadata: null,
			metadataError: { code: "rate-limited", message: "Rate limited", retryAt },
		});
	});
	renderApp("/anime/tracked/anilist%3Aanime%3A154587");
	await screen.findByText("Will retry automatically.");
	expect(
		screen.getByRole("heading", { name: detail.displayTitle }),
	).toBeTruthy();
	expect(screen.getByText("Could not load work information.")).toBeTruthy();
	expect(reads).toHaveLength(1);
	await screen.findByText("Episode 1", {}, { timeout: 4000 });
	expect(reads).toHaveLength(2);
	expect(reads[1]).toBeGreaterThanOrEqual(retryAt);
	expect(screen.queryByText("Could not load work information.")).toBeNull();
});

test("a tracked detail refetch switches to local episodes while preserving library context", async () => {
	const local = animeFixture();
	mockAnime(local);
	const fallback = requiredFetch(fetcher.getMockImplementation());
	let available = false;
	fetcher.mockImplementation(async (input, init) => {
		if (String(input) === "/api/anime/details/works/anilist%3Aanime%3A154587") {
			const detail = animeDetailFixture(local);
			return json({ ...detail, local: available ? local : null });
		}
		return fallback(input, init);
	});
	const library = "/?scope=all&viewingStatus=watching&query=Frieren";
	renderApp(
		`/anime/tracked/anilist%3Aanime%3A154587?${new URLSearchParams({ library })}`,
	);
	await screen.findByText("No local resources are associated with this work.");
	expect(screen.getByText("Episode 1")).toBeTruthy();
	// Provider posters are proxied through the backend artwork cache.
	expect(screen.getByRole("img", { name: "Frieren" }).getAttribute("src")).toBe(
		"/api/metadata/metadata-work-1/artwork/cover/image",
	);
	available = true;
	await act(async () => {
		await queryClient.refetchQueries({
			queryKey: ["anime-detail"],
			type: "active",
		});
	});
	await screen.findByText("Episode 1");
	expect(
		screen.queryByText("No local resources are associated with this work."),
	).toBeNull();
	expect(screen.getByTestId("location").textContent).toContain(
		"/anime/work-1?",
	);
	expect(
		screen.getByRole("link", { name: "Back to library" }).getAttribute("href"),
	).toBe(library);
});

test("missing episode directly submits one request and opens its own task details", async () => {
	const detail = animeFixture();
	mockAnime(detail);
	const fallback = requiredFetch(fetcher.getMockImplementation());
	let submitted: Record<string, unknown> | undefined;
	fetcher.mockImplementation(async (input, init) => {
		const path = String(input);
		if (path === "/api/acquisition/downloads/episodes") {
			submitted = JSON.parse(String(init?.body));
			return json({
				accepted: true,
				intentId: submitted?.commandId,
				existing: false,
			});
		}
		if (path.startsWith("/api/acquisition/downloads?"))
			return json({
				authorized: false,
				destination: null,
				items: [],
				total: 0,
				active: 0,
				attention: 0,
				managedCandidateIds: [],
				page: 1,
			});
		return fallback(input, init);
	});
	renderApp("/anime/work-1");
	await screen.findByRole("heading", { name: "Frieren", level: 1 });
	expect(
		screen.queryByRole("button", { name: "More actions for episode 1" }),
	).toBeNull();
	const download = await screen.findByRole("button", {
		name: "Download episode 3",
	});
	await waitFor(() => expect(download.hasAttribute("disabled")).toBe(false));
	fireEvent.click(download);
	await screen.findByText("Finding a release");
	expect(submitted).toEqual({
		workKey: "anilist:anime:154587",
		episode: 3,
		commandId: expect.any(String),
	});
	expect(screen.queryByRole("dialog", { name: "Activity" })).toBeNull();
	expect(
		fetcher.mock.calls.some(
			([input, init]) =>
				String(input) === "/api/acquisition/subscriptions" &&
				init?.method !== "GET",
		),
	).toBe(false);
	fireEvent.click(screen.getByRole("button", { name: "View task" }));
	const dialog = await screen.findByRole("dialog", { name: "Episode 3 task" });
	expect(await within(dialog).findByText("No active downloads.")).toBeTruthy();
});

test.each(["row", "task"] as const)(
	"manual download from the episode %s preserves the source and confirms the selected file",
	async (entry) => {
		mockAnime(animeFixture());
		const fallback = requiredFetch(fetcher.getMockImplementation());
		const task = {
			id: "failed-search",
			revision: "revision-1",
			origin: "one-off",
			state: "blocked",
			title: "Frieren",
			episode: 3,
			workKey: "anilist:anime:154587",
			error: "no_eligible_release",
			ingestion: "not-ready",
			progress: null,
			canSupplyManualSource: true,
			canRetryAcquisition: true,
		};
		const previews: unknown[] = [];
		let submitted: unknown;
		fetcher.mockImplementation(async (input, init) => {
			const path = String(input);
			if (path.startsWith("/api/acquisition/downloads?"))
				return json({
					authorized: false,
					destination: null,
					items: [task],
					total: 1,
					active: 0,
					attention: 0,
					managedCandidateIds: [],
					page: 1,
				});
			if (path === "/api/acquisition/downloads/episodes/manual/preview") {
				previews.push(JSON.parse(String(init?.body)));
				if (previews.length === 1) return json({ code: "metadata_timeout" });
				return json({
					code: null,
					workTitle: "Frieren",
					episode: 3,
					previewId: "preview-1",
					expiresAt: Date.now() + 5_000,
					videos: [
						{
							path: "Batch/Other - 19.mkv",
							index: 0,
							sizeBytes: 500,
							subtitles: ["Batch/Other - 19.zh.ass"],
							suggested: false,
						},
						...(entry === "row"
							? [
									{
										path: "Batch/Frieren - 03.mkv",
										index: 2,
										sizeBytes: 400,
										subtitles: [],
										suggested: true,
									},
								]
							: []),
					],
				});
			}
			if (path === "/api/acquisition/downloads/episodes/manual") {
				submitted = JSON.parse(String(init?.body));
				return json({ accepted: true, existing: false, intentId: task.id });
			}
			return fallback(input, init);
		});
		renderApp("/anime/work-1");
		const action = "Provide torrent…";
		if (entry === "row") {
			fireEvent.click(
				await screen.findByRole("button", {
					name: action,
				}),
			);
		} else {
			fireEvent.click(
				await screen.findByRole("button", { name: /Task for episode 3:/ }),
			);
			const details = await screen.findByRole("dialog", {
				name: "Episode 3 task",
			});
			fireEvent.click(
				await within(details).findByRole("button", { name: action }),
			);
		}
		const dialog = await screen.findByRole("dialog", {
			name: "Download episode 3",
		});
		const magnet =
			"magnet:?xt=urn:btih:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
		const source =
			entry === "row"
				? { kind: "magnet", uri: magnet }
				: { kind: "torrent", base64: "YWJj" };
		if (entry === "row") {
			fireEvent.change(within(dialog).getByLabelText("Magnet link"), {
				target: { value: magnet },
			});
		} else {
			fireEvent.change(
				within(dialog).getByLabelText("Choose a .torrent file"),
				{
					target: {
						files: [
							new File(["abc"], "release.torrent", {
								type: "application/x-bittorrent",
							}),
						],
					},
				},
			);
		}
		const inspect = within(dialog).getByRole("button", {
			name: "Read file list",
		});
		fireEvent.click(inspect);
		await within(dialog).findByRole("alert");
		fireEvent.click(inspect);
		const video = await within(dialog).findByRole("radio", {
			name: "Batch/Other - 19.mkv",
		});
		expect(video.getAttribute("aria-checked")).toBe("false");
		fireEvent.click(video);
		const mapping = (await within(dialog).findByText("Selected video")).closest(
			"dl",
		);
		if (!mapping) throw new Error("Missing download mapping.");
		expect(within(mapping).getByText("Batch/Other - 19.mkv")).toBeTruthy();
		expect(within(mapping).getByText("Episode 3")).toBeTruthy();
		expect(within(dialog).getByText("Batch/Other - 19.zh.ass")).toBeTruthy();
		fireEvent.click(
			within(dialog).getByRole("button", { name: "Download episode 3" }),
		);
		await screen.findByText("Download queued");
		const payload = {
			workKey: "anilist:anime:154587",
			episode: 3,
			source,
			task: { id: task.id, revision: task.revision },
		};
		expect(previews).toEqual([payload, payload]);
		expect(submitted).toEqual({
			previewId: "preview-1",
			videoIndex: 0,
			commandId: expect.any(String),
		});
	},
);

test("an index publication preserves detail content, artwork and spoiler state while loading", async () => {
	const detail = animeFixture();
	mockAnime(detail);
	renderApp("/anime/work-1");
	const heading = await screen.findByRole("heading", {
		name: "Frieren",
		level: 1,
	});
	const cover = screen.getByRole("img", { name: "Frieren" });
	fireEvent.click(screen.getByText("More metadata"));
	fireEvent.click(screen.getByRole("button", { name: "Show spoiler tags" }));
	const fallback = requiredFetch(fetcher.getMockImplementation());
	const response = Promise.withResolvers<Response>();
	let requested = false;
	fetcher.mockImplementation((input, init) => {
		if (String(input) === "/api/anime/details/local/work-1") {
			requested = true;
			return response.promise;
		}
		return fallback(input, init);
	});
	act(() => {
		queryClient.setQueryData(["library"], {
			...appFixture.library,
			revision: 2,
		});
	});
	await waitFor(() => expect(requested).toBe(true));
	expect(screen.getByRole("heading", { name: "Frieren", level: 1 })).toBe(
		heading,
	);
	expect(screen.getByRole("img", { name: "Frieren" })).toBe(cover);
	expect(screen.getByText("Hidden spoiler")).toBeTruthy();
	expect(screen.queryByRole("status", { name: "Loading anime" })).toBeNull();
	await act(async () => {
		response.resolve(
			json(
				animeDetailFixture({
					...detail,
					work: { ...detail.work, displayTitle: "Updated Frieren" },
					metadata: {
						...detail.metadata,
						fetchedAt: detail.metadata.fetchedAt + 1,
					},
				}),
			),
		);
	});
	await screen.findByRole("heading", { name: "Updated Frieren", level: 1 });
	expect(screen.getByRole("img", { name: "Updated Frieren" })).toBe(cover);
	expect(screen.getByText("Hidden spoiler")).toBeTruthy();
});

test("the card play link opens the next episode chooser through the detail route", async () => {
	mockAnime(animeFixture());
	connectAnimeViewing(0);
	renderApp("/anime/work-1?play=next");
	const dialog = await screen.findByRole("dialog", {
		name: /Choose a file version/,
	});
	expect(within(dialog).getAllByText(/1080p · Group A/)).toHaveLength(3);
	await waitFor(() =>
		expect(screen.getByTestId("location").textContent).not.toContain("play="),
	);
});

test("episode titles decorate available and missing rows without changing custom labels or creating future slots", async () => {
	const detail = animeFixture();
	const second = detail.episodes[1];
	if (!second) throw new Error("Missing episode");
	second.label = "My correction";
	mockAnime(detail);
	const fallback = requiredFetch(fetcher.getMockImplementation());
	const url = "/api/metadata/metadata-work-1/episodes";
	fetcher.mockImplementation(async (input, init) => {
		if (String(input).startsWith(url))
			return json({
				snapshotId: "episodes",
				fetchedAt: 1,
				stale: true,
				refreshing: false,
				refreshError: {
					code: "unavailable",
					message: "Offline",
					retryAt: null,
				},
				data: {
					unavailable: false,
					items: [1, 2, 3, 4].map((number) => ({
						number,
						title: `Title ${number}`,
						originalTitle: null,
						description: null,
						durationSeconds: null,
						airDate: null,
					})),
				},
			});
		if (String(input) === "/api/catalog/works/work-1/refresh")
			return json(detail);
		return fallback(input, init);
	});
	renderApp("/anime/work-1");
	await screen.findByRole("button", { name: "Play: Episode 1 · Title 1" });
	expect(screen.getByRole("heading", { name: "My correction" })).toBeTruthy();
	expect(
		screen.getByRole("heading", { name: "Episode 3 · Title 3" }),
	).toBeTruthy();
	expect(screen.queryByText(/Title [24]/)).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Refresh metadata" }));
	await waitFor(() =>
		expect(
			fetcher.mock.calls.some(
				([input]) => String(input) === `${url}?refresh=true`,
			),
		).toBe(true),
	);
});

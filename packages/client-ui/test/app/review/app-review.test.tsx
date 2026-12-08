// @vitest-environment happy-dom

import { expect, test, vi } from "vitest";
import { toast } from "../../../src/shared/components/ui/toast.js";
import { animeFixture, reviewFixture } from "../../fixtures/anime.js";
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
import { mockReview, selectReviewWork } from "../support/review.js";
import { fetcher, json, requiredFetch } from "../support/state.js";

setupAppTest();

test("pending Review starts one background run for all pages and reports completion after navigation", async () => {
	mockReview();
	const fallback = requiredFetch(fetcher.getMockImplementation());
	let status = {
		running: false,
		failed: false,
		revision: 1,
		incremental: true,
		reviewRun: {
			id: 1,
			state: "running" as "running" | "completed",
			total: 3,
			processed: 0,
			identified: 0,
			pending: 0,
			failed: 0,
			skipped: 0,
		},
	};
	fetcher.mockImplementation(async (input, init) => {
		if (String(input) === "/api/catalog/reviews/reidentify") {
			status = { ...status, running: true };
			return json(status, 202);
		}
		if (String(input) === "/api/anime/identification")
			return json(
				status.running || status.reviewRun.state === "completed"
					? status
					: { ...status, reviewRun: undefined },
			);
		return fallback(input, init);
	});
	const { router } = renderApp("/review?decision=pending&page=3");
	const button = await screen.findByRole("button", {
		name: "Re-identify all pending resources",
	});
	await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
	fireEvent.click(button);
	const busy = await screen.findByRole("button", { name: "Re-identifying…" });
	expect(busy.hasAttribute("disabled")).toBe(true);
	fireEvent.click(busy);
	const calls = fetcher.mock.calls.filter(
		([path]) => path === "/api/catalog/reviews/reidentify",
	);
	expect(calls).toHaveLength(1);
	expect(JSON.parse(String(calls[0]?.[1]?.body))).toEqual({});
	expect(router.state.location.search).toBe("?decision=pending&page=3");
	fireEvent.click(
		within(
			screen.getByRole("navigation", { name: "Show decisions" }),
		).getByRole("link", { name: "Associated" }),
	);
	await waitFor(() =>
		expect(router.state.location.search).toBe("?decision=confirmed"),
	);
	await act(async () => {
		status = {
			...status,
			running: false,
			revision: 2,
			reviewRun: {
				...status.reviewRun,
				state: "completed",
				processed: 3,
				identified: 2,
				pending: 1,
			},
		};
		for (const query of queryClient
			.getQueryCache()
			.findAll({ queryKey: ["identification"] }))
			queryClient.setQueryData(query.queryKey, status);
	});
	await screen.findByText(
		"Processed 3 resources: 2 associated, 1 need review, 0 failed, 0 skipped.",
		{ selector: "[data-slot=toast-title]" },
	);
	expect(
		screen.queryByRole("button", { name: "Re-identify all pending resources" }),
	).toBeNull();
});

test("pending Review can force directory identification, blocks duplicate clicks and updates the result", async () => {
	const item = mockReview();
	const fallback = requiredFetch(fetcher.getMockImplementation());
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	fetcher.mockImplementation(async (input, init) => {
		if (String(input) === `/api/catalog/reviews/${item.id}/reidentify`) {
			await gate;
			item.revision++;
			item.metadataStatus = "searched";
			item.unresolved = [];
			return json(item);
		}
		return fallback(input, init);
	});
	renderApp(`/review?item=${item.id}`);
	fireEvent.click(
		await screen.findByRole("button", { name: "Force re-identification" }),
	);
	const pending = await screen.findByRole("button", {
		name: "Re-identifying…",
	});
	expect(pending.getAttribute("aria-busy")).toBe("true");
	expect(pending.hasAttribute("disabled")).toBe(true);
	fireEvent.click(pending);
	release();
	await screen.findByText(
		"Re-identification finished. Review the updated suggestions.",
		{ selector: "[data-slot=toast-title]" },
	);
	const calls = fetcher.mock.calls.filter(([path]) =>
		String(path).endsWith("/reidentify"),
	);
	expect(calls).toHaveLength(1);
	expect(JSON.parse(String(calls[0]?.[1]?.body))).toEqual({ revision: 1 });
	expect(
		(
			await screen.findByRole("button", { name: "Force re-identification" })
		).hasAttribute("disabled"),
	).toBe(false);
});

test("failed re-identification preserves correction input and allows a retry", async () => {
	const item = mockReview();
	const fallback = requiredFetch(fetcher.getMockImplementation());
	fetcher.mockImplementation(async (input, init) => {
		if (String(input).endsWith("/reidentify"))
			return json(
				{
					error: {
						code: "CATALOG_UNAVAILABLE",
						message: "Try again",
						requestId: "reidentify",
					},
				},
				503,
			);
		return fallback(input, init);
	});
	renderApp(`/review?item=${item.id}`);
	await selectReviewWork();
	fireEvent.change(screen.getByLabelText("Episode numbers"), {
		target: { value: "3" },
	});
	fireEvent.click(
		screen.getByRole("button", { name: "Force re-identification" }),
	);
	await screen.findByText(/Anime catalog is unavailable/, {
		selector: "[data-slot=toast-title]",
	});
	expect(
		(screen.getByLabelText("Episode numbers") as HTMLInputElement).value,
	).toBe("3");
	expect(
		screen
			.getByRole("button", { name: "Force re-identification" })
			.hasAttribute("disabled"),
	).toBe(false);
});

test("confirmed resources do not expose automatic re-identification", async () => {
	const item = mockReview(true);
	renderApp(`/review?item=${item.id}`);
	await screen.findByRole("heading", { name: "Choose the anime" });
	expect(
		screen.queryByRole("button", { name: "Force re-identification" }),
	).toBeNull();
});

test("Review displays explicit local numbering and previews that number instead of both raw tokens", async () => {
	const item = mockReview();
	item.evidence.rawEpisodes = ["29", "01"];
	item.evidence.selectedEpisodes = ["01"];
	item.evidence.numbering = "single";
	renderApp(`/review?item=${item.id}`);
	await selectReviewWork();
	expect(
		(screen.getByLabelText("Episode numbers") as HTMLInputElement).value,
	).toBe("1");
	expect(screen.getByText("Selected filename numbers")).toBeTruthy();
	fireEvent.click(screen.getByRole("button", { name: "Preview association" }));
	await screen.findByRole("heading", { name: "Association preview" });
	const call = fetcher.mock.calls.find(
		([input]) => String(input) === "/api/catalog/previews",
	);
	expect(JSON.parse(String(call?.[1]?.body)).rows[0].targets).toEqual([
		{ kind: "regular", number: "1" },
	]);
});

test("failed recognition can be manually looked up, corrected with an offset preview and admitted", async () => {
	const item = mockReview();
	mockAnime(animeFixture());
	renderApp(`/review?item=${item.id}`);
	await selectReviewWork();
	fireEvent.change(screen.getByLabelText("Episode numbers"), {
		target: { value: "3" },
	});
	fireEvent.change(screen.getByLabelText("Regular numbering offset"), {
		target: { value: "-1" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Preview association" }));
	await screen.findByText("Episode 2", { exact: true });
	fireEvent.click(screen.getByRole("button", { name: "Confirm association" }));
	await screen.findByRole("button", { name: "Open anime" });
	const body = fetcher.mock.calls.find(
		([path]) => path === "/api/catalog/confirmations",
	)?.[1]?.body;
	expect(JSON.parse(String(body))).toMatchObject({
		previewId: "preview-1",
		replace: false,
	});
	expect(
		within(screen.getByRole("main")).queryByText("Association saved."),
	).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Open anime" }));
	await screen.findByRole("heading", { name: "Frieren", level: 1 });
});

test("correcting an automatically associated file requires explicit replacement", async () => {
	const item = mockReview(true);
	renderApp(`/review?item=${item.id}`);
	await selectReviewWork();
	fireEvent.change(screen.getByLabelText("Episode numbers"), {
		target: { value: "2" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Preview association" }));
	const confirm = await screen.findByRole("button", {
		name: "Confirm association",
	});
	expect(confirm.hasAttribute("disabled")).toBe(true);
	fireEvent.click(screen.getByRole("checkbox", { name: /Explicitly replace/ }));
	fireEvent.click(confirm);
	await screen.findByRole("button", { name: "Open anime" });
	const body = fetcher.mock.calls.find(
		([path]) => path === "/api/catalog/confirmations",
	)?.[1]?.body;
	expect(JSON.parse(String(body)).replace).toBe(true);
});

test("review status filters and editor return preserve the current list page", async () => {
	mockReview(true);
	const { router } = renderApp("/review?decision=confirmed&page=3");
	const filters = await screen.findByRole("navigation", {
		name: "Show decisions",
	});
	expect(
		within(filters)
			.getByRole("link", { name: "Associated" })
			.getAttribute("aria-current"),
	).toBe("page");
	fireEvent.click(
		await screen.findByRole("link", { name: "Correct associations" }),
	);
	const back = await screen.findByRole("link", { name: "Back to review" });
	expect(back.getAttribute("href")).toBe("/review?decision=confirmed&page=3");
	fireEvent.click(back);
	await screen.findByRole("link", { name: "Correct associations" });
	fireEvent.click(
		within(
			screen.getByRole("navigation", { name: "Show decisions" }),
		).getByRole("link", { name: "Needs review" }),
	);
	await waitFor(() =>
		expect(router.state.location.search).toBe("?decision=pending"),
	);
});

test("completed review lists can include unavailable items and preserve the filter when returning from an item", async () => {
	const item = { ...mockReview(true), available: false };
	const fallback = requiredFetch(fetcher.getMockImplementation());
	fetcher.mockImplementation(async (input, init) => {
		const url = String(input);
		if (url.startsWith("/api/catalog/reviews?")) {
			const params = new URLSearchParams(url.split("?")[1]);
			return json({
				items: params.has("includeUnavailable") ? [item] : [],
				page: Number(params.get("page")),
				perPage: 20,
				hasNextPage: false,
			});
		}
		if (url === `/api/catalog/reviews/${item.id}`) return json(item);
		return fallback(input, init);
	});

	const { router } = renderApp("/review?decision=confirmed&page=3");
	const availability = await screen.findByRole("switch", {
		name: "Show unavailable items",
		checked: false,
	});
	await screen.findByText("No resources in this review category.");
	fireEvent.click(availability);
	fireEvent.click(
		await screen.findByRole("link", { name: "Correct associations" }),
	);
	const back = await screen.findByRole("link", { name: "Back to review" });
	expect(back.getAttribute("href")).toBe(
		"/review?decision=confirmed&page=1&includeUnavailable=1",
	);
	fireEvent.click(back);

	fireEvent.click(await screen.findByRole("link", { name: "Rejected" }));
	expect(router.state.location.search).toBe(
		"?decision=rejected&includeUnavailable=1",
	);
	fireEvent.click(
		await screen.findByRole("switch", {
			name: "Show unavailable items",
			checked: true,
		}),
	);
	await screen.findByText("No resources in this review category.");
	fireEvent.click(screen.getByRole("link", { name: "Needs review" }));
	await waitFor(() =>
		expect(
			screen.queryByRole("switch", { name: "Show unavailable items" }),
		).toBeNull(),
	);
});

test("review removal stays separate from correction and retains explicit consent", async () => {
	const item = mockReview(true);
	renderApp(`/review?item=${item.id}&decision=confirmed`);
	await screen.findByRole("heading", { name: "Choose the anime" });
	const section = screen
		.getByText("Remove associations", {
			selector: "[data-slot=collapsible-trigger]",
		})
		.closest("[data-slot=collapsible]");
	expect(section?.hasAttribute("data-open")).toBe(false);
	fireEvent.click(
		screen.getByText("Remove associations", {
			selector: "[data-slot=collapsible-trigger]",
		}),
	);
	fireEvent.change(screen.getByLabelText("Rejection or removal reason"), {
		target: { value: "Wrong anime" },
	});
	fireEvent.click(
		screen.getByText("Remove associations", {
			selector: "button[type=submit]",
		}),
	);
	await screen.findByRole("alert");
	expect(
		fetcher.mock.calls.some(([path]) => String(path).endsWith("/remove")),
	).toBe(false);
	fireEvent.click(screen.getByRole("checkbox", { name: /Explicitly remove/ }));
	fireEvent.click(
		screen.getByText("Remove associations", {
			selector: "button[type=submit]",
		}),
	);
	await waitFor(() => expect(item.decision).toBe("rejected"));
});

test("editing mapped numbers invalidates the previous association preview", async () => {
	const item = mockReview(true);
	renderApp(`/review?item=${item.id}`);
	await selectReviewWork();
	fireEvent.click(screen.getByRole("button", { name: "Preview association" }));
	await screen.findByRole("heading", { name: "Association preview" });
	fireEvent.click(screen.getByRole("checkbox", { name: /Explicitly replace/ }));
	fireEvent.change(screen.getByLabelText("Episode numbers"), {
		target: { value: "2" },
	});
	expect(
		screen.queryByRole("button", { name: "Confirm association" }),
	).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Preview association" }));
	expect(
		(
			await screen.findByRole("button", { name: "Confirm association" })
		).hasAttribute("disabled"),
	).toBe(true);
});

test("a failed confirmation retains the form and reuses its preview operation key on retry", async () => {
	const item = mockReview();
	const fallback = fetcher.getMockImplementation();
	let attempts = 0;
	fetcher.mockImplementation(async (input, init) => {
		if (String(input) === "/api/catalog/confirmations" && attempts++ === 0)
			return json(
				{
					error: {
						code: "CATALOG_UNAVAILABLE",
						message: "Try again",
						requestId: "retry",
					},
				},
				503,
			);
		if (!fallback) throw new Error("Missing fixture");
		return fallback(input, init);
	});
	renderApp(`/review?item=${item.id}`);
	await selectReviewWork();
	fireEvent.change(screen.getByLabelText("Episode numbers"), {
		target: { value: "3" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Preview association" }));
	fireEvent.click(
		await screen.findByRole("button", { name: "Confirm association" }),
	);
	await screen.findByText(/Anime catalog is unavailable/, {
		selector: "[data-slot=toast-title]",
	});
	expect(within(screen.getByRole("main")).queryByRole("alert")).toBeNull();
	expect(
		(screen.getByLabelText("Episode numbers") as HTMLInputElement).value,
	).toBe("3");
	await waitFor(() =>
		expect(
			screen
				.getByRole("button", { name: "Confirm association" })
				.hasAttribute("disabled"),
		).toBe(false),
	);
	fireEvent.click(screen.getByRole("button", { name: "Confirm association" }));
	await screen.findByRole("button", { name: "Open anime" });
	const requests = fetcher.mock.calls
		.filter(([url]) => url === "/api/catalog/confirmations")
		.map(([, init]) => JSON.parse(String(init?.body)));
	expect(requests).toHaveLength(2);
	expect(requests[1]).toEqual(requests[0]);
});

test("Files shows associations and opens the selected review while direct playback stays accessible", async () => {
	const item = reviewFixture(true);
	const fallback = fetcher.getMockImplementation();
	fetcher.mockImplementation(async (input, init) => {
		if (String(input) === "/api/catalog/file-reviews") return json([item]);
		if (String(input) === `/api/catalog/reviews/${item.id}`) return json(item);
		if (!fallback) throw new Error("Missing fixture");
		return fallback(input, init);
	});
	renderApp("/directories/season-1");
	await screen.findByRole("button", { name: /^Associated/ });
	fireEvent.click(screen.getByRole("button", { name: "File actions" }));
	const association = await screen.findByRole("menuitem", {
		name: "Frieren · Episode 1",
	});
	expect(association.getAttribute("href")).toBe("/anime/work-1#episode-ep-1");
	expect(screen.getByRole("link", { name: "Episode 01.mp4" })).toBeTruthy();
	const review = screen.getByRole("menuitem", { name: "Correct associations" });
	expect(review.getAttribute("href")).toBe(`/review?item=${item.id}`);
	fireEvent.click(review);
	await screen.findByRole("heading", {
		name: item.evidence.originalName,
		level: 1,
	});
	expect(screen.getByTestId("location").textContent).toContain(
		`item=${item.id}`,
	);
});

test("file identification failure offers retry without preventing playback", async () => {
	const fallback = fetcher.getMockImplementation();
	let failed = true;
	fetcher.mockImplementation(async (input, init) => {
		if (String(input) === "/api/catalog/file-reviews")
			return failed
				? json(
						{ error: { code: "CATALOG_UNAVAILABLE", message: "Offline" } },
						503,
					)
				: json([]);
		if (!fallback) throw new Error("Missing fixture");
		return fallback(input, init);
	});
	renderApp("/directories/season-1");
	await screen.findByText(/Could not load file identification/);
	expect(screen.getByRole("link", { name: "Episode 01.mp4" })).toBeTruthy();
	failed = false;
	fireEvent.click(screen.getByRole("button", { name: "Retry" }));
	await screen.findByRole("button", { name: "Awaiting identification" });
});

test("Files updates current associations when automatic recognition completes", async () => {
	const item = reviewFixture(true);
	const fallback = fetcher.getMockImplementation();
	let running = true;
	fetcher.mockImplementation(async (input, init) => {
		if (String(input) === "/api/anime/identification")
			return json({ running, failed: false });
		if (String(input) === "/api/catalog/file-reviews")
			return json(running ? [] : [item]);
		if (!fallback) throw new Error("Missing fixture");
		return fallback(input, init);
	});
	renderApp("/directories/season-1");
	await screen.findByRole("button", { name: "Awaiting identification" });
	running = false;
	await act(async () => {
		await queryClient.invalidateQueries({ queryKey: ["identification"] });
	});
	await screen.findByRole("button", { name: /^Associated/ });
	expect(
		fetcher.mock.calls.filter(
			([path]) => String(path) === "/api/catalog/file-reviews",
		).length,
	).toBeGreaterThan(1);
});

test("Review can reject a pending resource without a reason", async () => {
	const item = mockReview();
	const fallback = fetcher.getMockImplementation();
	fetcher.mockImplementation(async (input, init) => {
		if (String(input) === `/api/catalog/reviews/${item.id}/reject`) {
			expect(JSON.parse(String(init?.body)).reason).toBe("");
			item.decision = "rejected";
			item.reason = null;
			item.revision += 1;
			return json(item);
		}
		return requiredFetch(fallback)(input, init);
	});
	renderApp(`/review?item=${item.id}`);
	expect(
		await screen.findByText("Reject with reason", {
			selector: "[data-slot=collapsible-trigger]",
		}),
	).toBeTruthy();
	fireEvent.click(screen.getByRole("button", { name: "Reject resource" }));
	await waitFor(() => expect(item.decision).toBe("rejected"));
});

test("Review queue offers one-click quick ignore on pending unassociated items", async () => {
	const item = mockReview();
	const fallback = fetcher.getMockImplementation();
	fetcher.mockImplementation(async (input, init) => {
		if (String(input) === `/api/catalog/reviews/${item.id}/reject`) {
			expect(JSON.parse(String(init?.body)).reason).toBe("");
			item.decision = "rejected";
			item.reason = null;
			item.revision += 1;
			return json(item);
		}
		return requiredFetch(fallback)(input, init);
	});
	renderApp("/review");
	fireEvent.click(
		await screen.findByRole("button", {
			name: `Quick reject: ${item.evidence.originalName}`,
		}),
	);
	await waitFor(() => expect(item.decision).toBe("rejected"));
});

test.each([400, 409, 422])(
	"Review HTTP %s operation errors use one toast and preserve the form",
	async (status) => {
		const item = mockReview();
		const fallback = fetcher.getMockImplementation();
		const notify = vi.spyOn(toast, "add");
		fetcher.mockImplementation(async (input, init) => {
			if (String(input) === "/api/catalog/confirmations")
				return json(
					{
						error: {
							code: status === 409 ? "CATALOG_CONFLICT" : "INVALID_REQUEST",
							message: "Correct the request",
							requestId: "correction",
						},
					},
					status,
				);
			return requiredFetch(fallback)(input, init);
		});
		renderApp(`/review?item=${item.id}`);
		await selectReviewWork();
		fireEvent.click(
			screen.getByRole("button", { name: "Preview association" }),
		);
		fireEvent.click(
			await screen.findByRole("button", { name: "Confirm association" }),
		);
		await waitFor(() =>
			expect(notify).toHaveBeenCalledWith(
				expect.objectContaining({
					id: `review-operation:${item.id}`,
					type: "error",
				}),
			),
		);
		expect(within(screen.getByRole("main")).queryByRole("alert")).toBeNull();
		expect(screen.getByLabelText("Episode numbers")).toBeTruthy();
		expect(
			screen.getByRole("heading", { name: "Association preview" }),
		).toBeTruthy();
		expect(
			notify.mock.calls.some(
				([notice]) => notice.id === `review-operation:${item.id}`,
			),
		).toBe(true);
		notify.mockRestore();
	},
);

test("a failed Review rejection uses a Toast, retains the reason and can be retried", async () => {
	const item = mockReview();
	const fallback = fetcher.getMockImplementation();
	let failing = true;
	fetcher.mockImplementation(async (input, init) => {
		if (String(input) === `/api/catalog/reviews/${item.id}/reject`) {
			if (failing)
				return json(
					{
						error: {
							code: "CATALOG_UNAVAILABLE",
							message: "Unavailable",
							requestId: "reject",
						},
					},
					503,
				);
			item.decision = "rejected";
			return json(item);
		}
		return requiredFetch(fallback)(input, init);
	});
	renderApp(`/review?item=${item.id}`);
	fireEvent.click(
		await screen.findByText("Reject with reason", {
			selector: "[data-slot=collapsible-trigger]",
		}),
	);
	fireEvent.change(screen.getByLabelText("Reason (optional)"), {
		target: { value: "Keep outside library" },
	});
	fireEvent.click(
		screen.getByText("Reject resource", { selector: "button[type=submit]" }),
	);
	await screen.findByText(/Anime catalog is unavailable/, {
		selector: "[data-slot=toast-title]",
	});
	expect(within(screen.getByRole("main")).queryByRole("alert")).toBeNull();
	expect(
		(screen.getByLabelText("Reason (optional)") as HTMLInputElement).value,
	).toBe("Keep outside library");
	failing = false;
	await waitFor(() =>
		expect(
			screen
				.getByText("Reject resource", { selector: "button[type=submit]" })
				.hasAttribute("disabled"),
		).toBe(false),
	);
	fireEvent.click(
		screen.getByText("Reject resource", { selector: "button[type=submit]" }),
	);
	await screen.findByText("Resource rejected.", {
		selector: "[data-slot=toast-title]",
	});
});

test("Review searches the selected source and resets pagination when it changes", async () => {
	mockReview();
	const fallback = requiredFetch(fetcher.getMockImplementation());
	fetcher.mockImplementation(async (input, init) => {
		if (String(input).startsWith("/api/metadata/search?")) {
			const params = new URL(String(input), "http://localhost").searchParams;
			return json({
				...animeFixture().metadata,
				data: {
					items: [animeFixture().metadata.data],
					page: Number(params.get("page")),
					perPage: 10,
					hasNextPage: true,
				},
			});
		}
		return fallback(input, init);
	});
	renderApp(`/review?item=${reviewFixture().id}`);
	const input = await screen.findByLabelText("Search candidate titles");
	fireEvent.change(input, { target: { value: "Ocean" } });
	fireEvent.submit(input.closest("form") as HTMLFormElement);
	await waitFor(() =>
		expect(
			fetcher.mock.calls.some(
				([path]) =>
					String(path).startsWith("/api/metadata/search?") &&
					String(path).includes("query=Ocean"),
			),
		).toBe(true),
	);
	const pagination = await screen.findByRole("navigation", {
		name: "Search candidate titles",
	});
	const next = within(pagination).getByRole("button", { name: "Next" });
	await waitFor(() => expect(next.hasAttribute("disabled")).toBe(false));
	fireEvent.click(next);
	await waitFor(() =>
		expect(
			screen.getByRole("navigation", { name: "Search candidate titles" })
				.textContent,
		).toContain("Page 2"),
	);
	const source = await screen.findByLabelText("Source");
	await waitFor(() => expect(source.hasAttribute("disabled")).toBe(false));
	fireEvent.change(source, { target: { value: "bangumi" } });
	await waitFor(() =>
		expect(
			fetcher.mock.calls.some(
				([path]) =>
					String(path).includes("provider=bangumi") &&
					String(path).includes("page=1"),
			),
		).toBe(true),
	);
});

test("an empty later Review page hides pagination and offers a route to the first page", async () => {
	const item = mockReview();
	const fallback = requiredFetch(fetcher.getMockImplementation());
	fetcher.mockImplementation(async (input, init) => {
		if (
			String(input).startsWith("/api/catalog/reviews?") &&
			new URL(String(input), "http://localhost").searchParams.get("page") ===
				"2"
		)
			return json({ items: [], page: 2, perPage: 20, hasNextPage: false });
		return fallback(input, init);
	});
	const { router } = renderApp("/review?decision=pending&page=2");
	await screen.findByRole("heading", {
		name: "No resources in this review category.",
	});
	expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
	expect(screen.queryByRole("button", { name: "Previous" })).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "First page" }));
	await screen.findByText(item.evidence.originalName);
	expect(router.state.location.search).toBe("?decision=pending&page=1");
	expect(screen.queryByRole("button", { name: "First page" })).toBeNull();
});

test("a failed refresh of empty Review results shows recovery without confirming emptiness", async () => {
	mockReview();
	const fallback = requiredFetch(fetcher.getMockImplementation());
	let fail = false;
	fetcher.mockImplementation(async (input, init) => {
		if (String(input).startsWith("/api/catalog/reviews?")) {
			if (fail)
				return json(
					{
						error: {
							code: "CATALOG_UNAVAILABLE",
							message: "Unavailable",
							requestId: "review-refresh",
						},
					},
					503,
				);
			return json({ items: [], page: 1, perPage: 20, hasNextPage: false });
		}
		return fallback(input, init);
	});
	renderApp("/review");
	await screen.findByRole("heading", {
		name: "No resources in this review category.",
	});
	fail = true;
	await act(async () => {
		await queryClient.invalidateQueries({ queryKey: ["catalog"] });
	});
	await screen.findByRole("alert");
	expect(
		screen.queryByRole("heading", {
			name: "No resources in this review category.",
		}),
	).toBeNull();
	expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
});

test.each([400, 404, 409, 422])(
	"bulk re-identification HTTP %s has one visible failure outlet",
	async (status) => {
		mockReview();
		const fallback = requiredFetch(fetcher.getMockImplementation());
		fetcher.mockImplementation(async (input, init) =>
			String(input) === "/api/catalog/reviews/reidentify"
				? json(
						{
							error: {
								code: "INVALID_REQUEST",
								message: "Cannot start this run",
								requestId: "bulk",
							},
						},
						status,
					)
				: fallback(input, init),
		);
		renderApp("/review");
		const button = await screen.findByRole("button", {
			name: "Re-identify all pending resources",
		});
		await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
		fireEvent.click(button);
		await screen.findByText("The request is invalid.", {
			selector: "[data-slot=toast-title]",
		});
		expect(document.querySelectorAll("[data-slot=toast-title]")).toHaveLength(
			1,
		);
		expect(
			screen.queryByRole("button", { name: "Re-identifying…" }),
		).toBeNull();
	},
);

test("Review work search shows total pages and jump controls when total is returned and falls back when omitted", async () => {
	mockReview();
	const fallback = requiredFetch(fetcher.getMockImplementation());
	fetcher.mockImplementation(async (input, init) => {
		if (String(input).startsWith("/api/metadata/search?")) {
			const params = new URL(String(input), "http://localhost").searchParams;
			const provider = params.get("provider");
			const page = Number(params.get("page") ?? 1);
			return json({
				...animeFixture().metadata,
				data: {
					items: [animeFixture().metadata.data],
					page,
					perPage: 10,
					...(provider === "bangumi" ? { total: 35 } : {}),
					hasNextPage: provider === "bangumi" ? page < 4 : true,
				},
			});
		}
		return fallback(input, init);
	});
	renderApp(`/review?item=${reviewFixture().id}`);
	const input = await screen.findByLabelText("Search candidate titles");
	fireEvent.change(input, { target: { value: "Ocean" } });
	fireEvent.submit(input.closest("form") as HTMLFormElement);

	const pagination = await screen.findByRole("navigation", {
		name: "Search candidate titles",
	});
	await waitFor(() =>
		expect(within(pagination).getByText("Page 1")).toBeTruthy(),
	);
	expect(within(pagination).queryByLabelText("Go to page")).toBeNull();

	const source = await screen.findByLabelText("Source");
	await waitFor(() => expect(source.hasAttribute("disabled")).toBe(false));
	fireEvent.change(source, { target: { value: "bangumi" } });
	await waitFor(() => {
		const nav = screen.getByRole("navigation", {
			name: "Search candidate titles",
		});
		expect(within(nav).getByText("Page 1 / 4")).toBeTruthy();
	});
	const bangumiPagination = screen.getByRole("navigation", {
		name: "Search candidate titles",
	});
	fireEvent.change(within(bangumiPagination).getByLabelText("Go to page"), {
		target: { value: "4" },
	});
	fireEvent.click(
		within(bangumiPagination).getByRole("button", { name: "Go" }),
	);
	await waitFor(() => {
		const nav = screen.getByRole("navigation", {
			name: "Search candidate titles",
		});
		expect(within(nav).getByText("Page 4 / 4")).toBeTruthy();
	});
	expect(
		fetcher.mock.calls.some(([path]) => {
			const url = new URL(String(path), "http://localhost");
			return (
				url.pathname === "/api/metadata/search" &&
				url.searchParams.get("provider") === "bangumi" &&
				url.searchParams.get("page") === "4"
			);
		}),
	).toBe(true);
});

test("Review list shows total pages and jump controls when includeUnavailable returns total and falls back for live pending queue", async () => {
	const item = mockReview();
	const fallback = requiredFetch(fetcher.getMockImplementation());
	fetcher.mockImplementation(async (input, init) => {
		const url = String(input);
		if (url.startsWith("/api/catalog/reviews?")) {
			const params = new URL(url, "http://localhost").searchParams;
			const page = Number(params.get("page") ?? 1);
			const includeTotal = params.get("includeUnavailable") === "1";
			return json({
				items: [item],
				page,
				perPage: 20,
				...(includeTotal ? { total: 45 } : {}),
				hasNextPage: page < 3,
			});
		}
		return fallback(input, init);
	});
	const { router } = renderApp("/review?decision=pending");
	const pagination = await screen.findByRole("navigation", {
		name: "Library pages",
	});
	expect(within(pagination).getByText("Page 1")).toBeTruthy();
	expect(within(pagination).queryByLabelText("Go to page")).toBeNull();

	fireEvent.click(screen.getByRole("link", { name: "Associated" }));
	const unavailableSwitch = await screen.findByRole("switch", {
		name: "Show unavailable items",
	});
	fireEvent.click(unavailableSwitch);

	await waitFor(() => {
		const nav = screen.getByRole("navigation", {
			name: "Library pages",
		});
		expect(within(nav).getByText("Page 1 / 3")).toBeTruthy();
	});
	const confirmedPagination = screen.getByRole("navigation", {
		name: "Library pages",
	});
	fireEvent.change(within(confirmedPagination).getByLabelText("Go to page"), {
		target: { value: "3" },
	});
	fireEvent.click(
		within(confirmedPagination).getByRole("button", { name: "Go" }),
	);
	await waitFor(() => {
		const nav = screen.getByRole("navigation", {
			name: "Library pages",
		});
		expect(within(nav).getByText("Page 3 / 3")).toBeTruthy();
	});
	expect(router.state.location.search).toContain("page=3");
});

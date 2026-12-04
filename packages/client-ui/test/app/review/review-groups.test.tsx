// @vitest-environment happy-dom

import { expect, test } from "vitest";
import type {
	CatalogPreviewRequest,
	CatalogReviewGroupResponse,
} from "../../../src/shared/api/contracts.js";
import { animeFixture } from "../../fixtures/anime.js";
import {
	fireEvent,
	screen,
	waitFor,
	within,
} from "../../support/query-test-utils.js";
import { setupAppTest } from "../support/lifecycle.js";
import { renderApp } from "../support/render-app.js";
import { mockReview } from "../support/review.js";
import { fetcher, json, requiredFetch } from "../support/state.js";

setupAppTest();

test("Review opens a group, maps selected files with one work lookup, and recovers from a stale preview", async () => {
	mockReview();
	const fallback = requiredFetch(fetcher.getMockImplementation());
	const metadata = animeFixture().metadata;
	const group = {
		id: "group-1",
		title: "Unmatched Show",
		season: "2",
		part: null,
		year: null,
		directory: "Season 2",
		fileCount: 5,
	};
	const items: CatalogReviewGroupResponse["items"] = [
		"13",
		"14",
		"16",
		"16",
		"17",
	].map((episode, index) => ({
		id: `file-${index + 1}`,
		filename: `S02E${episode}-${index + 1}.mkv`,
		revision: 1,
		episode,
		duplicate: episode === "16",
		titleSource: "filename",
	}));
	const previews: CatalogPreviewRequest[] = [];
	let confirmed = false;
	let confirmationAttempt = 0;
	let groupReads = 0;
	fetcher.mockImplementation(async (input, init) => {
		const url = String(input);
		if (url.startsWith("/api/catalog/reviews?")) {
			expect(new URL(url, "http://localhost").searchParams.get("grouped")).toBe(
				"1",
			);
			return json({
				items: [],
				groups: confirmed ? [] : [group],
				page: 1,
				perPage: 20,
				hasNextPage: false,
			});
		}
		if (url.startsWith("/api/catalog/reviews/groups/group-1?")) {
			groupReads++;
			if (confirmed)
				return json(
					{
						error: {
							code: "CATALOG_NOT_FOUND",
							message: "Group changed",
							requestId: "group",
						},
					},
					404,
				);
			return json({
				group,
				items: items.map((item) => ({ ...item, revision: groupReads })),
				page: 1,
				perPage: 100,
				hasNextPage: false,
			});
		}
		if (url === "/api/catalog/previews") {
			const request = JSON.parse(String(init?.body)) as CatalogPreviewRequest;
			previews.push(request);
			return json({
				id: `preview-${previews.length}`,
				metadata,
				rows: request.rows.map((row) => ({
					...row,
					before: [],
					relativePath: items.find((item) => item.id === row.reviewId)
						?.filename,
					targets: row.targets.map((target) => ({
						...target,
						number: String(Number(target.number) + (row.offset ?? 0)),
					})),
				})),
			});
		}
		if (url === "/api/catalog/confirmations") {
			const body = JSON.parse(String(init?.body));
			confirmationAttempt++;
			expect(body).toMatchObject({
				previewId: `preview-${confirmationAttempt}`,
				replace: false,
			});
			if (confirmationAttempt === 1)
				return json(
					{
						error: {
							code: "CATALOG_CONFLICT",
							message: "File changed",
							requestId: "group",
						},
					},
					409,
				);
			confirmed = true;
			return json({
				workId: "work-1",
				revision: 2,
				reviewIds: ["file-1", "file-2"],
			});
		}
		return fallback(input, init);
	});
	const { router } = renderApp("/review");
	expect(
		await screen.findByText("Season 2 · 5 unmatched files · Season 2"),
	).toBeTruthy();
	expect(
		screen
			.getByRole("button", { name: "Re-identify all pending resources" })
			.hasAttribute("disabled"),
	).toBe(false);
	fireEvent.click(screen.getByRole("link", { name: "Review group" }));
	await screen.findByRole("heading", { name: "Unmatched Show" });
	expect(
		screen
			.getByRole("link", { name: "Inspect S02E13-1.mkv" })
			.getAttribute("href"),
	).toContain("item=file-1");
	const duplicates = screen.getAllByText(/Duplicate episode number/);
	expect(duplicates).toHaveLength(2);
	for (const item of items.filter((item) => item.duplicate))
		expect(
			screen
				.getByRole("checkbox", { name: item.filename })
				.getAttribute("aria-checked"),
		).toBe("false");
	fireEvent.click(screen.getByRole("checkbox", { name: "S02E17-5.mkv" }));
	fireEvent.change(screen.getByLabelText("Regular numbering offset"), {
		target: { value: "-12" },
	});
	fireEvent.change(
		screen.getByRole("spinbutton", { name: "Episode number for S02E14-2.mkv" }),
		{
			target: { value: "15" },
		},
	);
	fireEvent.click(screen.getByRole("button", { name: "Search metadata" }));
	fireEvent.click(await screen.findByRole("button", { name: "Select work" }));
	const preview = screen.getByRole("button", { name: "Preview association" });
	await waitFor(() => expect(preview.hasAttribute("disabled")).toBe(false));
	fireEvent.click(preview);
	const confirmation = await screen.findByRole("button", {
		name: "Associate 2 files",
	});
	const previewPanel = confirmation.closest("section");
	expect(previewPanel).not.toBeNull();
	if (!previewPanel) throw new Error("Missing preview panel");
	expect(within(previewPanel).getByText("Episode 1")).toBeTruthy();
	expect(within(previewPanel).getByText("Episode 3")).toBeTruthy();
	expect(
		previews[0]?.rows.map(({ reviewId, targets, offset }) => [
			reviewId,
			targets[0]?.number,
			offset,
		]),
	).toEqual([
		["file-1", "13", -12],
		["file-2", "15", -12],
	]);

	fireEvent.click(confirmation);
	fireEvent.click(await screen.findByRole("button", { name: "Refresh group" }));
	await waitFor(() => expect(preview.hasAttribute("disabled")).toBe(false));
	fireEvent.click(preview);
	fireEvent.click(
		await screen.findByRole("button", { name: "Associate 2 files" }),
	);
	await waitFor(() =>
		expect(router.state.location.search).not.toContain("group="),
	);
	expect(previews[1]?.rows[0]?.revision).toBeGreaterThan(
		previews[0]?.rows[0]?.revision ?? 0,
	);
	expect(previews[1]?.rows[1]?.targets[0]?.number).toBe("15");
	expect(
		await screen.findByText("Associated 2 files", {
			selector: "[data-slot=toast-title]",
		}),
	).toBeTruthy();
});

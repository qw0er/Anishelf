import { expect, test, vi } from "vitest";
import { readAniListSchedule } from "../../../../src/modules/anime/external-works/anilist/infrastructure/schedule-client.js";
import { fixture } from "../../../support/anilist-fixture.js";

test("AniList queries all watched IDs together and paginates by broadcasts", async () => {
	const start = 1800000000000;
	const end = start + 14 * 86400000;
	const signal = new AbortController().signal;
	const row = { mediaId: 1, episode: 2, airingAt: start / 1000 };
	const request = vi
		.fn()
		.mockResolvedValueOnce({
			Page: {
				pageInfo: { currentPage: 1, hasNextPage: true },
				airingSchedules: [row],
			},
		})
		.mockResolvedValueOnce({
			Page: {
				pageInfo: { currentPage: 2, hasNextPage: false },
				airingSchedules: [
					row,
					{ ...row, episode: 3, airingAt: row.airingAt + 7 * 86400 },
				],
			},
		});
	const result = await readAniListSchedule(
		fixture({ request }),
		[1, 2, 3],
		start,
		end,
		signal,
	);
	expect(request).toHaveBeenCalledTimes(2);
	expect(request.mock.calls[0]?.[0]).toContain("mediaId_in:$ids");
	expect(request.mock.calls[0]?.[1]).toEqual({
		ids: [1, 2, 3],
		after: start / 1000 - 1,
		before: end / 1000,
		page: 1,
	});
	expect(request.mock.calls[1]?.[1].page).toBe(2);
	expect(result).toEqual([
		{ ...row, airingAt: start },
		{ ...row, episode: 3, airingAt: start + 7 * 86400000 },
	]);
});

import { expect, test, vi } from "vitest";
import { createAniListScheduleReader } from "../../../../src/integrations/anilist/infrastructure/schedule-client.js";
import { MetadataAiringRanges } from "../../../../src/modules/metadata/application/airing-ranges.js";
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
	const ranges = new MetadataAiringRanges(
		new Map([["anilist", createAniListScheduleReader(fixture({ request }))]]),
	);
	const input = {
		keys: [1, 2, 3].map((id) => `anilist:anime:${id}`),
		start,
		end,
		revision: null,
		scope: "test",
	};
	await ranges.requestRefresh(input, signal);
	const result = ranges.readMany(input).rows.get("anilist:anime:1");
	expect(request).toHaveBeenCalledTimes(2);
	expect(request.mock.calls[0]?.[0]).toContain("mediaId_in:$ids");
	expect(request.mock.calls[0]?.[1]).toEqual({
		ids: [1, 2, 3],
		after: start / 1000 - 1,
		before: end / 1000,
		page: 1,
	});
	expect(request.mock.calls[1]?.[1].page).toBe(2);
	expect(result).toMatchObject([
		{ episode: 2, airingAt: start },
		{ episode: 3, airingAt: start + 7 * 86400000 },
	]);
});

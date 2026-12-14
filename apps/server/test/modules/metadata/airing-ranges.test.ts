import { afterEach, expect, test, vi } from "vitest";
import { MetadataAiringRanges } from "../../../src/modules/metadata/application/airing-ranges.js";
import {
	type AiringPageReader,
	MetadataError,
	resolveBroadcasts,
} from "../../../src/modules/metadata/public.js";

const mediaId = "first:anime:42";
const request = {
	scope: "local-1",
	keys: [mediaId],
	start: 1800000000000,
	end: 1800000100000,
	revision: 1,
};
const item = { mediaId, episode: 3, airingAt: request.start };
const empty = { page: 1, hasNextPage: false, items: [] };
const page = { ...empty, items: [item] };
const signal = new AbortController().signal;
function setup() {
	const reader = vi.fn<AiringPageReader>().mockResolvedValue(page);
	const ranges = new MetadataAiringRanges(new Map([["first", reader]]));
	return { reader, ranges };
}
afterEach(() => {
	vi.useRealTimers();
});

test("reads stay offline, refreshes coalesce and complete coverage expires after 15 minutes", async () => {
	vi.useFakeTimers();
	const { reader, ranges } = setup();
	expect(ranges.readMany(request).coverage.get("first")?.state).toBe("missing");
	expect(reader).not.toHaveBeenCalled();
	const pending = ranges.requestRefresh(request, signal);
	expect(ranges.readMany(request).refreshing).toBe(true);
	await Promise.all([
		pending,
		ranges.requestRefresh({ ...request, keys: [mediaId, mediaId] }, signal),
	]);
	await ranges.requestRefresh(request, signal);
	expect(ranges.readMany(request).coverage.get("first")?.state).toBe(
		"complete",
	);
	for (const change of [
		{ scope: "local-2" },
		{ end: request.end + 1 },
		{ keys: [mediaId, "first:anime:1"] },
	]) {
		expect(ranges.readMany({ ...request, ...change }).rows.size).toBe(0);
	}
	vi.advanceTimersByTime(15 * 60000);
	expect(ranges.readMany(request).coverage.get("first")?.state).toBe("stale");
	expect(reader).toHaveBeenCalledTimes(1);
	reader.mockResolvedValueOnce(empty);
	await ranges.requestRefresh(request, signal);
	const result = ranges.readMany(request);
	expect(result.rows.size).toBe(0);
	const coverage = result.coverage.get("first");
	expect(coverage?.state).toBe("complete");
	expect(
		resolveBroadcasts(
			undefined,
			coverage?.fetchedAt,
			{ ...item, fetchedAt: Date.now() - 1 },
			request,
		),
	).toEqual({});
});

test("a newer exact hint replaces a broadcast or moves it outside coverage", () => {
	const rows = [{ episode: 3, airingAt: request.start, fetchedAt: 10 }];
	const hint = { episode: 3, airingAt: request.start + 20, fetchedAt: 11 };
	expect(resolveBroadcasts(rows, 10, hint, request)).toEqual({
		broadcasts: [hint],
	});
	expect(
		resolveBroadcasts(rows, 10, { ...hint, airingAt: request.end }, request),
	).toEqual({ broadcasts: [] });
	expect(
		resolveBroadcasts(rows, 10, { ...hint, fetchedAt: 9 }, request),
	).toEqual({ broadcasts: rows });
});

test("a failed second page retains prior coverage and observes the source retry deadline", async () => {
	vi.useFakeTimers();
	const { reader, ranges } = setup();
	await ranges.requestRefresh(request, signal);
	const changed = { ...request, revision: 2 };
	const retryAt = Date.now() + 120000;
	reader
		.mockResolvedValueOnce({
			...page,
			items: [{ ...item, episode: 4 }],
			hasNextPage: true,
		})
		.mockRejectedValueOnce(
			new MetadataError({ code: "rate-limited", message: "wait", retryAt }),
		);
	await ranges.requestRefresh(changed, signal);
	const result = ranges.readMany(changed);
	expect(result.coverage.get("first")).toMatchObject({
		state: "stale",
		failed: true,
		retryAt,
	});
	expect(result.rows.get(mediaId)).toMatchObject([{ episode: 3 }]);
	vi.advanceTimersByTime(60000);
	await ranges.requestRefresh({ ...changed, scope: "other" }, signal);
	await ranges.requestRefresh(changed, signal);
	expect(reader).toHaveBeenCalledTimes(3);
	vi.advanceTimersByTime(60000);
	await ranges.requestRefresh(changed, signal);
	expect(ranges.readMany(changed).failed).toBe(false);
	expect(reader).toHaveBeenCalledTimes(4);
});

test.each([
	{ ...page, page: 2 },
	{ ...page, items: [{ ...item, mediaId: "first:anime:43" }] },
	{ ...page, items: [{ ...item, episode: 0 }] },
	{ ...page, items: [{ ...item, airingAt: request.end }] },
	{ ...page, items: [{ ...item, airingAt: NaN }] },
	{ ...empty, hasNextPage: true },
	{ ...page, items: Array(51).fill(item) },
])(
	"rejects invalid page %# without certifying an empty range",
	async (invalid) => {
		const { reader, ranges } = setup();
		reader.mockResolvedValueOnce(invalid);
		await ranges.requestRefresh(request, signal);
		expect(ranges.readMany(request).coverage.get("first")).toMatchObject({
			state: "missing",
			failed: true,
		});
	},
);

test("source batches publish independently and never fall back to per-work requests", async () => {
	const first = vi
		.fn<AiringPageReader>()
		.mockResolvedValueOnce(page)
		.mockRejectedValueOnce(new Error("offline"));
	const ranges = new MetadataAiringRanges(
		new Map<string, AiringPageReader>([
			["first", first],
			["second", async () => empty],
		]),
	);
	const input = {
		...request,
		keys: [
			...Array.from({ length: 501 }, (_, i) => `first:anime:${i}`),
			"second:anime:1",
			"third:anime:1",
		],
	};
	await ranges.requestRefresh(input, signal);
	expect(first.mock.calls.map(([ids]) => ids.length)).toEqual([500, 1]);
	const result = ranges.readMany(input);
	expect(result.rows.size).toBe(0);
	expect([...result.coverage.values()].map((c) => c.state)).toEqual([
		"missing",
		"complete",
		"unsupported",
	]);
});

test.each(["scope", "shutdown"])(
	"ignores late completion after %s cancellation",
	async (reason) => {
		const { reader, ranges } = setup();
		const controller = new AbortController();
		const pending = ranges.requestRefresh(request, controller.signal);
		if (reason === "scope") controller.abort();
		else await ranges.close();
		await pending;
		expect(reader.mock.calls[0]?.[3].aborted).toBe(true);
		expect(ranges.readMany(request)).toMatchObject({
			failed: false,
			refreshing: false,
		});
		expect(ranges.readMany(request).rows.size).toBe(0);
	},
);

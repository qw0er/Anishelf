import pino from "pino";
import { expect, test, vi } from "vitest";
import { AnimeLibraryQueries } from "../../../src/modules/anime/anime-library/application/library.js";
import { AnimeQueries } from "../../../src/modules/anime/queries.js";
import { DomainError } from "../../../src/shared/errors.js";

function queries(error: Error) {
	const logger = pino({ level: "silent" });
	const unavailable = async () => {
		throw error;
	};
	const library = new AnimeLibraryQueries({
		catalog: { index: unavailable, cards: vi.fn() },
		lists: {
			assertCurrent: vi.fn(),
			requestRefreshIfStale: (snapshot) => snapshot.refreshing,
			readList: vi.fn(),
			refreshList: vi.fn(),
		},
		logger,
	});
	const detail = new AnimeQueries(
		{ findLocalWork: unavailable, getLocalWorkDetail: vi.fn() },
		undefined,
		logger,
		{
			referenceForExternal: () => ({ id: "work" }),
			externalReference: () => null,
		},
	);
	return {
		library: () => library.list({ includeTracking: false }),
		detail: () => detail.detail({ key: "anilist:anime:1" }),
	};
}

test.each([
	"RESOURCE_ROOT_NOT_CONFIGURED",
	"RESOURCE_ROOT_UNAVAILABLE",
	"CATALOG_UNAVAILABLE",
] as const)(
	"library and detail degrade when the catalog reports %s",
	async (code) => {
		const read = queries(new DomainError(code, "Unavailable."));
		await expect(read.library()).resolves.toMatchObject({ items: [] });
		await expect(read.detail()).resolves.toMatchObject({ local: null });
	},
);

test("library and detail propagate unexpected catalog failures", async () => {
	const error = new Error("Unexpected catalog failure.");
	const read = queries(error);
	await expect(read.library()).rejects.toBe(error);
	await expect(read.detail()).rejects.toBe(error);
});

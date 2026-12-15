import { workKey } from "@anishelf/contracts/references";
import { cloudTrackingCapabilities } from "@anishelf/contracts/tracking";
import pino from "pino";
import { expect, test, vi } from "vitest";
import { registerAnimeDetailRoutes } from "../../src/app/anime-detail.js";
import { createHttpApp } from "../../src/app/bootstrap/http.js";
import { AnimeLibraryQueries } from "../../src/modules/anime/anime-library/application/library.js";
import { AnimeQueries } from "../../src/modules/anime/queries.js";
import { MetadataError } from "../../src/modules/metadata/public.js";
import type { TrackingListSnapshot } from "../../src/modules/tracking/public.js";
import { DomainError } from "../../src/shared/errors.js";
import {
	fixture as catalogFixture,
	confirm,
	details,
	setupTestLifecycle,
} from "../modules/anime/catalog/support/anime-catalog-fixture.js";
import { fixtureIdentities } from "../support/metadata-identities.js";

setupTestLifecycle();

const logger = pino({ enabled: false });
const reference = {
	provider: "fixture",
	mediaType: "anime",
	id: "作品/:1",
} as const;
const key = workKey(reference);
function tracking(): TrackingListSnapshot {
	return {
		provider: {
			key: "fixture",
			name: "Fixture",
			authorization: { kind: "credential", label: "Token", url: null },
			capabilities: {
				progress: "cumulative-episodes",
				...cloudTrackingCapabilities,
				maximumProgress: 2147483647,
				statuses: ["watching"],
			},
		},
		accountId: "account",
		generation: "generation",
		state: "connected",
		fetchedAt: 1,
		stale: false,
		refreshing: false,
		error: null,
		entries: [
			{
				id: "entry",
				mediaId: key,
				titles: ["Cached title"],
				format: "TV",
				year: 2026,
				episodeCount: 12,
				coverUrl: null,
				status: "watching",
				progress: 4,
				updatedAt: 1,
			},
		],
	};
}
function fixture() {
	const list = vi.fn(() => tracking());
	const get = vi.fn(async () => {
		throw new MetadataError({
			code: "unavailable",
			message: "Provider unavailable",
			retryAt: 100,
		});
	});
	const findLocalWork = vi.fn(async () => null);
	const getLocalWorkDetail = vi.fn();
	const identities = fixtureIdentities();
	const queries = new AnimeQueries(
		{ findLocalWork, getLocalWorkDetail },
		{ get },
		logger,
		identities,
	);
	return { queries, list, get, findLocalWork, getLocalWorkDetail, identities };
}
test("detail and lightweight status remain independent during a metadata outage", async () => {
	const f = fixture();
	const subscription = {
		subscription: null,
		candidates: [],
		total: 0,
		page: 1,
	};
	const discovery = { get: vi.fn(() => subscription) };
	const downloads = {
		summary: vi.fn(() => ({
			authorized: true,
			destination: "Anime [fixture-1]",
			items: [],
			total: 3,
			active: 2,
			attention: 1,
			managedCandidateIds: [],
			page: 1,
		})),
	};
	const app = createHttpApp({
		config: { host: "127.0.0.1", port: 80 },
		closeDependencies: async () => {},
		logger,
		registrations: [
			(app) =>
				registerAnimeDetailRoutes(
					app,
					{
						queries: f.queries,
						tracking: {
							assertCurrent: vi.fn(),
							requestRefreshIfStale: (snapshot) => snapshot.refreshing,
							readList: f.list,
						},
					},
					{ subscriptions: discovery, downloads },
					logger,
				),
		],
	});
	try {
		const response = await app.inject({
			method: "GET",
			headers: { host: "127.0.0.1" },
			url: `/api/anime/details/works/${encodeURIComponent(key)}`,
		});
		expect(response.statusCode).toBe(200);
		expect(response.headers["cache-control"]).toBe("private, no-cache");
		const revalidated = await app.inject({
			method: "GET",
			headers: { host: "127.0.0.1", "if-none-match": response.headers.etag },
			url: `/api/anime/details/works/${encodeURIComponent(key)}`,
		});
		expect(revalidated.statusCode).toBe(304);
		expect(revalidated.body).toBe("");
		expect(response.json()).toMatchObject({
			reference,
			displayTitle: key,
			local: null,
			metadata: null,
			metadataError: { code: "unavailable" },
		});
		expect(discovery.get).not.toHaveBeenCalled();
		expect(f.list).not.toHaveBeenCalled();
		expect(downloads.summary).not.toHaveBeenCalled();
		expect(response.json()).not.toHaveProperty("viewing");
		const project = f.identities.referenceForExternal(reference);
		const projectDetail = await app.inject({
			url: `/api/anime/details/metadata/${encodeURIComponent(project.id)}`,
			headers: { host: "127.0.0.1" },
		});
		expect(projectDetail.statusCode).toBe(200);
		expect(projectDetail.json()).toEqual(response.json());
		const status = await app.inject({
			url: `/api/anime/status/${encodeURIComponent(key)}`,
			headers: { host: "127.0.0.1" },
		});
		expect(status.statusCode).toBe(200);
		expect(status.headers["cache-control"]).toBe("no-store");
		expect(status.json()).toMatchObject({
			viewing: { entry: { progress: 4, titles: ["Cached title"] } },
			subscription: { subscription: null },
			downloads: { total: 3, active: 2, attention: 1 },
		});
		expect(status.json().downloads).not.toHaveProperty("items");
		expect(discovery.get).toHaveBeenCalledExactlyOnceWith(key, {
			includeDiagnostics: false,
		});
		const invalid = await app.inject({
			url: "/api/anime/status/malformed",
			headers: { host: "127.0.0.1" },
		});
		expect(invalid.statusCode).toBe(400);
		expect(downloads.summary).toHaveBeenCalledExactlyOnceWith(key);
		expect(f.getLocalWorkDetail).not.toHaveBeenCalled();
		expect(f.get).toHaveBeenCalledTimes(3);
	} finally {
		await app.close();
	}
});
test("the signed-out wall lists only confirmed works and both detail links read their metadata", async () => {
	const f = await catalogFixture();
	f.setData({ ...details(), bannerUrl: "https://s4.anilist.co/banner.png" });
	const { workId } = await confirm(f);
	const metadata = f.publicMetadata;
	const cachedOnly = await metadata.get(metadata.resolveReference("2"));
	const list = vi.fn(() => {
		throw new Error("Unexpected tracking read");
	});
	const library = new AnimeLibraryQueries({
		catalog: f.catalog,
		identities: metadata.identities,
		logger,
		lists: {
			assertCurrent: vi.fn(),
			requestRefreshIfStale: (snapshot) => snapshot.refreshing,
			readList: list,
			refreshList: vi.fn(),
		},
	});
	const wall = await library.list({ scope: "all", includeTracking: false });
	expect(wall.items.map((card) => card.localWorkId)).toEqual([workId]);
	expect(wall.items[0]).toMatchObject({
		displayTitle: "葬送のフリーレン",
		availableEpisodes: 1,
		viewing: null,
	});
	expect(list).not.toHaveBeenCalled();
	const queries = new AnimeQueries(
		f.catalog,
		metadata,
		logger,
		metadata.identities,
	);
	const local = await queries.detail({ localWorkId: workId });
	expect(local).toMatchObject({
		displayTitle: "葬送のフリーレン",
		metadata: { data: { description: "Original provider text" } },
		local: { work: { id: workId, availableEpisodes: 1 } },
	});
	expect(
		(await queries.detail({ key: workKey(local.reference) })).local?.work.id,
	).toBe(workId);
	expect(
		await queries.detail({
			metadataId: local.metadata?.data.reference.id ?? "",
		}),
	).toEqual(local);
	await expect(
		queries.detail({ key: workKey({ ...local.reference, id: "2" }) }),
	).resolves.toMatchObject({
		metadata: { snapshotId: cachedOnly.snapshotId },
		local: null,
	});
	const app = createHttpApp({
		config: { host: "127.0.0.1", port: 80 },
		closeDependencies: async () => {},
		logger,
		registrations: [
			(app) =>
				registerAnimeDetailRoutes(
					app,
					{
						queries,
						tracking: {
							assertCurrent: vi.fn(),
							requestRefreshIfStale: (snapshot) => snapshot.refreshing,
							readList: list,
						},
					},
					{ subscriptions: { get: vi.fn() } },
					logger,
				),
		],
	});
	try {
		const response = await app.inject({
			url: `/api/anime/details/local/${workId}`,
		});
		expect(response.statusCode).toBe(200);
		expect(response.json().local.bannerUrl).toMatch(
			new RegExp(
				`^/api/catalog/works/${workId}/artwork/banner\\?v=[0-9a-f]{16}$`,
			),
		);
	} finally {
		await app.close();
	}
});
test("remote detail remains usable without configured local roots and rejects malformed identities", async () => {
	const f = fixture();
	f.findLocalWork.mockRejectedValue(
		new DomainError("RESOURCE_ROOT_NOT_CONFIGURED", "No roots."),
	);
	expect((await f.queries.detail({ key })).local).toBeNull();
	await expect(f.queries.detail({ key: "malformed" })).rejects.toMatchObject({
		code: "INVALID_REQUEST",
	});
});

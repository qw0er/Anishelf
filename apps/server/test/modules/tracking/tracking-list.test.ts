import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { expect, test, vi } from "vitest";
import { ApplicationDatabase } from "../../../src/app/bootstrap/database.js";
import { createHttpApp } from "../../../src/app/bootstrap/http.js";
import { createTrackingImport } from "../../../src/app/workflows/tracking-import.js";
import { AniListListProvider } from "../../../src/integrations/anilist/list-provider.js";
import { aniListTracking } from "../../../src/integrations/anilist/provider-mapping.js";
import { AniListError } from "../../../src/integrations/anilist/public.js";
import type { AnimeCatalogApi } from "../../../src/modules/catalog/public.js";
import { MetadataAiringRanges } from "../../../src/modules/metadata/application/airing-ranges.js";
import { TrackingListReader } from "../../../src/modules/tracking/application/list-cache.js";
import { createTrackingModule } from "../../../src/modules/tracking/create.js";
import type {
	TrackingLease,
	TrackingListCache,
	TrackingListEntry,
	TrackingListSnapshot,
} from "../../../src/modules/tracking/domain/list.js";
import { TrackingProviderError } from "../../../src/modules/tracking/domain/list.js";
import type { TrackingStatus } from "../../../src/modules/tracking/domain/model.js";
import type { TrackingListStore } from "../../../src/modules/tracking/ports.js";
import { AnimeLibraryQueries } from "../../../src/queries/library/application/library.js";
import type { LocalIndex } from "../../../src/queries/library/domain/model.js";
import { registerAnimeLibraryRoutes } from "../../../src/queries/library/http/library.js";
import { registerScheduleRoutes } from "../../../src/queries/schedule/http.js";
import { ScheduleQueries } from "../../../src/queries/schedule/query.js";
import {
	AniListListsClient,
	createAniListTracking,
} from "../../support/anilist-fixture.js";
import { fixtureIdentities } from "../../support/metadata-identities.js";

const lease: TrackingLease = {
	accountId: "anilist:7",
	generation: "first",
	credential: "private-fixture-token",
	signal: new AbortController().signal,
};
const item = (mediaId = 1): TrackingListEntry => ({
	id: `anilist:${mediaId}`,
	mediaId: `anilist:anime:${mediaId}`,
	progress: 3,
	status: "watching",
	updatedAt: 100_000,
	titles: [`Title ${mediaId}`],
	titleVariants: [
		{ value: `Title ${mediaId}`, kind: "romaji", language: null },
	],
	format: "TV",
	year: 2025,
	episodeCount: 12,
	coverUrl: null,
});
const raw = (mediaId = 1) => ({
	id: mediaId,
	userId: 7,
	mediaId,
	progress: 3,
	status: "CURRENT",
	updatedAt: 100,
	media: {
		id: mediaId,
		type: "ANIME",
		title: { romaji: `Title ${mediaId}`, english: null, native: null },
		synonyms: [],
		format: "TV",
		startDate: { year: 2025 },
		seasonYear: null,
		episodes: 12,
		coverImage: { large: "https://evil.example/image" },
	},
});
const chunk = (entries: unknown[], hasNextChunk = false) => ({
	MediaListCollection: { hasNextChunk, lists: [{ entries }] },
});
const target = (number: number, ...versions: [string, string][]) => ({
	episodeId: `episode-${number}`,
	number: String(number),
	versions: versions.map(([fileId, sourceVersion]) => ({
		fileId,
		sourceVersion,
	})),
});

test("provider reads every chunk, deduplicates custom lists and strips unsafe covers", async () => {
	const request = vi
		.fn()
		.mockResolvedValueOnce(chunk([raw(), raw()], true))
		.mockResolvedValueOnce(chunk([raw(2)]));
	const entries = await new AniListListsClient({ request }).read(
		7,
		lease.credential,
		lease.signal,
	);
	expect(
		entries.map(({ title, ...entry }) => ({
			...entry,
			id: `anilist:${entry.id}`,
			mediaId: `anilist:anime:${entry.mediaId}`,
			status: "watching",
			updatedAt: entry.updatedAt * 1000,
			titleVariants: [
				{ value: title?.romaji ?? "", kind: "romaji", language: null },
			],
		})),
	).toEqual([item(), item(2)]);
	expect(request.mock.calls[1]?.[1]).toEqual({ userId: 7, chunk: 2 });
	expect(request.mock.calls[0]?.[2].token).toBe(lease.credential);
});
test.each([
	chunk([{ ...raw(), userId: 8 }]),
	chunk([{ ...raw(), mediaId: 2 }]),
	chunk([{ ...raw(), status: "UNKNOWN" }]),
	chunk([raw(), { ...raw(), progress: 5 }]),
	chunk([], true),
	{ MediaListCollection: null },
])(
	"provider rejects incomplete or inconsistent collections",
	async (response) => {
		await expect(
			new AniListListsClient({ request: async () => response }).read(
				7,
				lease.credential,
				lease.signal,
			),
		).rejects.toBeInstanceOf(AniListError);
	},
);
function readerFixture() {
	let now = 1000;
	const status: TrackingStatus = {
		provider: aniListTracking,
		generation: "first",
		account: { id: "anilist:7", name: "Fixture" },
		state: "connected",
		connectivity: "available",
		checkedAt: 0,
	};
	const cache = new Map<string, TrackingListCache>();
	const store: TrackingListStore = {
		read: (id) => cache.get(id),
		replace: (value) => {
			cache.set(value.accountId, value);
		},
	};
	const read = vi.fn(async () => [item()]);
	const reader = new TrackingListReader({
		store,
		now: () => now,
		provider: { read },
		access: {
			status: () => status,
			acquire: async () => ({
				...lease,
				accountId: status.account?.id ?? "",
				generation: status.generation,
			}),
			assertCurrent: (generation) => {
				if (generation !== status.generation)
					throw new Error("Account changed");
			},
			authorizationFailed: () => {
				status.state = "authorization-required";
			},
		},
	});
	return {
		reader,
		status,
		cache,
		read,
		advance: (ms = 15 * 60_000 + 1) => {
			now += ms;
		},
	};
}
test("refresh coalesces and retains the previous snapshot on failure and across restart", async () => {
	const f = readerFixture();
	await Promise.all([f.reader.refresh(), f.reader.refresh()]);
	expect(f.read).toHaveBeenCalledTimes(1);
	expect(f.reader.readSnapshot().entries).toEqual([item()]);
	f.advance();
	f.read.mockRejectedValueOnce(new TrackingProviderError("unavailable", null));
	const failed = await f.reader.refresh();
	expect(failed.entries).toEqual([item()]);
	expect(failed.stale).toBe(true);
	expect(failed.error?.code).toBe("unavailable");
	f.reader.readSnapshot();
	expect(f.read).toHaveBeenCalledTimes(2);
	await f.reader.close();
	const dir = await mkdtemp(join(tmpdir(), "anishelf-lists-"));
	try {
		const first = ApplicationDatabase.open(dir);
		const saved = f.cache.get("anilist:7");
		if (!saved) throw new Error("Expected saved snapshot");
		first.trackingLists.replace({ ...saved, invalidated: true });
		first.close();
		const second = ApplicationDatabase.open(dir);
		try {
			expect(second.trackingLists.read("anilist:7")).toEqual({
				...saved,
				entries: [
					{
						...item(),
						titles: [item().mediaId],
						format: null,
						year: null,
						episodeCount: null,
						coverUrl: null,
						titleVariants: undefined,
					},
				],
				invalidated: true,
			});
			expect(second.trackingLists.read("anilist:8")).toBeUndefined();
			second.trackingLists.replace({ ...saved, entries: [] });
			expect(second.trackingLists.read("anilist:7")?.entries).toEqual([]);
		} finally {
			second.close();
		}
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
test("only explicit admission starts stale synchronization at fifteen minutes", async () => {
	const f = readerFixture();
	try {
		await f.reader.refresh();
		f.advance(15 * 60_000 - 1);
		expect(f.reader.readSnapshot()).toMatchObject({
			stale: false,
			refreshing: false,
		});
		expect(f.read).toHaveBeenCalledTimes(1);
		f.advance(1);
		const stale = f.reader.readSnapshot();
		expect(stale.refreshing).toBe(false);
		expect(f.read).toHaveBeenCalledTimes(1);
		expect(f.reader.requestRefreshIfStale(stale)).toBe(true);
		expect(f.reader.readSnapshot()).toMatchObject({
			stale: true,
			refreshing: true,
			entries: [item()],
		});
		await vi.waitFor(() => expect(f.read).toHaveBeenCalledTimes(2));
	} finally {
		await f.reader.close();
	}
});
test("an in-flight response cannot publish into a changed account", async () => {
	const f = readerFixture();
	let resolve!: (entries: TrackingListEntry[]) => void;
	f.read.mockImplementationOnce(
		() =>
			new Promise((done) => {
				resolve = done;
			}),
	);
	const pending = f.reader.refresh("first");
	await vi.waitFor(() => expect(f.read).toHaveBeenCalled());
	f.status.generation = "second";
	f.status.account = { id: "anilist:8", name: "Other" };
	resolve([item()]);
	await expect(pending).rejects.toThrow("Account changed");
	expect(f.cache.size).toBe(0);
	expect(f.reader.readSnapshot().entries).toEqual([]);
	await f.reader.close();
});
test("authorization failure retains cached state and requires reconnect", async () => {
	const f = readerFixture();
	await f.reader.refresh();
	f.read.mockRejectedValueOnce(new TrackingProviderError("unauthorized", null));
	const snapshot = await f.reader.refresh();
	expect(snapshot.state).toBe("authorization-required");
	expect(snapshot.entries).toHaveLength(1);
	expect(snapshot.error).toEqual({ code: "unauthorized", retryAt: null });
	expect(f.reader.acquisitionSnapshot().refreshAllowed).toBe(false);
	expect(JSON.stringify(snapshot)).not.toContain(lease.credential);
	await f.reader.close();
});
function projection(
	titleDisplayPreference: () => import("../../../src/modules/metadata/public.js").TitleDisplayPreference = () =>
		"native",
	resume?: NonNullable<
		ConstructorParameters<typeof AnimeLibraryQueries>[0]["resume"]
	>,
) {
	const f = readerFixture();
	const snapshot: TrackingListSnapshot = {
		provider: aniListTracking,
		accountId: "anilist:7",
		generation: "first",
		state: "connected",
		fetchedAt: 1000,
		stale: false,
		refreshing: false,
		error: null,
		entries: [item(), item(2)],
	};
	const index: LocalIndex = {
		epoch: 1,
		items: [
			{
				id: "local",
				providerTitle: "Local title",
				searchTitles: [],
				format: "TV",
				year: 2025,
				episodeCount: 12,
				airedEpisodeCount: null,
				revision: 1,
				createdAt: 1,
				updatedAt: 2,
				reference: { id: "1" },
				available: true,
			},
		],
	};
	const cards = vi.fn<AnimeCatalogApi["cards"]>(async () => []);
	const app = new AnimeLibraryQueries({
		...(resume ? { resume } : {}),
		identities: fixtureIdentities("anilist"),
		titleDisplayPreference,
		catalog: { index: async () => index, cards },
		lists: {
			assertCurrent: vi.fn(),
			requestRefreshIfStale: (snapshot) => snapshot.refreshing,
			readList: () => snapshot,
			refreshList: async () => snapshot,
		},
		logger: pino({ enabled: false }),
	});
	return { app, snapshot, index, cards, f };
}
test("library merges only exact IDs, preserves local identity, and paginates after filters", async () => {
	const { app, cards, snapshot } = projection();
	const local = await app.list();
	expect(local.total).toBe(1);
	expect(local.items.map((entry) => entry.id)).toEqual(["local"]);
	expect(local.items[0]?.viewing?.progress).toBe(3);
	expect(cards).toHaveBeenLastCalledWith(["local"], 1);
	const all = await app.list({ scope: "all", perPage: 1 });
	expect(all.total).toBe(2);
	expect(all.hasNextPage).toBe(true);
	expect(
		(await app.list({ scope: "all", perPage: 1, page: 2 })).items,
	).toHaveLength(1);
	expect(
		(await app.list({ scope: "all", availability: "unavailable" })).items.map(
			(entry) => entry.id,
		),
	).toEqual(["anilist:anime:2"]);
	expect(
		(await app.list({ scope: "all", query: "Title 1" })).items[0]?.id,
	).toBe("local");
	snapshot.entries = [item(2)];
	expect((await app.list({ viewingStatus: "untracked" })).items[0]?.id).toBe(
		"local",
	);
	snapshot.fetchedAt = null;
	expect((await app.list({ viewingStatus: "untracked" })).items).toEqual([]);
});
test("library excludes unavailable catalog works from local scope and falls back to tracked cards in all scope", async () => {
	const { app, index } = projection();
	const first = index.items[0];
	expect(first).toBeDefined();
	if (first) index.items[0] = { ...first, available: false };
	expect((await app.list({ scope: "local" })).items).toEqual([]);
	const all = await app.list({ scope: "all" });
	expect(all.items.map((entry) => [entry.id, entry.localWorkId])).toEqual([
		["anilist:anime:1", null],
		["anilist:anime:2", null],
	]);
});
test("a cross-provider library card uses the same local progress for display and next playback", async () => {
	const { index, snapshot, cards } = projection();
	snapshot.entries = [{ ...item(), progress: 15 }];
	const indexed = index.items[0];
	if (!indexed) throw new Error("Missing local work");
	cards.mockResolvedValue([
		{
			...indexed,
			displayTitle: indexed.providerTitle,
			hasCover: false,
			coverVersion: null,
			metadataStale: false,
			availableEpisodes: 2,
			availableRegularEpisodes: 2,
			availableEpisodeTargets: [
				target(3, ["file-3", "v3"]),
				target(4, ["file-4", "v4"]),
			],
		},
	]);
	const library = new AnimeLibraryQueries({
		identities: fixtureIdentities("bangumi"),
		catalog: { index: async () => index, cards },
		lists: {
			assertCurrent: vi.fn(),
			requestRefreshIfStale: (snapshot) => snapshot.refreshing,
			readList: () => snapshot,
			refreshList: async () => snapshot,
		},
		bindings: {
			resolveSync: (sourceKey) => ({
				mode: "manual",
				sourceKey,
				targetProvider: "anilist",
				targetMediaId: "anilist:anime:1",
				targetTitle: null,
				episodeOffset: 12,
			}),
			warm: vi.fn(),
		},
		logger: pino({ enabled: false }),
	});

	const [card] = (await library.list()).items;
	expect(card).toMatchObject({
		viewing: { progress: 3 },
		availableUnwatchedEpisodes: 1,
		nextPlayback: { episodeNumber: "4" },
	});
});
test("library prioritizes only the last resumable work before pagination and respects filters and other sorts", async () => {
	const target = { fileId: "file-2", sourceVersion: "v2", positionMs: 72000 };
	const source = vi.fn<AnimeCatalogApi["source"]>(async () => ({
		sourceVersion: "v2",
		associations: [
			{
				workId: "second",
				episodeId: "ep-2",
				kind: "regular",
				number: "2",
				label: "Episode 2",
				workTitle: "Second",
			},
		],
	}));
	const { app, index } = projection(undefined, {
		latest: async () => target,
		source,
	});
	const first = index.items[0];
	if (!first) throw new Error("Missing local work");
	index.items.push({
		...first,
		id: "second",
		providerTitle: "Second",
		reference: { id: "2" },
	});
	const [promoted] = (await app.list({ perPage: 1 })).items;
	expect(promoted?.id).toBe("second");
	expect(promoted?.resumePlayback).toEqual({
		...target,
		episodeId: "ep-2",
		episodeLabel: "Episode 2",
		episodeNumber: "2",
	});
	expect((await app.list({ perPage: 1, page: 2 })).items[0]?.id).toBe("local");
	const sorted = await app.list({ sort: "title" });
	expect(sorted.items.map((card) => card.id)).toEqual(["local", "second"]);
	expect(sorted.items[1]?.resumePlayback?.fileId).toBe("file-2");
	const searched = await app.list({ query: "Local title" });
	expect(searched.items).toHaveLength(1);
	expect(searched.items[0]?.resumePlayback).toBeUndefined();
	source.mockResolvedValueOnce({ sourceVersion: "replaced", associations: [] });
	expect((await app.list({ perPage: 1 })).items[0]?.id).toBe("local");
});
test("remote lists can be browsed without a local catalog", async () => {
	const { snapshot } = projection();
	const app = new AnimeLibraryQueries({
		identities: fixtureIdentities("anilist"),
		catalog: undefined,
		lists: {
			assertCurrent: vi.fn(),
			requestRefreshIfStale: (snapshot) => snapshot.refreshing,
			readList: () => snapshot,
			refreshList: async () => snapshot,
		},
		logger: pino({ enabled: false }),
	});
	expect((await app.list()).items).toEqual([]);
	const result = await app.list({ scope: "all", viewingStatus: "watching" });
	expect(result.localState).toBe("unavailable");
	expect(result.items).toHaveLength(2);
	expect(result.items.every((entry) => entry.localWorkId === null)).toBe(true);
	expect(result.items.every((entry) => entry.nextPlayback === null)).toBe(true);
});

test("a later chunk failure prevents publishing a partial list; an empty complete list clears it", async () => {
	const f = readerFixture();
	await f.reader.refresh();
	f.advance();
	const request = vi
		.fn()
		.mockResolvedValueOnce(chunk([raw(2)], true))
		.mockRejectedValueOnce(new Error("private-provider-sentinel"));
	const provider = new AniListListsClient({ request });
	f.read.mockImplementationOnce(() =>
		new AniListListProvider(provider).read(lease, lease.signal),
	);
	const failed = await f.reader.refresh();
	expect(failed.entries).toEqual([item()]);
	f.read.mockResolvedValueOnce([]);
	const empty = await f.reader.refresh();
	expect(empty.entries).toEqual([]);
	expect(empty.stale).toBe(false);
	expect(empty.error).toBeNull();
	await f.reader.close();
});
test("list logs contain outcomes and counts but no credentials, titles or provider errors", async () => {
	const f = readerFixture();
	let logs = "";
	const logger = pino(
		{ level: "trace" },
		{
			write: (line: string) => {
				logs += line;
			},
		},
	);
	const reader = new TrackingListReader({
		store: { read: () => undefined, replace: () => {} },
		provider: {
			read: vi
				.fn()
				.mockResolvedValueOnce([item()])
				.mockRejectedValueOnce(new Error("private-provider-sentinel")),
		},
		access: {
			status: () => f.status,
			acquire: async () => lease,
			assertCurrent: () => {},
			authorizationFailed: () => {},
		},
		logger,
	});
	await reader.refresh();
	await reader.refresh();
	await reader.close();
	await f.reader.close();
	expect(logs).toContain("tracking.list_refresh_completed");
	expect(logs).toContain("tracking.list_refresh_failed");
	expect(logs).toContain('"retainedCache":false');
	for (const secret of [
		lease.credential,
		"Title 1",
		"private-provider-sentinel",
	])
		expect(logs).not.toContain(secret);
});

test("unified Library HTTP validates filters and serializes merged cards", async () => {
	const { app: library } = projection();
	const http = createHttpApp({
		config: { host: "127.0.0.1", port: 3000 },
		logger: pino({ enabled: false }),
		registrations: [(app) => registerAnimeLibraryRoutes(app, library)],
		closeDependencies: async () => {},
	});
	try {
		const response = await http.inject({
			url: "/api/anime/library?scope=all&viewingStatus=watching&perPage=1",
			headers: { host: "127.0.0.1:3000" },
		});
		expect(response.statusCode).toBe(200);
		expect(response.json().total).toBe(2);
		expect(response.json().hasNextPage).toBe(true);
		expect(response.json().items[0].viewing.progress).toBe(3);
		expect(response.json().items[0]).toHaveProperty("coverUrl");
		expect(response.json().items[0]).not.toHaveProperty("remoteCoverUrl");
		const local = await http.inject({
			url: "/api/anime/library?scope=all&includeTracking=false&viewingStatus=planned",
			headers: { host: "127.0.0.1:3000" },
		});
		expect(local.statusCode).toBe(200);
		expect(local.json().tracking).toBeNull();
		expect(local.json().total).toBe(1);
		expect(local.json().items).toHaveLength(1);
		expect(local.json().items[0]).toMatchObject({
			id: "local",
			displayTitle: "Local title",
			viewing: null,
			viewingAvailability: "unknown",
			nextPlayback: null,
		});
		for (const sort of ["updated", "unwatched", "title", "recent"])
			expect(
				(
					await http.inject({
						url: `/api/anime/library?sort=${sort}`,
						headers: { host: "127.0.0.1:3000" },
					})
				).statusCode,
			).toBe(200);
		for (const query of [
			"sort=bad",
			"scope=bad",
			"viewingStatus=bad",
			"perPage=51",
			"generation=bad",
			"includeTracking=bad",
		])
			expect(
				(
					await http.inject({
						url: `/api/anime/library?${query}`,
						headers: { host: "127.0.0.1:3000" },
					})
				).statusCode,
			).toBe(400);
	} finally {
		await http.close();
	}
});

test("tracked library cards use cached artwork when warm and the provider URL when cold", async () => {
	const { app: library } = projection();
	const remote =
		"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/frieren.png";
	const reference = {
		provider: "anilist",
		mediaType: "anime" as const,
		id: "1",
	};
	const api = {
		list: async (query?: Parameters<AnimeLibraryQueries["list"]>[0]) => {
			const result = await library.list(query);
			return {
				...result,
				items: result.items.map((card) => ({
					...card,
					localWorkId: null,
					hasCover: false,
					coverVersion: null,
					remoteCoverUrl: remote,
					reference,
				})),
			};
		},
	} as unknown as AnimeLibraryQueries;
	const artworkId = "a".repeat(64);
	const coverUrl = async (resolver?: {
		cachedArtworkId(): Promise<string | null>;
	}) => {
		const http = createHttpApp({
			config: { host: "127.0.0.1", port: 3000 },
			logger: pino({ enabled: false }),
			registrations: [(app) => registerAnimeLibraryRoutes(app, api, resolver)],
			closeDependencies: async () => {},
		});
		try {
			const response = await http.inject({
				url: "/api/anime/library?scope=all",
				headers: { host: "127.0.0.1:3000" },
			});
			expect(response.statusCode).toBe(200);
			return response.json().items[0].coverUrl;
		} finally {
			await http.close();
		}
	};
	expect(await coverUrl()).toBe(remote);
	expect(await coverUrl({ cachedArtworkId: async () => artworkId })).toBe(
		`/api/metadata/artwork/${artworkId}`,
	);
	expect(
		await coverUrl({
			cachedArtworkId: async () => {
				throw new Error("cache unavailable");
			},
		}),
	).toBe(remote);
});

test("assembled Tracking facade uses protocol adapters, preserves cache on malformed reads and maps expired authorization", async () => {
	const dir = await mkdtemp(join(tmpdir(), "anishelf-tracking-boundary-"));
	const database = ApplicationDatabase.openMemory();
	let mode = "success";
	const module = await createTrackingModule({
		dataDir: dir,
		store: database.tracking,
		listStore: database.trackingLists,
		descriptions: createTrackingImport(
			database.metadata.summaries,
			pino({ enabled: false }),
		),
		operationStore: database.trackingOperations,
		providers: [
			createAniListTracking({
				request: async (query) => {
					if (query.includes("Viewer"))
						return { Viewer: { id: 7, name: "Fixture" } };
					if (mode === "unauthorized")
						throw new AniListError({
							code: "unauthorized",
							message: "private-provider-sentinel",
							retryAt: null,
						});
					return mode === "malformed"
						? { MediaListCollection: null }
						: chunk([raw()]);
				},
			}),
		],
	});
	try {
		const preview = await module.preview(
			"fixture-session",
			"private-token-sentinel",
		);
		await module.confirm(
			"fixture-session",
			preview.candidateId,
			preview.generation,
		);
		const generation = module.status().generation;
		expect((await module.refreshList(generation)).entries).toEqual([item()]);
		const before = module.acquisitionSnapshot();
		expect(before.complete).toBe(true);
		const summaries = database.metadata.summaries;
		const missing = vi.spyOn(summaries, "readMany").mockReturnValue(new Map());
		const confirmed = module.readSnapshot(generation);
		expect(missing).not.toHaveBeenCalled();
		const fallback = module.readList(generation);
		expect(fallback).toEqual(confirmed);
		expect(fallback.entries).toMatchObject([
			{
				mediaId: item().mediaId,
				status: "watching",
				progress: 3,
				titles: [item().mediaId],
			},
		]);
		expect(module.acquisitionSnapshot()).toMatchObject({
			revision: before.revision,
			complete: true,
			entries: [{ workKey: item().mediaId, status: "watching", progress: 3 }],
		});
		const write = vi.spyOn(summaries, "ingest").mockImplementationOnce(() => {
			throw new Error("Cache unavailable");
		});
		const published = await module.refreshList(generation);
		expect(write).toHaveBeenCalledOnce();
		expect(published.error).toBeNull();
		expect(published.entries).toEqual(fallback.entries);
		write.mockRestore();
		missing.mockRestore();
		mode = "malformed";
		const failed = await module.refreshList(generation);
		expect(failed.error?.code).toBe("invalid-response");
		expect(failed.entries).toEqual([item()]);
		mode = "unauthorized";
		const expired = await module.refreshList(generation);
		expect(expired.state).toBe("authorization-required");
		expect(expired.error?.code).toBe("unauthorized");
		expect(expired.entries).toEqual([item()]);
		expect(JSON.stringify(expired)).not.toContain("private-token-sentinel");
		await module.disconnect(generation);
		expect(module.readSnapshot().entries).toEqual([]);
	} finally {
		await module.close();
		database.close();
		await rm(dir, { recursive: true, force: true });
	}
});

test("confirmed writes fence an older in-flight full-list refresh", async () => {
	const f = readerFixture();
	await f.reader.refresh();
	let finish: ((value: TrackingListEntry[]) => void) | undefined;
	f.read.mockImplementationOnce(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	const refresh = f.reader.refresh();
	await vi.waitFor(() => expect(finish).toBeDefined());
	f.reader.confirmed("anilist:7", "anilist:anime:1", {
		id: "anilist:10",
		progress: 8,
		status: "paused",
		updatedAt: 2000,
	});
	finish?.([item()]);
	await refresh;
	expect(f.reader.readSnapshot().entries[0]?.progress).toBe(8);
	expect(f.reader.readSnapshot().fetchedAt).toBe(1000);
	expect(f.reader.readSnapshot().stale).toBe(true);
	await f.reader.close();
});

test.each(["watching", "rewatching"] as const)(
	"%s available-unwatched counts use actual episode numbers rather than availability minus progress",
	async (status) => {
		const f = projection();
		f.snapshot.entries = [{ ...item(), status }];
		const indexed = f.index.items[0];
		if (!indexed) throw new Error("Missing local work");
		f.cards.mockResolvedValue([
			{
				...indexed,
				displayTitle: indexed.providerTitle,
				hasCover: false,
				coverVersion: null,
				metadataStale: false,
				availableEpisodes: 4,
				availableRegularEpisodes: 3,
				availableEpisodeTargets: [
					target(1, ["file-1", "v1"]),
					target(4, ["file-4", "v4"]),
					target(7, ["file-7", "v7"]),
				],
			},
		]);
		const [card] = (await f.app.list()).items;
		expect(card?.availableUnwatchedEpisodes).toBe(2);
		expect(card?.nextPlayback).toEqual({
			episodeId: "episode-4",
			episodeNumber: "4",
			versionCount: 1,
			fileId: "file-4",
			sourceVersion: "v4",
		});
		f.snapshot.entries = [];
		const [untracked] = (await f.app.list()).items;
		expect(untracked?.availableUnwatchedEpisodes).toBeNull();
		expect(untracked?.nextPlayback).toBeNull();
	},
);

test.each(["watching", "rewatching"] as const)(
	"%s next playback points at the first available unwatched episode and leaves multi-version choice to the detail page",
	async (status) => {
		const f = projection();
		f.snapshot.entries = [{ ...item(), status }];
		const indexed = f.index.items[0];
		if (!indexed) throw new Error("Missing local work");
		f.cards.mockResolvedValue([
			{
				...indexed,
				displayTitle: indexed.providerTitle,
				hasCover: false,
				coverVersion: null,
				metadataStale: false,
				availableEpisodes: 3,
				availableRegularEpisodes: 3,
				availableEpisodeTargets: [
					target(1, ["file-1", "v1"]),
					target(4, ["file-4a", "v4a"], ["file-4b", "v4b"]),
					target(8, ["file-8", "v8"]),
				],
			},
		]);
		const [card] = (await f.app.list()).items;
		expect(card?.nextPlayback).toEqual({
			episodeId: "episode-4",
			episodeNumber: "4",
			versionCount: 2,
			fileId: null,
			sourceVersion: null,
		});
		f.snapshot.entries = [{ ...item(), progress: 8 }];
		const [caughtUp] = (await f.app.list()).items;
		expect(caughtUp?.nextPlayback).toBeNull();
		expect(caughtUp?.availableUnwatchedEpisodes).toBe(0);
	},
);

test("unwatched sorting uses all available episode mappings before pagination and batches card reads", async () => {
	const f = projection();
	const base = f.index.items[0];
	if (!base) throw new Error("Missing local work");
	f.index.items = Array.from({ length: 54 }, (_, i) => ({
		...base,
		id: `work-${i}`,
		providerTitle: `Title ${i}`,
		reference: { ...base.reference, id: String(i + 1) },
	}));
	f.snapshot.entries = f.index.items.map((_, i) => item(i + 1));
	f.cards.mockImplementation(async (ids) =>
		f.index.items
			.filter((work) => ids.includes(work.id))
			.map((work) => ({
				...work,
				displayTitle: work.providerTitle,
				hasCover: false,
				coverVersion: null,
				metadataStale: false,
				availableEpisodes: 2,
				availableRegularEpisodes: 2,
				availableEpisodeTargets: [
					target(1, ["file-1", "v1"]),
					target(work.id === "work-53" || work.id === "work-52" ? 7 : 3, [
						`file-${work.id}`,
						`v-${work.id}`,
					]),
				],
			})),
	);
	const first = await f.app.list({ perPage: 1 });
	expect(first.items[0]?.id).toBe("work-52");
	expect(first.items[0]?.availableUnwatchedEpisodes).toBe(1);
	expect(first.hasNextPage).toBe(true);
	expect(f.cards.mock.calls.map(([ids]) => ids.length)).toEqual([50, 4]);
	expect(
		(await f.app.list({ sort: "unwatched", perPage: 1, page: 2 })).items[0]?.id,
	).toBe("work-53");
	f.snapshot.entries = [];
	expect((await f.app.list({ perPage: 1 })).items[0]?.id).toBe("work-0");
});

test("recent addition and work update sorts use distinct timestamps and retain remote-only works", async () => {
	const f = projection();
	const base = f.index.items[0];
	if (!base) throw new Error("Missing local work");
	f.index.items = [
		{ ...base, id: "older", createdAt: 10, updatedAt: 300_000 },
		{
			...base,
			id: "newer",
			reference: { ...base.reference, id: "3" },
			createdAt: 20,
			updatedAt: 30,
		},
	];
	expect(
		(await f.app.list({ sort: "recent" })).items.map((work) => work.id),
	).toEqual(["newer", "older"]);
	expect(
		(await f.app.list({ sort: "updated" })).items.map((work) => work.id),
	).toEqual(["older", "newer"]);
	expect(
		(await f.app.list({ scope: "all", sort: "updated" })).items.map(
			(work) => work.id,
		),
	).toEqual(["older", "anilist:anime:2", "newer"]);
	expect(
		(await f.app.list({ scope: "all" })).items.at(-1)
			?.availableUnwatchedEpisodes ?? null,
	).toBeNull();
});

test("acquisition reads only complete fresh confirmed snapshots with explicit content revisions", async () => {
	const f = readerFixture();
	try {
		expect(f.reader.acquisitionSnapshot()).toMatchObject({
			complete: false,
			fresh: false,
			revision: null,
		});
		await f.reader.refresh();
		const first = f.reader.acquisitionSnapshot();
		expect(first).toMatchObject({
			complete: true,
			fresh: true,
			accountId: "anilist:7",
			entries: [
				{ workKey: "anilist:anime:1", status: "watching", progress: 3 },
			],
		});
		expect(first.revision).toMatch(/^[a-f0-9]{64}$/);
		expect(f.reader.acquisitionSnapshot().revision).toBe(first.revision);
		f.reader.confirmed("anilist:7", "anilist:anime:1", {
			id: "anilist:1",
			status: "paused",
			progress: 3,
			updatedAt: 200000,
		});
		expect(f.reader.acquisitionSnapshot()).toMatchObject({
			complete: false,
			fresh: false,
			revision: null,
		});
		await f.reader.refresh();
		f.advance(15 * 60_000 - 1);
		expect(f.reader.readSnapshot().stale).toBe(false);
		expect(f.reader.acquisitionSnapshot().fresh).toBe(true);
		f.advance(1);
		expect(f.reader.acquisitionSnapshot()).toMatchObject({
			complete: true,
			fresh: false,
		});
		expect(JSON.stringify(first)).not.toContain(lease.credential);
	} finally {
		await f.reader.close();
	}
});

test("Watching aggregates both active statuses while Rewatching stays exact across local and remote cards", async () => {
	const { app, snapshot } = projection();
	snapshot.entries = [
		{ ...item(1), status: "rewatching" },
		item(2),
		{ ...item(3), status: "rewatching" },
		{ ...item(4), status: "completed" },
	];
	const local = await app.list({ viewingStatus: "watching" });
	expect(local.items.map((card) => card.id)).toEqual(["local"]);
	expect(local.items[0]?.viewing).toMatchObject({
		status: "rewatching",
		progress: 3,
	});
	const active = await app.list({
		scope: "all",
		viewingStatus: "watching",
		sort: "title",
	});
	expect(active.items.map((card) => card.id)).toEqual([
		"local",
		"anilist:anime:2",
		"anilist:anime:3",
	]);
	const repeating = await app.list({
		scope: "all",
		viewingStatus: "rewatching",
		sort: "title",
	});
	expect(repeating.items.map((card) => card.id)).toEqual([
		"local",
		"anilist:anime:3",
	]);
	expect(
		repeating.items.every((card) => card.viewing?.status === "rewatching"),
	).toBe(true);
	expect(
		(await app.list({ scope: "all", viewingStatus: "completed" })).items.map(
			(card) => card.id,
		),
	).toEqual(["anilist:anime:4"]);
});

test("library uses the current preference for local and Tracking-only cached titles", async () => {
	let preference: import("../../../src/modules/metadata/public.js").TitleDisplayPreference =
		"native";
	const { app, snapshot, index } = projection(() => preference);
	const titles: import("../../../src/modules/metadata/public.js").MetadataTitle[] =
		[
			{ value: "Original", language: null, kind: "native" },
			{ value: "中文", language: "zh-Hans", kind: "alias" },
			{ value: "English", language: "en", kind: "english" },
			{ value: "Romaji", language: null, kind: "romaji" },
		];
	for (const item of index.items) item.titleVariants = titles;
	for (const entry of snapshot.entries) entry.titleVariants = titles;
	for (const [selected, expected] of [
		["native", "Original"],
		["chinese", "中文"],
		["english", "English"],
		["romaji", "Romaji"],
	] as const) {
		preference = selected;
		const result = await app.list({ scope: "all" });
		expect(result.items).toHaveLength(2);
		expect(result.items.every((item) => item.displayTitle === expected)).toBe(
			true,
		);
	}
	expect(titles[0]?.value).toBe("Original");
});

test("Tracking-only posters read supplemental Chinese titles from the current project cache", async () => {
	const database = ApplicationDatabase.openMemory();
	try {
		const { snapshot } = projection();
		const descriptions = createTrackingImport(
			database.metadata.summaries,
			pino({ enabled: false }),
		);
		descriptions.ingest([item(), item(2)], 1000);
		database.trackingLists.replace({
			accountId: "anilist:7",
			fetchedAt: 1000,
			entries: [item(), item(2)],
		});
		const projectId = database.identity.identify({
			provider: "anilist",
			mediaType: "anime",
			id: "1",
		});
		const list = () => ({
			...snapshot,
			entries: descriptions.project(
				database.trackingLists.read("anilist:7")?.entries ?? [],
				false,
			),
		});
		const app = new AnimeLibraryQueries({
			catalog: undefined,
			titles: {
				cached: (references) => database.metadata.titles(references),
				request: () => false,
			},
			lists: {
				assertCurrent: vi.fn(),
				requestRefreshIfStale: (snapshot) => snapshot.refreshing,
				readList: list,
				refreshList: async () => list(),
			},
			logger: pino({ enabled: false }),
			titleDisplayPreference: () => "chinese",
		});
		expect(
			(await app.list({ scope: "all" })).items.find(
				(card) => card.reference.id === "1",
			)?.displayTitle,
		).toBe("Title 1");
		// A detail read has cached a verified name; there is still no local Catalog work.
		database.metadata.save({
			id: "project:titles",
			key: "project:titles",
			kind: "detail",
			fetchedAt: 2000,
			expiresAt: 10000,
			accessedAt: 2000,
			failure: null,
			data: {
				project: {
					data: {
						reference: { id: projectId },
						titles: [
							{ value: "Title 1", kind: "romaji", language: null },
							{ value: "僵尸搜寻中", kind: "alias", language: "zh-Hans" },
						],
						format: "TV",
						year: 2025,
						episodeCount: 12,
						status: null,
						nextAiringEpisode: null,
					},
				},
				sourceIds: [],
				artwork: {},
			},
		});
		const result = await app.list({ scope: "all" });
		expect(
			result.items.find((card) => card.reference.id === "1")?.displayTitle,
		).toBe("僵尸搜寻中");
		expect(
			result.items.find((card) => card.reference.id === "2")?.displayTitle,
		).toBe("Title 2");
		expect(list().entries[0]?.titles).toEqual(["Title 1"]);
		expect(result.items.every((card) => card.localWorkId === null)).toBe(true);
	} finally {
		database.close();
	}
});

function scheduleQuery(start: number) {
	const end = new Date(start);
	end.setDate(end.getDate() + 14);
	return {
		scheduleStart: String(start),
		scheduleEnd: String(end.getTime()),
		timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
		generation: "first",
	};
}
test("schedule projects the batched next broadcast and matches the exact local episode", async () => {
	const entry = raw();
	const request = vi.fn().mockResolvedValue(
		chunk([
			{
				...entry,
				media: {
					...entry.media,
					nextAiringEpisode: {
						episode: 7,
						airingAt: Math.floor(Date.now() / 1000),
					},
				},
			},
		]),
	);
	const provider = new AniListListProvider(new AniListListsClient({ request }));
	const f = projection();
	f.snapshot.entries = await provider.read(lease, lease.signal);
	expect(request.mock.calls[0]?.[0]).toContain("nextAiringEpisode");
	const indexed = f.index.items[0];
	if (!indexed) throw new Error("Missing work");
	f.cards.mockResolvedValue([
		{
			...indexed,
			displayTitle: indexed.providerTitle,
			hasCover: false,
			coverVersion: null,
			metadataStale: false,
			availableEpisodes: 2,
			availableRegularEpisodes: 2,
			availableEpisodeTargets: [
				target(4, ["file4", "v4"]),
				target(7, ["file7", "v7"]),
			],
		},
	]);
	const assertRevision = vi.fn();
	const schedule = new ScheduleQueries({
		assertRevision,
		catalog: { index: async () => f.index, cards: f.cards },
		identities: fixtureIdentities("anilist"),
		logger: pino({ enabled: false }),
		lists: {
			readList: () => f.snapshot,
			assertCurrent: vi.fn(),
			requestRefreshIfStale: () => false,
			refreshList: async () => f.snapshot,
		},
	});
	const result = await schedule.read(
		scheduleQuery(new Date().setHours(0, 0, 0, 0)),
	);
	expect(result.rows[0]).toMatchObject({
		episode: 7,
		fetchedAt: 1000,
		nextPlayback: { fileId: "file7" },
	});
	expect(assertRevision).toHaveBeenCalledWith(f.index.epoch);
	assertRevision.mockImplementationOnce(() => {
		throw new Error("root changed");
	});
	await expect(
		schedule.read(scheduleQuery(new Date().setHours(0, 0, 0, 0))),
	).rejects.toThrow("root changed");
	expect((await f.app.list()).items[0]?.nextPlayback?.fileId).toBe("file4");
});

test("two-week schedule shares one batch across reads, maps playback and retains the last good batch", async () => {
	const { snapshot, index, cards } = projection();
	const start = new Date().setHours(0, 0, 0, 0);
	const query = scheduleQuery(start);
	const end = Number(query.scheduleEnd);
	snapshot.entries = [
		{
			...item(),
			nextAiringEpisode: { episode: 4, airingAt: start + 86400000 },
		},
		{ ...item(2), status: "rewatching" },
		{ ...item(3), status: "paused" },
	];
	const work = index.items[0];
	if (!work) throw new Error("Missing work");
	cards.mockResolvedValue([
		{
			...work,
			displayTitle: work.providerTitle,
			hasCover: false,
			coverVersion: null,
			metadataStale: false,
			availableEpisodes: 1,
			availableRegularEpisodes: 1,
			availableEpisodeTargets: [target(5, ["file5", "v5"])],
		},
	]);
	const batch = vi
		.fn()
		.mockResolvedValueOnce([
			{ mediaId: item().mediaId, episode: 4, airingAt: start + 86400000 },
			{ mediaId: item().mediaId, episode: 5, airingAt: start + 8 * 86400000 },
		])
		.mockRejectedValueOnce(new Error("offline"));
	const app = new ScheduleQueries({
		assertRevision: vi.fn(),
		catalog: { index: async () => index, cards },
		identities: fixtureIdentities("anilist"),
		logger: pino({ enabled: false }),
		lists: {
			assertCurrent: vi.fn(),
			requestRefreshIfStale: (snapshot) => snapshot.refreshing,
			readList: () => snapshot,
			refreshList: async () => snapshot,
		},
		airing: new MetadataAiringRanges(
			new Map([
				[
					"anilist",
					async (ids, window, page) => ({
						items: await batch("anilist", ids, window.start, window.end),
						page,
						hasNextPage: false,
					}),
				],
			]),
		),
	});
	const initial = await app.read(query);
	expect(initial.scheduleRefreshing).toBe(true);
	expect(initial.rows[0]?.episode).toBe(4);
	await app.read(query);
	const full = await app.read(query);
	expect(batch).toHaveBeenCalledTimes(1);
	expect(batch).toHaveBeenCalledWith(
		"anilist",
		[item().mediaId, item(2).mediaId],
		start,
		end,
	);
	expect(full.rows).toMatchObject([
		{ episode: 4, nextPlayback: null },
		{ episode: 5, nextPlayback: { fileId: "file5" } },
	]);
	snapshot.fetchedAt = 2000;
	expect((await app.read(query)).scheduleRefreshing).toBe(true);
	const failed = await app.read(query);
	expect(failed.scheduleFailed).toBe(true);
	expect(failed.rows).toEqual(full.rows);
	expect(batch).toHaveBeenCalledTimes(2);
	await expect(
		app.read({ ...query, scheduleEnd: String(end + 86400000) }),
	).rejects.toThrow("Invalid schedule window");
});

test("300 active works share one schedule batch across cold and warm reads", async () => {
	const { snapshot } = projection();
	snapshot.entries = Array.from({ length: 300 }, (_, i) => item(i + 1));
	const start = new Date().setHours(0, 0, 0, 0);
	snapshot.generation = "00000000-0000-4000-8000-000000000001";
	const batch = vi
		.fn()
		.mockResolvedValue([
			{ mediaId: item().mediaId, episode: 5, airingAt: start + 86400000 },
		]);
	const app = new ScheduleQueries({
		assertRevision: vi.fn(),
		catalog: undefined,
		identities: fixtureIdentities("anilist"),
		logger: pino({ enabled: false }),
		lists: {
			assertCurrent: vi.fn(),
			requestRefreshIfStale: (snapshot) => snapshot.refreshing,
			readList: () => snapshot,
			refreshList: async () => snapshot,
		},
		airing: new MetadataAiringRanges(
			new Map([
				[
					"anilist",
					async (ids, window, page) => ({
						items: await batch("anilist", ids, window.start, window.end),
						page,
						hasNextPage: false,
					}),
				],
			]),
		),
	});
	const http = createHttpApp({
		config: { host: "127.0.0.1", port: 3000 },
		logger: pino({ enabled: false }),
		registrations: [(server) => registerScheduleRoutes(server, app)],
		closeDependencies: async () => {},
	});
	const headers = { host: "127.0.0.1:3000" };
	const params = new URLSearchParams({
		...scheduleQuery(start),
		generation: snapshot.generation,
	});
	try {
		for (const pass of ["cold", "warm"]) {
			const began = performance.now();
			const response = await http.inject({
				url: `/api/anime/schedule?${params}`,
				headers,
			});
			expect(response.statusCode, response.body).toBe(200);
			const result = response.json();
			if (pass === "warm") {
				expect(result.rows).toHaveLength(1);
				expect(result.works[result.rows[0].workKey].localWorkId).toBeNull();
			}
			const count = result.activeCount;
			if (pass === "warm") expect(result.scheduleRefreshing).toBeFalsy();
			if (process.env.ANISHELF_REPORT_BASELINE)
				console.info({ pass, durationMs: performance.now() - began });
			expect(count).toBe(300);
			expect(batch).toHaveBeenCalledTimes(1);
			expect(batch.mock.calls[0]?.[1]).toHaveLength(300);
		}
		const response = await http.inject({
			method: "POST",
			url: `/api/anime/schedule/refresh?${params}`,
			headers: { ...headers, origin: "http://127.0.0.1:3000" },
		});
		expect(response.statusCode, response.body).toBe(200);
		expect(batch).toHaveBeenCalledTimes(2);
	} finally {
		await http.close();
	}
});

test.each([
	["2026-03-02T05:00:00Z", 335],
	["2026-10-26T04:00:00Z", 337],
] as const)(
	"schedule accepts client midnight across DST starting %s",
	async (iso, hours) => {
		const start = Date.parse(iso);
		const { snapshot } = projection();
		snapshot.entries = [
			{ ...item(), nextAiringEpisode: { episode: 25, airingAt: start } },
		];
		const query = {
			timeZone: "America/New_York",
			generation: snapshot.generation,
			scheduleStart: String(start),
			scheduleEnd: String(start + hours * 3600000),
		};
		const { index, cards } = projection();
		const schedule = new ScheduleQueries({
			assertRevision: vi.fn(),
			catalog: { index: async () => index, cards },
			identities: fixtureIdentities("bangumi"),
			bindings: {
				resolveMany: (keys) =>
					new Map(
						keys.map((key) => [
							key,
							{
								mode: "manual",
								sourceKey: key,
								targetProvider: "anilist",
								targetMediaId: item().mediaId,
								targetTitle: null,
								episodeOffset: 24,
							},
						]),
					),
			},
			logger: pino({ enabled: false }),
			lists: {
				assertCurrent: vi.fn(),
				requestRefreshIfStale: () => false,
				readList: () => snapshot,
				refreshList: async () => snapshot,
			},
		});
		vi.useFakeTimers({ toFake: ["Date"] });
		try {
			vi.setSystemTime(start + 3600000);
			const result = await schedule.read(query);
			expect(result.rows).toMatchObject([
				{ episode: 1, sourceEpisode: 25, airingAt: start, nextPlayback: null },
			]);
			await expect(
				schedule.read({ ...query, scheduleEnd: String(start + 336 * 3600000) }),
			).rejects.toThrow("Invalid schedule window");
		} finally {
			vi.useRealTimers();
		}
	},
);

test("shutdown drains a replaced credential's late import even after its successor completes", async () => {
	const f = readerFixture();
	const prior = Promise.withResolvers<TrackingListEntry[]>();
	f.read.mockImplementationOnce(() => prior.promise);
	const stale = f.reader.refresh("first").catch((error: unknown) => error);
	await vi.waitFor(() => expect(f.read).toHaveBeenCalledTimes(1));
	f.status.generation = "second";
	await f.reader.refresh("second");
	const closed = vi.fn();
	const closing = f.reader.close().then(closed);
	await new Promise((resolve) => setImmediate(resolve));
	expect(closed).not.toHaveBeenCalled();
	prior.resolve([item(2)]);
	await Promise.all([closing, stale]);
	expect(f.cache.get("anilist:7")?.entries).toEqual([item()]);
	expect(closed).toHaveBeenCalledTimes(1);
});

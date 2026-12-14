import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { expect, test, vi } from "vitest";
import { ApplicationDatabase } from "../../../../src/app/bootstrap/database.js";
import { verificationSource } from "../../../../src/modules/anime/external-works/metadata/application/verification-source.js";
import { createMetadataModule } from "../../../../src/modules/anime/external-works/metadata/create.js";
import type { CachedMetadata } from "../../../../src/modules/anime/external-works/metadata/domain/model.js";
import type {
	ProviderCapabilities,
	WorkDetails,
} from "../../../../src/modules/anime/external-works/metadata/domain/source-model.js";
import type {
	MetadataProvider,
	SourceMetadataApi,
} from "../../../../src/modules/anime/external-works/metadata/ports.js";
import { WorkCorrespondenceService } from "../../../../src/modules/identity/application/work-correspondence.js";
import { createIdentityModule } from "../../../../src/modules/identity/create.js";
import type { OfflineCorrespondenceLookup } from "../../../../src/modules/identity/public.js";

function envelope<T>(data: T): CachedMetadata<T> {
	return {
		data,
		snapshotId: "snapshot-1",
		fetchedAt: 1,
		stale: false,
		refreshing: false,
		refreshError: null,
	};
}

function work(
	provider: string,
	id: string,
	overrides: Partial<WorkDetails> = {},
): WorkDetails {
	return {
		reference: { provider, mediaType: "anime", id },
		titles: [{ value: "葬送のフリーレン", kind: "native", language: null }],
		unavailableFields: [],
		year: 2023,
		format: "TV",
		status: "FINISHED",
		episodeCount: 28,
		startDate: { year: 2023, month: 9, day: 29 },
		endDate: null,
		airingSeason: null,
		nextAiringEpisode: null,
		coverUrl: null,
		bannerUrl: null,
		description: null,
		genres: [],
		tags: [],
		studios: [],
		durationMinutes: null,
		country: null,
		source: null,
		averageScore: null,
		streamingEpisodes: [],
		episodeCatalog: "unavailable",
		siteUrl: null,
		providerUpdatedAt: null,
		...overrides,
	};
}

function capabilities(key: string): ProviderCapabilities {
	return {
		key,
		name: key,
		version: "test",
		search: true,
		details: true,
		relations: false,
		airing: false,
		streamingLinks: false,
		canonicalEpisodes: false,
	};
}

function createSource(works: readonly WorkDetails[]) {
	const byKey = new Map(
		works.map((item) => [
			`${item.reference.provider}:${item.reference.id}`,
			item,
		]),
	);
	const search = vi.fn<SourceMetadataApi["search"]>(async (request) => {
		const items = works.filter(
			(item) =>
				item.reference.provider === request.provider &&
				item.titles.some((title) => title.value.includes(request.query)),
		);
		return envelope({
			items,
			page: 1,
			perPage: 50,
			hasNextPage: false,
			total: items.length,
		});
	});
	const get = vi.fn<SourceMetadataApi["get"]>(async (reference) => {
		const found = byKey.get(`${reference.provider}:${reference.id}`);
		if (!found)
			throw new Error(`Missing work ${reference.provider}:${reference.id}`);
		return envelope(found);
	});
	const source: Pick<
		SourceMetadataApi,
		"providers" | "search" | "get" | "current"
	> = {
		providers: () => [capabilities("anilist"), capabilities("bangumi")],
		search,
		get,
		current: (reference) => {
			const found = byKey.get(`${reference.provider}:${reference.id}`);
			return found ? envelope(found) : null;
		},
	};
	return { source, search, get };
}

test("resolves cross-source correspondence via offline mapping without calling search()", async () => {
	const anilist = work("anilist", "154587");
	const bangumi = work("bangumi", "400602", {
		titles: [
			{ value: "葬送のフリーレン", kind: "native", language: null },
			{ value: "葬送的芙莉莲", kind: "alias", language: "zh" },
		],
	});
	const { source, search } = createSource([anilist, bangumi]);
	const offlineMappings: OfflineCorrespondenceLookup = {
		lookup: (reference) => ({
			candidates: [
				{
					id: reference.provider === "anilist" ? "400602" : "154587",
					datasets: ["bangumi-ext-linker"],
					hopCount: 1,
				},
			],
			conflicted: false,
		}),
	};

	const service = new WorkCorrespondenceService(source, undefined, {
		offlineMappings,
	});
	const matches = await service.verify(envelope(anilist));
	expect(matches).toHaveLength(1);
	expect(matches[0]?.target).toEqual({
		provider: "bangumi",
		mediaType: "anime",
		id: "400602",
	});
	expect(search).not.toHaveBeenCalled();
});

test("an offline work match must resolve back to its source", async () => {
	const anilist = work("anilist", "154587");
	const bangumi = work("bangumi", "400602");
	const { source, search } = createSource([anilist, bangumi]);
	search.mockRejectedValue(new Error("Live search unavailable"));
	const lookup = vi.fn<OfflineCorrespondenceLookup["lookup"]>((reference) => ({
		candidates: [
			{
				id: reference.provider === "anilist" ? "400602" : "999",
				datasets: ["bangumi-ext-linker"],
				hopCount: 1,
			},
		],
		conflicted: false,
	}));
	const service = new WorkCorrespondenceService(source, undefined, {
		offlineMappings: { lookup },
	});

	expect(
		await service.verifyTrackingPeer(anilist.reference, "bangumi"),
	).toBeNull();
	expect(lookup).toHaveBeenCalledWith(bangumi.reference, "anilist");
	expect(service.cachedTrackingPeer(bangumi.reference, "anilist")).toBeNull();
});

test.each([
	{ episodeCount: 28, episodeOffset: 12 },
	{ episodeCount: 26, episodeOffset: 0 },
	{ episodeCount: null, episodeOffset: 0 },
])(
	"tracking requires aligned episode counts and numbers ($episodeCount episodes, offset $episodeOffset)",
	async ({ episodeCount, episodeOffset }) => {
		const anilist = work("anilist", "154587");
		const bangumi = work("bangumi", "400602", { episodeCount });
		const { source } = createSource([anilist, bangumi]);
		const service = new WorkCorrespondenceService(source, undefined, {
			offlineMappings: {
				lookup: (reference) => ({
					candidates: [
						{
							id: reference.provider === "anilist" ? "400602" : "154587",
							episodeOffset:
								reference.provider === "anilist"
									? episodeOffset
									: -episodeOffset,
							datasets: ["bangumi-ext-linker"],
							hopCount: 1,
						},
					],
					conflicted: false,
				}),
			},
		});

		expect(await service.verify(envelope(anilist))).toHaveLength(1);
		expect(service.cachedTrackingPeer(anilist.reference, "bangumi")).toBeNull();
		expect(
			await service.verifyTrackingPeer(anilist.reference, "bangumi"),
		).toBeNull();
	},
);

test("tracking refreshes a stale origin before trying correspondence", async () => {
	const anilist = work("anilist", "154587");
	const bangumi = work("bangumi", "400602");
	const { source, get } = createSource([anilist, bangumi]);
	vi.spyOn(source, "current").mockReturnValueOnce({
		...envelope(anilist),
		stale: true,
	});
	const service = new WorkCorrespondenceService(source);

	expect(
		await service.verifyTrackingPeer(anilist.reference, "bangumi"),
	).toEqual(bangumi.reference);
	expect(get).toHaveBeenNthCalledWith(
		1,
		anilist.reference,
		expect.objectContaining({ refresh: true }),
	);
	expect(service.cachedTrackingPeer(anilist.reference, "bangumi")).toEqual(
		bangumi.reference,
	);
});

test("falls back to live search when offline mapping points to a mismatched work", async () => {
	const anilist = work("anilist", "154587");
	const wrongBangumi = work("bangumi", "999", {
		titles: [{ value: "別の作品", kind: "native", language: null }],
		year: 2010,
	});
	const correctBangumi = work("bangumi", "400602");
	const { source, search } = createSource([
		anilist,
		wrongBangumi,
		correctBangumi,
	]);
	const offlineMappings: OfflineCorrespondenceLookup = {
		lookup: () => ({
			candidates: [
				{
					id: "999",
					datasets: ["bangumi-ext-linker"],
					hopCount: 1,
				},
			],
			conflicted: false,
		}),
	};

	const service = new WorkCorrespondenceService(source, undefined, {
		offlineMappings,
	});
	const matches = await service.verify(envelope(anilist));
	expect(matches).toHaveLength(1);
	expect(matches[0]?.target.id).toBe("400602");
	expect(search).toHaveBeenCalled();
});

test("independent episode catalogs survive restart and only the conflicting peer is discarded", async () => {
	const dir = await mkdtemp(join(tmpdir(), "anishelf-episode-proof-"));
	const anime = work("anilist", "154587");
	const peer = work("bangumi", "400602");
	const other = work("secondary", "400602");
	const episodes = vi.fn<NonNullable<MetadataProvider["episodes"]>>(
		async (reference) => ({
			data: [
				{
					number: reference.provider === "bangumi" ? 1 : 2,
					sort: 13,
					id: "999",
					titles: [
						{
							kind: "native",
							value:
								reference.provider === "bangumi"
									? "First Light"
									: "Second Light",
							language: null,
						},
					],
					description: null,
					airDate: null,
					durationSeconds: null,
				},
			],
		}),
	);
	const search = vi.fn<MetadataProvider["search"]>();
	const providers: MetadataProvider[] = [anime, peer, other].map((item) => ({
		capabilities: {
			...capabilities(item.reference.provider),
			canonicalEpisodes: item !== anime,
		},
		get: async () => ({ data: item }),
		search,
		relations: vi.fn(),
		airing: vi.fn(),
		...(item !== anime ? { episodes } : {}),
	}));
	let offset = 0;
	let database = ApplicationDatabase.open(dir);
	const build = () =>
		createMetadataModule({
			store: database.metadata,
			bindIdentity: createIdentityModule(database.identity),
			dataDir: dir,
			logger: pino({ enabled: false }),
			providers,
			defaultProvider: "anilist",
			artworkHosts: [],
			offlineMappings: {
				lookup: (reference, target) => ({
					conflicted: false,
					candidates: [
						{
							id: reference.provider === "anilist" ? "400602" : "154587",
							datasets: ["bangumi-ext-linker"],
							hopCount: 1,
							episodeOffset:
								reference.provider === "bangumi" || target === "bangumi"
									? offset
									: 0,
						},
					],
				}),
			},
		});
	let metadata = await build();
	try {
		const reference = metadata.resolveReference("anilist:anime:154587");
		const first = await metadata.episodes(reference);
		expect(first.data.items.map((item) => item.title)).toEqual([
			"First Light",
			"Second Light",
		]);
		expect(episodes).toHaveBeenCalledWith(
			peer.reference,
			expect.any(AbortSignal),
		);
		await metadata.close();
		database.close();
		database = ApplicationDatabase.open(dir);
		metadata = await build();
		expect(await metadata.episodes(reference, { cachedOnly: true })).toEqual(
			first,
		);
		offset = 12;
		expect(
			(await metadata.episodes(reference)).data.items.map((item) => item.title),
		).toEqual(["Second Light"]);
		expect(episodes).toHaveBeenCalledTimes(2);
		expect(
			(await metadata.episodes(reference, { refresh: true })).data.items.map(
				(item) => item.title,
			),
		).toEqual(["Second Light"]);
		expect(episodes).toHaveBeenCalledTimes(3);
		expect(episodes.mock.calls[2]?.[0]).toEqual(other.reference);
		expect(search).not.toHaveBeenCalled();
	} finally {
		await metadata.close();
		database.close();
		await rm(dir, { recursive: true, force: true });
	}
});

test("verification sees only raw fingerprints and never calls enrichment", async () => {
	const origin = work("first", "42", {
		description: "private",
		coverUrl: "private",
	});
	const { source, get, search } = createSource([origin]);
	const reader = verificationSource({
		...source,
		resolveReference: () => origin.reference,
	});
	const { reference, format, year, episodeCount, titles, startDate } = origin;
	const fields = { reference, format, year, episodeCount, titles };
	expect(reader.current(reference)?.data).toEqual({ ...fields, startDate });
	expect(get).not.toHaveBeenCalled();
	expect((await reader.get(reference)).data).toEqual({ ...fields, startDate });
	expect(
		(
			await reader.search({
				provider: "first",
				query: "葬送",
				page: 1,
				perPage: 50,
			})
		).data,
	).toEqual({ items: [fields], hasNextPage: false });
	expect(get).toHaveBeenCalledOnce();
	expect(search).toHaveBeenCalledOnce();
});

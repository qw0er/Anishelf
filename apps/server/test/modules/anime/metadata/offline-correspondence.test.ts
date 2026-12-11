import { expect, test, vi } from "vitest";
import { WorkCorrespondenceService } from "../../../../src/modules/anime/external-works/metadata/application/work-correspondence.js";
import type { CachedMetadata } from "../../../../src/modules/anime/external-works/metadata/domain/model.js";
import type {
	ProviderCapabilities,
	WorkDetails,
} from "../../../../src/modules/anime/external-works/metadata/domain/source-model.js";
import type {
	OfflineCorrespondenceLookup,
	SourceMetadataApi,
} from "../../../../src/modules/anime/external-works/metadata/ports.js";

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
		lookup: () => ({
			candidates: [
				{
					id: "400602",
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
	expect(matches[0]?.peer.data.reference).toEqual({
		provider: "bangumi",
		mediaType: "anime",
		id: "400602",
	});
	expect(search).not.toHaveBeenCalled();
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
	expect(matches[0]?.peer.data.reference.id).toBe("400602");
	expect(search).toHaveBeenCalled();
});

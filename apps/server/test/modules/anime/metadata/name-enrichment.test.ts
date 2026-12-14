import { afterEach, expect, test, vi } from "vitest";
import { EnrichmentCoordinator } from "../../../../src/modules/anime/external-works/metadata/application/enrichment-coordinator.js";
import { MetadataEpisodes } from "../../../../src/modules/anime/external-works/metadata/application/episodes.js";
import { MetadataNameEnrichment } from "../../../../src/modules/anime/external-works/metadata/application/name-enrichment.js";
import { createTitleReader } from "../../../../src/modules/anime/external-works/metadata/application/title-reader.js";
import { metadataDefaults } from "../../../../src/modules/anime/external-works/metadata/defaults.js";
import type { CachedMetadata } from "../../../../src/modules/anime/external-works/metadata/domain/model.js";
import type {
	ProviderCapabilities,
	SourceEpisode,
	SourceEpisodeCatalog,
	WorkDetails,
} from "../../../../src/modules/anime/external-works/metadata/domain/source-model.js";
import type {
	SourceMetadataApi,
	SupplementPlan,
} from "../../../../src/modules/anime/external-works/metadata/ports.js";
import { WorkCorrespondenceService } from "../../../../src/modules/identity/application/work-correspondence.js";
import { identityDefaults } from "../../../../src/modules/identity/defaults.js";

const envelope = <T>(data: T): CachedMetadata<T> => ({
	data,
	snapshotId: "source-snapshot",
	fetchedAt: 1,
	stale: false,
	refreshing: false,
	refreshError: null,
});
function work(provider: string, id = "1"): WorkDetails {
	return {
		reference: { provider, mediaType: "anime", id },
		titles: [
			{ value: "共通の原名", kind: "native", language: null },
			{ value: `${provider} alias`, kind: "alias", language: null },
		],
		unavailableFields: [],
		year: 2023,
		format: "TV",
		status: "FINISHED",
		episodeCount: 12,
		startDate: { year: 2023, month: 9, day: 29 },
		endDate: null,
		airingSeason: null,
		nextAiringEpisode: null,
		coverUrl: null,
		bannerUrl: null,
		description: `${provider} description`,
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
	};
}
function fixture() {
	const one = work("one"),
		two = work("two");
	const items = [one, two];
	const source: Pick<
		SourceMetadataApi,
		"providers" | "search" | "get" | "current"
	> = {
		providers: () =>
			["one", "two"].map(
				(key) =>
					({
						key,
						name: key,
						version: "test",
						search: true,
						details: true,
						relations: false,
						airing: false,
						streamingLinks: false,
						canonicalEpisodes: false,
					}) satisfies ProviderCapabilities,
			),
		search: vi.fn(async (request) =>
			envelope({
				items: items.filter(
					(item) => item.reference.provider === request.provider,
				),
				page: 1,
				perPage: 50,
				hasNextPage: false,
			}),
		),
		get: vi.fn(async (reference) => {
			const found = items.find(
				(item) =>
					item.reference.provider === reference.provider &&
					item.reference.id === reference.id,
			);
			if (!found) throw new Error("Not found");
			return envelope(found);
		}),
		current: (reference) => {
			const found = items.find(
				(item) =>
					item.reference.provider === reference.provider &&
					item.reference.id === reference.id,
			);
			return found ? envelope(found) : null;
		},
	};
	return {
		one,
		two,
		items,
		source,
		names: new MetadataNameEnrichment(
			new EnrichmentCoordinator(source, new WorkCorrespondenceService(source)),
			createTitleReader(source),
		),
	};
}
afterEach(() => vi.useRealTimers());
test("exact, mutually unique evidence supplements only names in both directions", async () => {
	const f = fixture(),
		input = envelope(f.one),
		before = structuredClone(input);
	const enriched = await f.names.enrich(input);
	expect(enriched.data.titles).toContainEqual({
		value: "two alias",
		kind: "alias",
		language: null,
	});
	expect({ ...enriched.data, titles: before.data.titles }).toEqual(before.data);
	expect(input).toEqual(before);
	expect(f.names.cached(envelope(f.two)).data.titles).toContainEqual({
		value: "one alias",
		kind: "alias",
		language: null,
	});
});
test.each(["native", "format"])(
	"%s conflict never supplements names",
	async (field) => {
		const f = fixture();
		if (field === "native")
			f.two.titles[0] = {
				value: "Similar 原名",
				kind: "native",
				language: null,
			};
		if (field === "format") f.two.format = "ONA";
		expect((await f.names.enrich(envelope(f.one))).data.titles).toEqual(
			f.one.titles,
		);
	},
);
test.each(["one", "two"])(
	"multiple exact candidates on %s reject supplementation",
	async (provider) => {
		const f = fixture();
		f.items.push(work(provider, "2"));
		expect((await f.names.enrich(envelope(f.one))).data.titles).toEqual(
			f.one.titles,
		);
	},
);
test("truncated search, stale evidence and provider errors retain the original result", async () => {
	for (const mode of ["truncated", "stale", "failure"]) {
		const f = fixture();
		vi.mocked(f.source.search).mockImplementation(async (request) => {
			if (mode === "failure") throw new Error("Offline");
			return {
				...envelope({
					items: f.items.filter(
						(item) => item.reference.provider === request.provider,
					),
					page: 1,
					perPage: 50,
					hasNextPage: mode === "truncated",
				}),
				stale: mode === "stale",
			};
		});
		expect((await f.names.enrich(envelope(f.one))).data.titles).toEqual(
			f.one.titles,
		);
	}
});
test("cached-only reads do not start verification and changed dates invalidate cached names", async () => {
	const f = fixture();
	await f.names.enrich(envelope(f.one), { cachedOnly: true });
	expect(f.source.search).not.toHaveBeenCalled();
	expect(f.source.get).not.toHaveBeenCalled();
	await f.names.enrich(envelope(f.one));
	f.two.startDate = { year: 2023, month: 9, day: 30 };
	expect(f.names.cached(envelope(f.one)).data.titles).toEqual(f.one.titles);
});
test("verification expires and never promotes supplemental names to primary titles", async () => {
	vi.useFakeTimers();
	const f = fixture();
	f.two.titles.push({ value: "Peer English", kind: "english", language: "en" });
	const result = await f.names.enrich(envelope(f.one));
	expect(result.data.titles).toContainEqual({
		value: "Peer English",
		searchKind: "english",
		kind: "alias",
		language: "en",
	});
	await vi.advanceTimersByTimeAsync(identityDefaults.nameEvidenceFreshMs - 1);
	expect(f.names.cached(envelope(f.one)).data.titles).toContainEqual({
		value: "Peer English",
		searchKind: "english",
		kind: "alias",
		language: "en",
	});
	await vi.advanceTimersByTimeAsync(1);
	expect(f.names.cached(envelope(f.one)).data.titles).toEqual(f.one.titles);
});

test("an incomplete competing candidate cannot be silently ruled out", async () => {
	const f = fixture(),
		competitor = work("two", "2");
	competitor.startDate = null;
	f.items.push(competitor);
	expect((await f.names.enrich(envelope(f.one))).data.titles).toEqual(
		f.one.titles,
	);
});
test("cancelling the main request cancels optional verification", async () => {
	const f = fixture(),
		controller = new AbortController();
	controller.abort();
	await expect(
		f.names.enrich(envelope(f.one), { signal: controller.signal }),
	).rejects.toThrow();
});

test("explicit peer roles are retained even when the same name already exists as an unlabelled alias", async () => {
	const f = fixture();
	f.one.titles.push({ value: "English name", kind: "alias", language: null });
	f.two.titles.push({ value: "English name", kind: "english", language: "en" });
	expect((await f.names.enrich(envelope(f.one))).data.titles).toContainEqual({
		value: "English name",
		kind: "alias",
		language: null,
		searchKind: "english",
	});
});

function crossLanguageFixture() {
	const f = fixture();
	f.one.titles = [
		{
			value: "サイバーパンク: エッジランナーズ2",
			kind: "native",
			language: null,
		},
		{ value: "Cyberpunk: Edgerunners 2", kind: "english", language: "en" },
		{ value: "Cyberpunk: Edgerunners 2", kind: "romaji", language: null },
	];
	f.two.titles = [
		{ value: "Cyberpunk: Edgerunners 2", kind: "native", language: null },
		{ value: "赛博朋克：边缘行者 2", kind: "alias", language: "zh-Hans" },
	];
	for (const item of f.items) {
		item.format = "ONA";
		item.episodeCount = 10;
		item.startDate = { year: 2026, month: 10, day: 20 };
	}
	vi.mocked(f.source.search).mockImplementation(async (request) =>
		envelope({
			items: f.items.filter(
				(item) =>
					item.reference.provider === request.provider &&
					item.titles.some((title) => title.value === request.query),
			),
			page: 1,
			perPage: 50,
			hasNextPage: false,
		}),
	);
	return f;
}

test.each(["english", "romaji"] as const)(
	"different native languages can verify through a shared explicit %s name",
	async (role) => {
		const f = crossLanguageFixture();
		f.one.titles = f.one.titles.filter(
			(title) => title.kind === "native" || title.kind === role,
		);
		const shared = f.one.titles.find((title) => title.kind === role);
		if (shared) f.one.titles.push({ ...shared });
		const before = structuredClone(f.one);
		const result = await f.names.enrich(envelope(f.one));
		expect(result.data.titles).toContainEqual({
			value: "赛博朋克：边缘行者 2",
			kind: "alias",
			language: "zh-Hans",
		});
		expect(result.data.reference).toEqual(f.one.reference);
		expect(result.data.titles[0]).toEqual(before.titles[0]);
		expect(f.one).toEqual(before);
		// Repeated explicit spellings are searched only once per source.
		expect(f.source.search).toHaveBeenCalledTimes(4);
		expect(f.names.cached(envelope(f.two)).data.titles).toContainEqual({
			value: "サイバーパンク: エッジランナーズ2",
			kind: "alias",
			language: null,
		});
	},
);

test.each([undefined, "english", "romaji"] as const)(
	"unlabelled or supplemental alias role %s cannot establish correspondence",
	async (searchKind) => {
		const f = crossLanguageFixture();
		f.one.titles = [
			{
				value: "サイバーパンク: エッジランナーズ2",
				kind: "native",
				language: null,
			},
			{
				value: "Cyberpunk: Edgerunners 2",
				kind: "alias",
				language: null,
				...(searchKind ? { searchKind } : {}),
			},
		];
		expect((await f.names.enrich(envelope(f.one))).data.titles).toEqual(
			f.one.titles,
		);
	},
);

test.each(["one", "two"])(
	"alternate-title competitors on %s still reject a cross-language correspondence",
	async (provider) => {
		const f = crossLanguageFixture();
		const competitor = work(provider, "competitor");
		competitor.titles = [
			{ value: "Cyberpunk: Edgerunners 2", kind: "english", language: "en" },
		];
		competitor.format = "ONA";
		competitor.episodeCount = 10;
		competitor.startDate = { year: 2026, month: 10, day: 20 };
		f.items.push(competitor);
		expect((await f.names.enrich(envelope(f.one))).data.titles).toEqual(
			f.one.titles,
		);
	},
);

test("changing either source's explicit title evidence invalidates cross-language cached names", async () => {
	for (const side of ["one", "two"] as const) {
		const f = crossLanguageFixture();
		expect((await f.names.enrich(envelope(f.one))).data.titles).toHaveLength(4);
		f[side].titles.push({
			value: "Another explicit title",
			kind: "english",
			language: "en",
		});
		expect(f.names.cached(envelope(f.one)).data.titles).toEqual(f.one.titles);
		expect(f.names.cached(envelope(f.two)).data.titles).toEqual(f.two.titles);
	}
});

test("an incomplete alternate-title competitor cannot be silently excluded", async () => {
	const f = crossLanguageFixture();
	const competitor = work("two", "competitor");
	competitor.titles = [
		{ value: "Cyberpunk: Edgerunners 2", kind: "english", language: "en" },
	];
	competitor.format = "ONA";
	competitor.episodeCount = 10;
	competitor.startDate = null;
	competitor.year = 2026;
	f.items.push(competitor);
	expect((await f.names.enrich(envelope(f.one))).data.titles).toEqual(
		f.one.titles,
	);
});

test("a competitor discoverable only through the peer's additional explicit name rejects reverse verification", async () => {
	const f = crossLanguageFixture();
	f.two.titles.push({
		value: "Another official English spelling",
		kind: "english",
		language: "en",
	});
	const competitor = work("one", "competitor");
	competitor.titles = [
		{
			value: "Another official English spelling",
			kind: "english",
			language: "en",
		},
	];
	competitor.format = "ONA";
	competitor.episodeCount = 10;
	competitor.startDate = { year: 2026, month: 10, day: 20 };
	f.items.push(competitor);
	expect((await f.names.enrich(envelope(f.one))).data.titles).toEqual(
		f.one.titles,
	);
	expect(f.names.cached(envelope(f.two)).data.titles).toEqual(f.two.titles);
});

test("shared verification failures remain visible to background callers while foreground reads fall back", async () => {
	const f = fixture();
	f.source.search = vi.fn(async () => {
		throw new Error("Provider offline");
	});
	const result = await Promise.allSettled([
		f.names.enrich(envelope(f.one)),
		f.names.enrich(
			envelope(f.one),
			{},
			{ timeoutMs: 20000, throwOnFailure: true },
		),
	]);
	expect(result[0]).toMatchObject({
		status: "fulfilled",
		value: { data: { titles: f.one.titles } },
	});
	expect(result[1]).toMatchObject({
		status: "rejected",
		reason: new Error("Provider offline"),
	});
	expect(f.source.search).toHaveBeenCalledTimes(2);
});

test("a foreground timeout does not delay its fallback or cancel the shared background verification", async () => {
	const f = fixture();
	let release = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	vi.mocked(f.source.search).mockImplementation(async (request) => {
		await gate;
		return envelope({
			items: f.items.filter(
				(item) => item.reference.provider === request.provider,
			),
			page: 1,
			perPage: 50,
			hasNextPage: false,
		});
	});
	const foreground = f.names.enrich(envelope(f.one), {}, { timeoutMs: 5 });
	const background = f.names.enrich(
		envelope(f.one),
		{},
		{ timeoutMs: 1000, throwOnFailure: true },
	);
	expect((await foreground).data.titles).toEqual(f.one.titles);
	release();
	expect((await background).data.titles).toContainEqual({
		value: "two alias",
		kind: "alias",
		language: null,
	});
	expect(f.source.search).toHaveBeenCalledTimes(2);
});

test("stale candidate caches are awaited through one forced refresh before verification", async () => {
	const f = fixture();
	vi.mocked(f.source.search).mockImplementation(async (request, options) => ({
		...envelope({
			items: f.items.filter(
				(item) => item.reference.provider === request.provider,
			),
			page: 1,
			perPage: 50,
			hasNextPage: false,
		}),
		stale: options?.refresh !== true,
	}));
	const read = vi.mocked(f.source.get).getMockImplementation();
	if (!read) throw new Error("Missing source reader fixture");
	vi.mocked(f.source.get).mockImplementation(async (reference, options) => ({
		...(await read(reference, options)),
		stale: reference.provider === "two" && options?.refresh !== true,
	}));
	expect((await f.names.enrich(envelope(f.one))).data.titles).toContainEqual({
		value: "two alias",
		kind: "alias",
		language: null,
	});
	expect(f.source.search).toHaveBeenCalledWith(
		expect.anything(),
		expect.objectContaining({ refresh: true }),
	);
});

test("cached upstream refresh errors reject background verification without bypassing cooldown", async () => {
	const f = fixture();
	vi.mocked(f.source.search).mockImplementation(async (request) => ({
		...envelope({
			items: f.items.filter(
				(item) => item.reference.provider === request.provider,
			),
			page: 1,
			perPage: 50,
			hasNextPage: false,
		}),
		stale: true,
		refreshError: {
			code: "unavailable",
			message: "Provider cooldown",
			retryAt: Date.now() + 60000,
		},
	}));
	await expect(
		f.names.enrich(envelope(f.one), {}, { throwOnFailure: true }),
	).rejects.toMatchObject({ failure: { code: "unavailable" } });
	expect(f.source.search).toHaveBeenCalledTimes(2);
	expect(f.source.search).not.toHaveBeenCalledWith(
		expect.anything(),
		expect.objectContaining({ refresh: true }),
	);
});

test.each([
	"date",
	"episodes",
	"missing-date",
	"missing-count",
	"format-family",
])(
	"%s is auxiliary evidence rather than an unconditional rejection",
	async (field) => {
		const f = fixture();
		if (field === "date") f.two.startDate = { year: 2023, month: 9, day: 30 };
		if (field === "episodes") f.two.episodeCount = 13;
		if (field === "missing-date")
			f.two.startDate = { year: 2023, month: 9, day: null };
		if (field === "missing-count") f.two.episodeCount = null;
		if (field === "format-family") f.two.format = "TV_SHORT";
		expect((await f.names.enrich(envelope(f.one))).data.titles).toContainEqual({
			value: "two alias",
			kind: "alias",
			language: null,
		});
	},
);

test("evidence cache uses LRU eviction when exceeding maxEntries", async () => {
	const pair = (id: string) => {
		const a = work("one", id);
		const b = work("two", id);
		a.titles = [
			{ value: `原名-${id}`, kind: "native", language: null },
			{ value: `one-alias-${id}`, kind: "alias", language: null },
		];
		b.titles = [
			{ value: `原名-${id}`, kind: "native", language: null },
			{ value: `two-alias-${id}`, kind: "alias", language: null },
		];
		return [a, b] as const;
	};
	const [one1, two1] = pair("1");
	const [one2, two2] = pair("2");
	const [one3, two3] = pair("3");
	const items = [one1, two1, one2, two2, one3, two3];
	const source: Pick<
		SourceMetadataApi,
		"providers" | "search" | "get" | "current"
	> = {
		providers: () =>
			["one", "two"].map(
				(key) =>
					({
						key,
						name: key,
						version: "test",
						search: true,
						details: true,
						relations: false,
						airing: false,
						streamingLinks: false,
						canonicalEpisodes: false,
					}) satisfies ProviderCapabilities,
			),
		search: async (request) =>
			envelope({
				items: items.filter(
					(item) =>
						item.reference.provider === request.provider &&
						item.titles.some((title) => title.value === request.query),
				),
				page: 1,
				perPage: 50,
				hasNextPage: false,
			}),
		get: async (reference) => {
			const found = items.find(
				(item) =>
					item.reference.provider === reference.provider &&
					item.reference.id === reference.id,
			);
			if (!found) throw new Error("Not found");
			return envelope(found);
		},
		current: (reference) => {
			const found = items.find(
				(item) =>
					item.reference.provider === reference.provider &&
					item.reference.id === reference.id,
			);
			return found ? envelope(found) : null;
		},
	};
	const names = new MetadataNameEnrichment(
		new EnrichmentCoordinator(
			source,
			new WorkCorrespondenceService(source, undefined, { maxEntries: 4 }),
		),
		createTitleReader(source),
	);
	await names.enrich(envelope(one1));
	await names.enrich(envelope(one2));
	expect(names.cached(envelope(one1)).data.titles).toContainEqual({
		value: "two-alias-1",
		kind: "alias",
		language: null,
	});
	expect(names.cached(envelope(two1)).data.titles).toContainEqual({
		value: "one-alias-1",
		kind: "alias",
		language: null,
	});
	await names.enrich(envelope(one3));
	expect(names.cached(envelope(one2)).data.titles).toEqual(one2.titles);
	expect(names.cached(envelope(one1)).data.titles).toContainEqual({
		value: "two-alias-1",
		kind: "alias",
		language: null,
	});
	expect(names.cached(envelope(one3)).data.titles).toContainEqual({
		value: "two-alias-3",
		kind: "alias",
		language: null,
	});
});

function threeProviderFixture() {
	const one = work("one");
	const two = work("two");
	const three = work("three");
	two.titles.push({
		value: "中文标题",
		kind: "alias",
		language: "zh-Hans",
	});
	three.titles.push({
		value: "English Title",
		kind: "english",
		language: "en",
	});
	const items = [one, two, three];
	const source: Pick<
		SourceMetadataApi,
		"providers" | "search" | "get" | "current"
	> = {
		providers: () =>
			["one", "two", "three"].map(
				(key) =>
					({
						key,
						name: key,
						version: "test",
						search: true,
						details: true,
						relations: false,
						airing: false,
						streamingLinks: false,
						canonicalEpisodes: false,
					}) satisfies ProviderCapabilities,
			),
		search: vi.fn(async (request) =>
			envelope({
				items: items.filter(
					(item) =>
						item.reference.provider === request.provider &&
						item.titles.some((title) => title.value === request.query),
				),
				page: 1,
				perPage: 50,
				hasNextPage: false,
			}),
		),
		get: vi.fn(async (reference) => {
			const found = items.find(
				(item) =>
					item.reference.provider === reference.provider &&
					item.reference.id === reference.id,
			);
			if (!found) throw new Error("Not found");
			return envelope(found);
		}),
		current: (reference) => {
			const found = items.find(
				(item) =>
					item.reference.provider === reference.provider &&
					item.reference.id === reference.id,
			);
			return found ? envelope(found) : null;
		},
	};
	const correspondence = new WorkCorrespondenceService(source);
	const coordinator = new EnrichmentCoordinator(source, correspondence);
	return {
		one,
		two,
		three,
		items,
		source,
		coordinator,
		correspondence,
		names: new MetadataNameEnrichment(coordinator, createTitleReader(source)),
	};
}

test("three-provider enrichment merges titles from all verified peers and records multi-peer proof", async () => {
	const f = threeProviderFixture();
	const enriched = await f.names.enrich(envelope(f.one));
	expect(enriched.data.titles).toContainEqual({
		value: "two alias",
		kind: "alias",
		language: null,
	});
	expect(enriched.data.titles).toContainEqual({
		value: "中文标题",
		kind: "alias",
		language: "zh-Hans",
	});
	expect(enriched.data.titles).toContainEqual({
		value: "English Title",
		kind: "alias",
		language: "en",
		searchKind: "english",
	});
	expect(f.names.proof(enriched)).toEqual({
		capability: "titles",
		verificationVersion: metadataDefaults.nameVerificationVersion,
		originSnapshotId: "source-snapshot",
		peers: [
			{ peer: f.two.reference, snapshotId: "source-snapshot" },
			{ peer: f.three.reference, snapshotId: "source-snapshot" },
		],
	});
});

test("three-provider enrichment still applies healthy peers when another peer is missing or fails", async () => {
	const f = threeProviderFixture();
	vi.mocked(f.source.search).mockImplementation(async (request) => {
		if (request.provider === "three") throw new Error("Third provider offline");
		return envelope({
			items: f.items.filter(
				(item) =>
					item.reference.provider === request.provider &&
					item.titles.some((title) => title.value === request.query),
			),
			page: 1,
			perPage: 50,
			hasNextPage: false,
		});
	});
	const foreground = await f.names.enrich(envelope(f.one));
	expect(foreground.data.titles).toContainEqual({
		value: "中文标题",
		kind: "alias",
		language: "zh-Hans",
	});
	expect(foreground.data.titles).not.toContainEqual(
		expect.objectContaining({ value: "English Title" }),
	);
	await expect(
		f.names.enrich(envelope(f.one), {}, { throwOnFailure: true }),
	).rejects.toThrow("Third provider offline");
});

test("WorkCorrespondenceService caches bidirectional peers across three providers and invalidates changed peers independently", async () => {
	const f = threeProviderFixture();
	const matches = await f.correspondence.verify(envelope(f.one));
	expect(matches.map((item) => item.target.provider)).toEqual(["two", "three"]);
	expect(
		f.correspondence
			.cached(envelope(f.two))
			.map((item) => item.target.provider),
	).toEqual(["one"]);
	f.two.format = "ONA";
	expect(
		f.correspondence
			.cached(envelope(f.one))
			.map((item) => item.target.provider),
	).toEqual(["three"]);
});

test("request-driven enrichment skips cross-source verification when requested titles are already present", async () => {
	const f = threeProviderFixture();
	const result = await f.names.enrich(
		envelope(f.one),
		{},
		{},
		{ titles: ["native"] },
	);
	expect(result.data.titles).toEqual(f.one.titles);
	expect(f.source.search).not.toHaveBeenCalled();
	expect(f.source.get).not.toHaveBeenCalled();
});

test("request-driven enrichment runs when requested title role is missing and short-circuits on the first matching peer", async () => {
	const f = threeProviderFixture();
	const result = await f.names.enrich(
		envelope(f.one),
		{},
		{},
		{ titles: ["chinese"] },
	);
	expect(result.data.titles).toContainEqual({
		value: "中文标题",
		kind: "alias",
		language: "zh-Hans",
	});
	expect(f.source.search).toHaveBeenCalled();
	expect(f.source.search).not.toHaveBeenCalledWith(
		expect.objectContaining({ provider: "three" }),
		expect.anything(),
	);
});

test("request-driven enrichment skips peers whose capabilities cannot supply missing roles", async () => {
	const f = threeProviderFixture();
	vi.spyOn(f.source, "providers").mockReturnValue([
		{
			key: "one",
			name: "one",
			version: "test",
			search: true,
			details: true,
			relations: false,
			airing: false,
			streamingLinks: false,
			canonicalEpisodes: false,
			titleRoles: ["native"],
		},
		{
			key: "two",
			name: "two",
			version: "test",
			search: true,
			details: true,
			relations: false,
			airing: false,
			streamingLinks: false,
			canonicalEpisodes: false,
			titleRoles: ["english"],
		},
		{
			key: "three",
			name: "three",
			version: "test",
			search: true,
			details: true,
			relations: false,
			airing: false,
			streamingLinks: false,
			canonicalEpisodes: false,
			titleRoles: ["chinese"],
		},
	]);
	f.three.titles.push({
		value: "第三源中文",
		kind: "alias",
		language: "zh-Hans",
	});
	const result = await f.names.enrich(
		envelope(f.one),
		{},
		{},
		{ titles: ["chinese"] },
	);
	expect(result.data.titles).toContainEqual({
		value: "第三源中文",
		kind: "alias",
		language: "zh-Hans",
	});
	expect(f.source.search).not.toHaveBeenCalledWith(
		expect.objectContaining({ provider: "two" }),
		expect.anything(),
	);
	expect(f.source.search).toHaveBeenCalledWith(
		expect.objectContaining({ provider: "three" }),
		expect.anything(),
	);
});

test("request-driven enrichment falls back to next peer when an earlier peer fails, and throws only if missing roles remain", async () => {
	const f = threeProviderFixture();
	f.three.titles.push({
		value: "备选中文",
		kind: "alias",
		language: "zh-Hans",
	});
	vi.mocked(f.source.search).mockImplementation(async (request) => {
		if (request.provider === "two") throw new Error("Second provider offline");
		return envelope({
			items: f.items.filter(
				(item) =>
					item.reference.provider === request.provider &&
					item.titles.some((title) => title.value === request.query),
			),
			page: 1,
			perPage: 50,
			hasNextPage: false,
		});
	});
	const recovered = await f.names.enrich(
		envelope(f.one),
		{},
		{ throwOnFailure: true },
		{ titles: ["chinese"] },
	);
	expect(recovered.data.titles).toContainEqual({
		value: "备选中文",
		kind: "alias",
		language: "zh-Hans",
	});

	const failing = threeProviderFixture();
	vi.mocked(failing.source.search).mockImplementation(async (request) => {
		if (request.provider === "two" || request.provider === "three")
			throw new Error("Peer offline");
		return envelope({
			items: failing.items.filter(
				(item) =>
					item.reference.provider === request.provider &&
					item.titles.some((title) => title.value === request.query),
			),
			page: 1,
			perPage: 50,
			hasNextPage: false,
		});
	});
	await expect(
		failing.names.enrich(
			envelope(failing.one),
			{},
			{ throwOnFailure: true },
			{ titles: ["chinese"] },
		),
	).rejects.toThrow("Peer offline");
});

test("request-driven enrichment stops across four providers as soon as all requested roles are filled", async () => {
	const one = work("one");
	const two = work("two");
	const three = work("three");
	const four = work("four");
	two.titles.push({ value: "中文标题", kind: "alias", language: "zh-Hans" });
	three.titles.push({
		value: "English Title",
		kind: "english",
		language: "en",
	});
	four.titles.push({ value: "Four Romaji", kind: "romaji", language: null });
	const items = [one, two, three, four];
	const source: Pick<
		SourceMetadataApi,
		"providers" | "search" | "get" | "current"
	> = {
		providers: () =>
			["one", "two", "three", "four"].map(
				(key) =>
					({
						key,
						name: key,
						version: "test",
						search: true,
						details: true,
						relations: false,
						airing: false,
						streamingLinks: false,
						canonicalEpisodes: false,
					}) satisfies ProviderCapabilities,
			),
		search: vi.fn(async (request) =>
			envelope({
				items: items.filter(
					(item) =>
						item.reference.provider === request.provider &&
						item.titles.some((title) => title.value === request.query),
				),
				page: 1,
				perPage: 50,
				hasNextPage: false,
			}),
		),
		get: vi.fn(async (reference) => {
			const found = items.find(
				(item) =>
					item.reference.provider === reference.provider &&
					item.reference.id === reference.id,
			);
			if (!found) throw new Error("Not found");
			return envelope(found);
		}),
		current: (reference) => {
			const found = items.find(
				(item) =>
					item.reference.provider === reference.provider &&
					item.reference.id === reference.id,
			);
			return found ? envelope(found) : null;
		},
	};
	const names = new MetadataNameEnrichment(
		new EnrichmentCoordinator(source, new WorkCorrespondenceService(source)),
		createTitleReader(source),
	);
	const result = await names.enrich(
		envelope(one),
		{},
		{},
		{ titles: ["chinese", "english"] },
	);
	expect(result.data.titles).toContainEqual({
		value: "中文标题",
		kind: "alias",
		language: "zh-Hans",
	});
	expect(result.data.titles).toContainEqual({
		value: "English Title",
		kind: "alias",
		language: "en",
		searchKind: "english",
	});
	expect(source.search).toHaveBeenCalledWith(
		expect.objectContaining({ provider: "two" }),
		expect.anything(),
	);
	expect(source.search).toHaveBeenCalledWith(
		expect.objectContaining({ provider: "three" }),
		expect.anything(),
	);
	expect(source.search).not.toHaveBeenCalledWith(
		expect.objectContaining({ provider: "four" }),
		expect.anything(),
	);
});

test("the same coordinator can read a capability independently of identity evidence", async () => {
	const f = threeProviderFixture();
	const read = vi.fn(async (plan: SupplementPlan) => {
		const source = await plan.resolve(new AbortController().signal);
		return source
			? envelope({
					source,
					titles: [
						{
							value: "Reader title",
							kind: "native" as const,
							language: null,
						},
					],
				})
			: null;
	});
	async function run(cachedOnly: boolean) {
		const titles: string[] = [];
		await f.coordinator.enrich(
			f.one.reference,
			{ cachedOnly },
			{
				capability: "titles",
				basis: envelope(f.one),
				reader: read,
				canSupply: () => true,
				needs: () => !titles.length,
				merge: (data) =>
					titles.push(...data.titles.map((title) => title.value)),
			},
		);
		return titles;
	}
	expect(await run(false)).toEqual(["Reader title"]);
	expect(read).toHaveBeenCalledTimes(1);
	vi.mocked(f.source.search).mockClear();
	vi.mocked(f.source.get).mockClear();
	expect(await run(true)).toEqual(["Reader title"]);
	expect(f.source.search).not.toHaveBeenCalled();
	expect(f.source.get).not.toHaveBeenCalled();
});

function episode(
	number: number,
	native: string,
	chinese?: string,
): SourceEpisode {
	const titles: SourceEpisode["titles"] = [
		{ kind: "native", language: null, value: native },
	];
	if (chinese) titles.push({ kind: "alias", language: "zh", value: chinese });
	return {
		id: String(number),
		number,
		sort: null,
		titles,
		description: null,
		durationSeconds: null,
		airDate: null,
	};
}

function catalogFixture(primary = false) {
	const f = threeProviderFixture();
	for (const work of f.items) work.episodeCount = 2;
	const providers = f.source.providers().map((provider) => ({
		...provider,
		canonicalEpisodes: primary || provider.key !== "one",
		enrichmentPriority: { episodes: provider.key === "three" ? 10 : 0 },
	}));
	vi.spyOn(f.source, "providers").mockReturnValue(providers);
	const rows = new Map<string, SourceEpisode[]>();
	const cached = new Map<string, SourceEpisodeCatalog>();
	const load = vi.fn<SourceMetadataApi["episodes"]>(async (plan, options) => {
		const key = plan.providerKey;
		const existing = cached.get(key);
		if (existing && !options.refresh) return envelope(existing);
		if (options.cachedOnly) throw new Error("Uncached");
		const source = await plan.resolve(
			options.signal ?? new AbortController().signal,
		);
		const data = { source, items: source ? (rows.get(key) ?? []) : [] };
		cached.set(key, data);
		return envelope(data);
	});
	const reader = new MetadataEpisodes(
		load,
		{ references: () => [f.one.reference] },
		f.coordinator,
		f.correspondence,
		() => "chinese",
	);
	return { ...f, reader, load, rows, cached, providers };
}

test("episode catalogs verify the full long peer title in reverse", async () => {
	const f = catalogFixture();
	const romaji = "a".repeat(233);
	f.two.titles.push({ kind: "romaji", language: null, value: romaji });
	f.rows.set("two", [episode(1, "First")]);
	const result = await f.reader.read(f.one.reference);
	expect(result.data.items).toHaveLength(1);
	expect(
		vi.mocked(f.source.search).mock.calls.map(([request]) => request.query),
	).toContain(romaji);
});

test("catalog reads reuse title verification and reject changed evidence without new requests", async () => {
	const f = catalogFixture();
	f.rows.set("two", [episode(1, "First", "一"), episode(2, "Next", "二")]);
	f.providers.forEach((p) => {
		if (p.key === "three") p.canonicalEpisodes = false;
	});
	expect(f.source.search).not.toHaveBeenCalled();
	await f.names.enrich(envelope(f.one), {}, {}, { titles: ["chinese"] });
	vi.mocked(f.source.search).mockClear();
	vi.mocked(f.source.get).mockClear();
	expect((await f.reader.read(f.one.reference)).data.items).toHaveLength(2);
	f.two.year = 1990;
	expect(
		(await f.reader.read(f.one.reference, { cachedOnly: true })).data
			.unavailable,
	).toBe(true);
	expect(f.source.search).not.toHaveBeenCalled();
	expect(f.source.get).not.toHaveBeenCalled();
});

test("catalog priority fills gaps before language fallback and retains higher priority fields", async () => {
	const f = catalogFixture();
	f.rows.set("three", [
		{ ...episode(1, "First", "首集"), durationSeconds: 60 },
		episode(2, "Next"),
	]);
	f.rows.set("two", [
		{
			...episode(1, "Other", "替代"),
			description: "Story",
			durationSeconds: 30,
		},
		episode(2, "Other", "次集"),
	]);
	const result = await f.reader.read(f.one.reference);
	expect(f.load.mock.calls.map(([plan]) => plan.providerKey)).toEqual([
		"three",
		"two",
	]);
	expect(result.data.items).toMatchObject([
		{
			number: 1,
			title: "首集",
			originalTitle: "First",
			durationSeconds: 60,
			description: "Story",
		},
		{ number: 2, title: "次集", originalTitle: "Next" },
	]);
	expect(f.cached.get("three")?.items[0]?.description).toBeNull();
});

test("a complete primary catalog stops before peer verification", async () => {
	const f = catalogFixture(true);
	f.rows.set("one", [episode(1, "First", "一"), episode(2, "Next", "二")]);
	const result = await f.reader.read(f.one.reference);
	expect(result.data.items).toHaveLength(2);
	expect(f.load.mock.calls.map(([plan]) => plan.providerKey)).toEqual(["one"]);
	expect(f.source.search).not.toHaveBeenCalled();
	expect(f.source.get).not.toHaveBeenCalled();
});

test("a partial primary keeps its valid titles and fills missing rows from the first capable peer", async () => {
	const f = catalogFixture(true);
	f.rows.set("one", [episode(1, "First", "主源")]);
	f.rows.set("three", [episode(1, "Other", "备选"), episode(2, "Next", "二")]);
	expect(
		(await f.reader.read(f.one.reference)).data.items.map((item) => item.title),
	).toEqual(["主源", "二"]);
	expect(f.load.mock.calls.map(([plan]) => plan.providerKey)).toEqual([
		"one",
		"three",
	]);
});

test("a failed catalog does not prevent fallback and cancellation stops iteration", async () => {
	const f = catalogFixture();
	f.rows.set("two", [episode(1, "First")]);
	f.load.mockRejectedValueOnce(new Error("offline"));
	const result = await f.reader.read(f.one.reference);
	expect(result.data.items[0]?.title).toBe("First");
	expect(result.refreshError?.code).toBe("unavailable");
	const controller = new AbortController();
	f.load.mockClear().mockImplementationOnce(async () => {
		controller.abort();
		throw new Error("cancelled");
	});
	await expect(
		f.reader.read(f.one.reference, { signal: controller.signal }),
	).rejects.toMatchObject({ name: "AbortError" });
	expect(f.load).toHaveBeenCalledTimes(1);
});

test("title priority is independent of episode priority and cached lower-priority aliases", async () => {
	const f = threeProviderFixture();
	f.three.titles.push({ kind: "alias", language: "zh", value: "优先标题" });
	const providers = f.source.providers().map((provider) => ({
		...provider,
		enrichmentPriority: {
			titles: provider.key === "three" ? 5 : 0,
			episodes: provider.key === "two" ? 5 : 0,
		},
	}));
	vi.spyOn(f.source, "providers").mockReturnValue(providers);
	await f.correspondence.verify(envelope(f.one), {}, {}, ["two"]);
	const enriched = await f.names.enrich(
		envelope(f.one),
		{},
		{},
		{ titles: ["chinese"] },
	);
	expect(
		enriched.data.titles
			.filter((t) => t.language?.startsWith("zh"))
			.map((t) => t.value),
	).toEqual(["优先标题", "中文标题"]);
	expect(providers.map((p) => p.key)).toEqual(["one", "two", "three"]);
});

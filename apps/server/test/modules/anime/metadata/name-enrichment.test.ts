import { afterEach, expect, test, vi } from "vitest";
import { EnrichmentCoordinator } from "../../../../src/modules/anime/external-works/metadata/application/enrichment-coordinator.js";
import { MetadataNameEnrichment } from "../../../../src/modules/anime/external-works/metadata/application/name-enrichment.js";
import { metadataDefaults } from "../../../../src/modules/anime/external-works/metadata/defaults.js";
import type { CachedMetadata } from "../../../../src/modules/anime/external-works/metadata/domain/model.js";
import type {
	ProviderCapabilities,
	WorkDetails,
} from "../../../../src/modules/anime/external-works/metadata/domain/source-model.js";
import type { SourceMetadataApi } from "../../../../src/modules/anime/external-works/metadata/ports.js";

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
		names: new MetadataNameEnrichment(new EnrichmentCoordinator(source)),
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
	await vi.advanceTimersByTimeAsync(metadataDefaults.nameEvidenceFreshMs - 1);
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
		new EnrichmentCoordinator(source, undefined, { maxEntries: 4 }),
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
	const coordinator = new EnrichmentCoordinator(source);
	return {
		one,
		two,
		three,
		items,
		source,
		coordinator,
		correspondence: coordinator.correspondence,
		names: new MetadataNameEnrichment(coordinator),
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
	expect(matches.map((item) => item.peer.data.reference.provider)).toEqual([
		"two",
		"three",
	]);
	expect(
		f.correspondence
			.cached(envelope(f.two))
			.map((item) => item.peer.data.reference.provider),
	).toEqual(["one"]);
	f.two.format = "ONA";
	expect(
		f.correspondence
			.cached(envelope(f.one))
			.map((item) => item.peer.data.reference.provider),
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
	const names = new MetadataNameEnrichment(new EnrichmentCoordinator(source));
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

test("EnrichmentCoordinator.resolvePeers supports generic non-title capabilities with onPeerVerified and cache short-circuiting", async () => {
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
		},
		{
			key: "two",
			name: "two",
			version: "test",
			search: true,
			details: true,
			relations: true,
			airing: false,
			streamingLinks: false,
			canonicalEpisodes: false,
		},
		{
			key: "three",
			name: "three",
			version: "test",
			search: true,
			details: true,
			relations: true,
			airing: false,
			streamingLinks: false,
			canonicalEpisodes: false,
		},
	]);

	let fetchedFrom: string | null = null;
	await f.coordinator.resolvePeers(
		envelope(f.one),
		{},
		{},
		{
			capability: "episodes",
			missing: () => (fetchedFrom ? [] : ["episode-1"]),
			canSupply: (provider) => provider.relations,
			onPeerVerified: (match) => {
				fetchedFrom = match.peer.data.reference.provider;
			},
		},
	);
	expect(fetchedFrom).toBe("two");
	expect(f.source.search).not.toHaveBeenCalledWith(
		expect.objectContaining({ provider: "three" }),
		expect.anything(),
	);

	vi.mocked(f.source.search).mockClear();
	vi.mocked(f.source.get).mockClear();
	let reusedFrom: string | null = null;
	await f.coordinator.resolvePeers(
		envelope(f.one),
		{},
		{},
		{
			capability: "episodes",
			missing: () => (reusedFrom ? [] : ["episode-1"]),
			canSupply: (provider) => provider.relations,
			onPeerVerified: (match) => {
				reusedFrom = match.peer.data.reference.provider;
			},
		},
	);
	expect(reusedFrom).toBe("two");
	expect(f.source.search).not.toHaveBeenCalled();
	expect(f.source.get).not.toHaveBeenCalled();
});

const catalogPolicy = {
	capability: "episodes",
	canSupply: (provider: ProviderCapabilities) => provider.canonicalEpisodes,
	eligible: (item: WorkDetails) => !!item.episodeCount,
	alignedEpisodes: true,
};

test("catalog planning reuses title verification lazily and rejects changed evidence", async () => {
	const f = threeProviderFixture();
	const providers = f.source.providers();
	vi.spyOn(f.source, "providers").mockReturnValue(
		providers.map((provider) => ({
			...provider,
			canonicalEpisodes: provider.key === "two",
		})),
	);
	const plan = f.coordinator.plan(f.one.reference, catalogPolicy);
	if (!plan) throw new Error("Expected a single catalog provider");
	expect(f.source.search).not.toHaveBeenCalled();
	expect(f.source.get).not.toHaveBeenCalled();
	await f.names.enrich(envelope(f.one), {}, {}, { titles: ["chinese"] });
	vi.mocked(f.source.search).mockClear();
	vi.mocked(f.source.get).mockClear();
	const result = await plan.resolve(new AbortController().signal);
	if (!result) throw new Error("Expected verified catalog evidence");
	expect(result.reference).toEqual(f.two.reference);
	expect(plan.accepts(result, () => true)).toBe(true);
	f.two.year = 1990;
	expect(plan.accepts(result, () => true)).toBe(false);
	expect(f.source.search).not.toHaveBeenCalled();
	expect(f.source.get).not.toHaveBeenCalled();
});

test("single-provider plans prefer the work source and refuse ambiguous alternatives without requests", async () => {
	const f = threeProviderFixture();
	const providers = f.source.providers().map((provider) => ({
		...provider,
		canonicalEpisodes: provider.key !== "one",
	}));
	vi.spyOn(f.source, "providers").mockReturnValue(providers);
	expect(f.coordinator.plan(f.one.reference, catalogPolicy)).toBeNull();
	const plan = f.coordinator.plan(f.two.reference, catalogPolicy);
	expect(await plan?.resolve(new AbortController().signal)).toEqual({
		reference: f.two.reference,
		signature: null,
	});
	expect(
		plan?.accepts(
			{ reference: f.three.reference, signature: null },
			() => true,
		),
	).toBe(false);
	expect(f.source.search).not.toHaveBeenCalled();
	expect(f.source.get).not.toHaveBeenCalled();
});

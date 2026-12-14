import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { afterEach, expect, test, vi } from "vitest";
import { ApplicationDatabase } from "../../../../src/app/bootstrap/database.js";
import { BangumiProvider } from "../../../../src/integrations/bangumi/metadata.js";
import { BangumiClient } from "../../../../src/integrations/bangumi/public.js";
import { createMetadataModule } from "../../../../src/modules/anime/external-works/metadata/create.js";
import { createIdentityModule } from "../../../../src/modules/identity/create.js";
import { createHttpApp } from "../../../support/http.js";

const logger = pino({ enabled: false });
const signal = () => new AbortController().signal;
const subject = (id = 400602) => ({
	id,
	type: 2,
	name: "葬送のフリーレン",
	name_cn: "葬送的芙莉莲",
	summary: "Story",
	date: "2023-09-29",
	platform: "TV",
	eps: 28,
	total_episodes: 99,
	images: { large: "https://lain.bgm.tv/pic/cover/l/test.jpg", common: "" },
	rating: { score: 8.7 },
	tags: [{ name: "冒险" }],
});
const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
	for (const close of cleanup.splice(0).reverse()) await close();
	vi.useRealTimers();
});
function client(fetcher: typeof fetch) {
	const value = new BangumiClient({ logger, fetch: fetcher });
	cleanup.push(() => value.close());
	return value;
}
function transport() {
	return vi.fn<typeof fetch>(async (input) => {
		const request = input as Request;
		if (request.method === "POST") {
			const url = new URL(request.url);
			return Response.json({
				total: 31,
				limit: Number(url.searchParams.get("limit")),
				offset: Number(url.searchParams.get("offset")),
				data: [subject()],
			});
		}
		return Response.json(subject());
	});
}
test("typed OpenAPI search sends anime filter, pagination and identifying User-Agent", async () => {
	const fetcher = transport();
	const result = await client(fetcher).search("芙莉莲", 2, 10, signal());
	const request = fetcher.mock.calls[0]?.[0] as Request;
	expect(request.url).toBe(
		"https://api.bgm.tv/v0/search/subjects?limit=10&offset=10",
	);
	expect(await request.json()).toEqual({
		keyword: "芙莉莲",
		sort: "match",
		filter: { type: [2] },
	});
	expect(request.headers.get("user-agent")).toMatch(
		/^qw0er\/Anishelf\/.+github.com\/qw0er\/Anishelf/,
	);
	expect(result.hasNextPage).toBe(true);
	expect(result.total).toBe(31);
});
test.each([null, undefined, "2026-01-16"])(
	"search preserves mixed results when an air date is %s",
	async (date) => {
		const provider = new BangumiProvider(
			client(async () =>
				Response.json({
					total: 2,
					limit: 10,
					offset: 0,
					data: [subject(), { ...subject(638133), date }],
				}),
			),
		);
		const result = await provider.search("Frieren", 1, 10, signal());
		expect(result.data.items).toHaveLength(2);
		expect(result.data.items[0]?.year).toBe(2023);
		expect(result.data.items[1]).toMatchObject({
			reference: { id: "638133" },
			year: date ? 2026 : null,
		});
		expect(result.data.total).toBe(2);
		expect(result.data.hasNextPage).toBe(false);
	},
);
test.each([null, undefined])(
	"detail projects an unknown air date %s without inventing a year",
	async (date) => {
		const provider = new BangumiProvider(
			client(async () => Response.json({ ...subject(), date })),
		);
		const result = await provider.get(
			{ provider: "bangumi", mediaType: "anime", id: "400602" },
			signal(),
		);
		expect(result.data).toMatchObject({ year: null, startDate: null });
	},
);
test("the relations API caches and paginates Bangumi anime and external works", async () => {
	const dir = await mkdtemp(join(tmpdir(), "anishelf-bangumi-relations-"));
	cleanup.push(() => rm(dir, { recursive: true, force: true }));
	const database = ApplicationDatabase.openMemory();
	cleanup.push(async () => database.close());
	const related = {
		id: 515759,
		type: 2,
		name: "葬送のフリーレン 第2期",
		name_cn: "葬送的芙莉莲 第二季",
		relation: "续集",
	};
	const fetcher = vi.fn<typeof fetch>(async () =>
		Response.json([
			{
				...related,
				id: 305429,
				type: 1,
				name: "葬送のフリーレン",
				name_cn: "葬送的芙莉莲",
				relation: "书籍",
			},
			related,
			{
				...related,
				id: 459283,
				name: "葬送のフリーレン ～●●の魔法～",
				name_cn: "葬送的芙莉莲 ～●●的魔法～",
				relation: "衍生",
				images: null,
			},
		]),
	);
	const metadata = await createMetadataModule({
		dataDir: dir,
		store: database.metadata,
		bindIdentity: createIdentityModule(database.identity),
		providers: [new BangumiProvider(client(fetcher))],
		defaultProvider: "bangumi",
		artworkHosts: ["lain.bgm.tv"],
		logger,
		titleDisplayPreference: () => "chinese",
	});
	cleanup.push(() => metadata.close());
	const app = createHttpApp({
		config: { host: "localhost", port: 80, publicOrigin: "http://localhost" },
		logger,
		metadata,
	});
	cleanup.push(() => app.close());
	const { id } = metadata.resolveReference("bangumi:anime:400602");
	const url = `/api/metadata/${id}/relations?perPage=2`;
	const first = await app.inject({ url });
	expect(first.statusCode).toBe(200);
	const data = first.json().data;
	const sequel = metadata.resolveReference("bangumi:anime:515759");
	expect(data).toMatchObject({
		page: 1,
		total: 3,
		hasNextPage: true,
		items: [
			{
				type: "书籍",
				external: {
					url: "https://bgm.tv/subject/305429",
					format: "BOOK",
					displayTitle: "葬送的芙莉莲",
				},
			},
			{
				type: "续集",
				work: {
					reference: sequel,
					provider: "bangumi",
					displayTitle: related.name_cn,
				},
			},
		],
	});
	expect(data.items).toHaveLength(2);
	expect(fetcher.mock.calls[0]?.[0]).toMatchObject({
		url: "https://api.bgm.tv/v0/subjects/400602/subjects",
	});
	const cached = await app.inject({ url });
	expect(cached.json().snapshotId).toBe(first.json().snapshotId);
	expect(fetcher).toHaveBeenCalledTimes(1);
	const next = await app.inject({ url: `${url}&page=2` });
	expect(next.json().data).toMatchObject({
		page: 2,
		total: 3,
		hasNextPage: false,
		items: [{ type: "衍生" }],
	});
});

test("invalid search logs field paths without search strings or response bodies", async () => {
	const logs: string[] = [];
	const diagnosticLogger = pino(
		{ level: "warn" },
		{ write: (line) => logs.push(line) },
	);
	const api = new BangumiClient({
		logger: diagnosticLogger,
		fetch: async () =>
			Response.json({
				total: 1,
				limit: 10,
				offset: 0,
				data: [{ ...subject(), date: 2026 }],
			}),
	});
	cleanup.push(() => api.close());
	await expect(
		api.search("private query", 1, 10, signal()),
	).rejects.toMatchObject({
		failure: { code: "invalid-response" },
	});
	expect(logs.map((line) => JSON.parse(line))).toContainEqual(
		expect.objectContaining({
			event: "bangumi.response_invalid",
			operation: "search",
			reason: "schema",
			issues: expect.arrayContaining([
				expect.objectContaining({ path: "/data/0/date" }),
			]),
		}),
	);
	expect(logs.join("")).not.toContain("private query");
	expect(logs.join("")).not.toContain(subject().name);
	expect(logs.join("")).not.toContain(subject().summary);
});
test.each([
	{ limit: 20 },
	{ offset: 10 },
	{ data: Array.from({ length: 11 }, () => subject()) },
	{ data: [{ ...subject(), name: "", name_cn: "" }] },
	{ data: [{ ...subject(), type: 1 }] },
])(
	"search still rejects invalid pagination and subjects: %j",
	async (overrides) => {
		await expect(
			client(async () =>
				Response.json({
					total: 20,
					limit: 10,
					offset: 0,
					data: [subject()],
					...overrides,
				}),
			).search("Frieren", 1, 10, signal()),
		).rejects.toMatchObject({
			failure: { code: "invalid-response" },
		});
	},
);
test.each([
	{
		page: 1,
		total: 120,
		offsets: [0, 20, 40],
		limits: [20, 20, 10],
		count: 50,
	},
	{
		page: 2,
		total: 95,
		offsets: [50, 70, 90],
		limits: [20, 20, 10],
		count: 45,
	},
	{ page: 1, total: 5, offsets: [0], limits: [20], count: 5 },
	{ page: 1, total: 0, offsets: [0], limits: [20], count: 0 },
])(
	"assembles logical pages across the live 20-item cap: %j",
	async ({ page, total, offsets, limits, count }) => {
		vi.useFakeTimers();
		const starts: number[] = [];
		const fetcher = vi.fn<typeof fetch>(async (input) => {
			starts.push(Date.now());
			const url = new URL((input as Request).url);
			const offset = Number(url.searchParams.get("offset"));
			const limit = Math.min(20, Number(url.searchParams.get("limit")));
			return Response.json({
				total,
				limit,
				offset,
				data: Array.from(
					{ length: Math.max(0, Math.min(limit, total - offset)) },
					(_, index) => ({
						...subject(offset + index + 1),
						date: null,
					}),
				),
			});
		});
		const pending = client(fetcher).search("Frieren", page, 50, signal());
		await vi.advanceTimersByTimeAsync(3000);
		const result = await pending;
		expect(result.items).toHaveLength(count);
		expect(result.items.map((item) => item.id)).toEqual(
			Array.from({ length: count }, (_, i) => (page - 1) * 50 + i + 1),
		);
		expect(result).toMatchObject({
			page,
			perPage: 50,
			total,
			hasNextPage: (page - 1) * 50 + count < total,
		});
		const urls = fetcher.mock.calls.map(
			([input]) => new URL((input as Request).url),
		);
		expect(urls.map((url) => Number(url.searchParams.get("offset")))).toEqual(
			offsets,
		);
		expect(urls.map((url) => Number(url.searchParams.get("limit")))).toEqual(
			limits,
		);
		for (let i = 1; i < starts.length; i++)
			expect((starts[i] ?? 0) - (starts[i - 1] ?? 0)).toBeGreaterThanOrEqual(
				1000,
			);
	},
);
test("canceling a multi-request search prevents remaining wire pages", async () => {
	vi.useFakeTimers();
	const controller = new AbortController();
	const fetcher = vi.fn<typeof fetch>(async () => {
		controller.abort();
		return Response.json({
			total: 100,
			limit: 20,
			offset: 0,
			data: Array.from({ length: 20 }, (_, i) => subject(i + 1)),
		});
	});
	await expect(
		client(fetcher).search("Frieren", 1, 50, controller.signal),
	).rejects.toBeDefined();
	await vi.advanceTimersByTimeAsync(3000);
	expect(fetcher).toHaveBeenCalledTimes(1);
});
test("search and detail share a strict one-request-per-second queue", async () => {
	vi.useFakeTimers();
	const fetcher = transport();
	const api = client(fetcher);
	await api.get(400602, signal());
	const next = api.search("Frieren", 1, 10, signal());
	await vi.advanceTimersByTimeAsync(999);
	expect(fetcher).toHaveBeenCalledTimes(1);
	await vi.advanceTimersByTimeAsync(1);
	await next;
	expect(fetcher).toHaveBeenCalledTimes(2);
});
test.each(["120", new Date(Date.now() + 120000).toUTCString()])(
	"429 honors Retry-After %s across different requests",
	async (retryAfter) => {
		vi.useFakeTimers();
		const fetcher = vi.fn<typeof fetch>(
			async () =>
				new Response("slow down", {
					status: 429,
					headers: { "Retry-After": retryAfter },
				}),
		);
		const api = client(fetcher);
		const now = Date.now();
		await expect(api.get(1, signal())).rejects.toMatchObject({
			failure: { code: "rate-limited" },
		});
		await expect(api.search("other", 1, 10, signal())).rejects.toMatchObject({
			failure: { code: "rate-limited", retryAt: expect.any(Number) },
		});
		expect(fetcher).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(120001);
		fetcher.mockImplementation(async () => Response.json(subject()));
		await expect(api.get(400602, signal())).resolves.toMatchObject({
			id: 400602,
		});
		expect(Date.now()).toBeGreaterThan(now + 120000);
	},
);
test("429 without valid Retry-After defaults to one minute, including already queued requests", async () => {
	vi.useFakeTimers();
	const fetcher = vi.fn<typeof fetch>(
		async () =>
			new Response(null, {
				status: 429,
				headers: { "Retry-After": "invalid" },
			}),
	);
	const api = client(fetcher);
	const first = expect(api.get(1, signal())).rejects.toMatchObject({
		failure: { code: "rate-limited" },
	});
	const queued = expect(api.get(2, signal())).rejects.toMatchObject({
		failure: { retryAt: Date.now() + 60000 },
	});
	await first;
	await vi.advanceTimersByTimeAsync(1000);
	await queued;
	expect(fetcher).toHaveBeenCalledTimes(1);
});
test("queued cancellation and shutdown never dispatch canceled requests", async () => {
	vi.useFakeTimers();
	const fetcher = transport();
	const api = client(fetcher);
	await api.get(400602, signal());
	const controller = new AbortController();
	const canceled = expect(api.get(2, controller.signal)).rejects.toBeDefined();
	controller.abort();
	await canceled;
	const stopped = expect(api.get(3, signal())).rejects.toBeDefined();
	await api.close();
	await stopped;
	await vi.advanceTimersByTimeAsync(2000);
	expect(fetcher).toHaveBeenCalledTimes(1);
});
test("running request timeout aborts fetch and releases the queue", async () => {
	vi.useFakeTimers();
	const fetcher = vi.fn<typeof fetch>(
		async (input) =>
			new Promise((_resolve, reject) => {
				const request = input as Request;
				request.signal.addEventListener(
					"abort",
					() => reject(request.signal.reason),
					{ once: true },
				);
			}),
	);
	const api = client(fetcher);
	const timed = expect(api.get(1, signal())).rejects.toMatchObject({
		failure: { code: "unavailable" },
	});
	await vi.advanceTimersByTimeAsync(25_000);
	await timed;
	const request = fetcher.mock.calls[0]?.[0] as Request;
	expect(request.signal.aborted).toBe(true);
});
test.each([
	{ ...subject(), type: 1 },
	{ ...subject(), name: "", name_cn: "" },
	{ ...subject(), rating: { score: 99 } },
	{ ...subject(), id: 9 },
])("rejects invalid detail without caching it", async (raw) => {
	await expect(
		client(async () => Response.json(raw)).get(400602, signal()),
	).rejects.toMatchObject({ failure: { code: "invalid-response" } });
});
test("404 is not retried", async () => {
	const fetcher = vi.fn<typeof fetch>(
		async () => new Response(null, { status: 404 }),
	);
	await expect(client(fetcher).get(9, signal())).rejects.toMatchObject({
		failure: { code: "not-found" },
	});
	expect(fetcher).toHaveBeenCalledTimes(1);
});
test("resolves qualified IDs and supported subject URLs without treating other hosts as Bangumi", () => {
	const provider = new BangumiProvider(client(transport()));
	for (const host of ["bgm.tv", "bangumi.tv", "chii.in"])
		expect(
			provider.resolveReference(`https://${host}/subject/400602`),
		).toMatchObject({ provider: "bangumi", id: "400602" });
	for (const input of [
		"https://evil.test/subject/400602",
		"0",
		"9007199254740992",
		"https://bgm.tv:3000/subject/1",
	])
		expect(provider.resolveReference(input)).toBeNull();
});
test("HTTP caches searches in memory and preserves detail snapshots and project IDs across restart", async () => {
	const dir = await mkdtemp(join(tmpdir(), "anishelf-bangumi-"));
	cleanup.push(() => rm(dir, { recursive: true, force: true }));
	const fetcher = transport();
	const api = client(fetcher);
	const provider = new BangumiProvider(api);
	let database = ApplicationDatabase.open(dir);
	const module = async () =>
		createMetadataModule({
			dataDir: dir,
			store: database.metadata,
			bindIdentity: createIdentityModule(database.identity),
			providers: [provider],
			defaultProvider: "bangumi",
			artworkHosts: ["lain.bgm.tv"],
			logger,
		});
	let metadata = await module();
	const app = createHttpApp({
		config: { host: "localhost", port: 80, publicOrigin: "http://localhost" },
		logger,
		metadata,
	});
	cleanup.push(() => app.close());
	try {
		const url = "/api/metadata/search?query=Frieren";
		const [first, second] = await Promise.all([
			app.inject({ url }),
			app.inject({ url }),
		]);
		expect(first.statusCode).toBe(200);
		expect(second.statusCode).toBe(200);
		expect(fetcher).toHaveBeenCalledTimes(1);
		const work = first.json().data.items[0];
		expect(work.reference.id).toMatch(/^[a-f0-9-]{36}$/);
		expect(work.reference).not.toHaveProperty("provider");
		const resolved = await app.inject({
			url: "/api/metadata/reference?value=https://bgm.tv/subject/400602",
		});
		expect(resolved.json()).toEqual(work.reference);
		const details = await app.inject({
			url: `/api/metadata/${work.reference.id}`,
		});
		expect(details.statusCode).toBe(200);
		expect(details.json().data).toMatchObject({
			reference: work.reference,
			averageScore: 87,
			episodeCount: 28,
			status: null,
			nextAiringEpisode: null,
			startDate: { year: 2023, month: 9, day: 29 },
		});
		expect(fetcher).toHaveBeenCalledTimes(2);
		const otherId = database.identity.identify({
			provider: "anilist",
			mediaType: "anime",
			id: "400602",
		});
		expect(otherId).not.toBe(work.reference.id);
		expect(
			(
				await app.inject({
					url: "/api/metadata/search?provider=unknown&query=Frieren",
				})
			).statusCode,
		).toBe(400);
		await metadata.close();
		database.close();
		database = ApplicationDatabase.open(dir);
		metadata = await module();
		const cached = await metadata.get(work.reference, { cachedOnly: true });
		expect(cached.snapshotId).toBe(details.json().snapshotId);
		await expect(
			metadata.search({ query: "Frieren" }, { cachedOnly: true }),
		).rejects.toMatchObject({ failure: { code: "not-found" } });
		expect(fetcher).toHaveBeenCalledTimes(2);
		const refreshed = await metadata.search({ query: "Frieren" });
		expect(refreshed.data.items[0]?.reference).toEqual(work.reference);
		expect(fetcher).toHaveBeenCalledTimes(3);
	} finally {
		await metadata.close();
		database.close();
	}
});

test("transient upstream errors share a cooldown instead of being retried inline", async () => {
	const fetcher = vi.fn<typeof fetch>(
		async () => new Response(null, { status: 503 }),
	);
	const api = client(fetcher);
	await expect(api.get(1, signal())).rejects.toMatchObject({
		failure: { code: "unavailable", retryAt: expect.any(Number) },
	});
	await expect(api.get(2, signal())).rejects.toMatchObject({
		failure: { code: "unavailable" },
	});
	expect(fetcher).toHaveBeenCalledTimes(1);
});
test("malformed JSON is rejected as invalid metadata", async () => {
	await expect(
		client(async () => new Response("{bad json")).get(1, signal()),
	).rejects.toMatchObject({ failure: { code: "invalid-response" } });
});
test("bounds the request queue and cancels its pending work on shutdown", async () => {
	vi.useFakeTimers();
	const fetcher = transport();
	const api = client(fetcher);
	await api.get(400602, signal());
	const pending = Array.from({ length: 50 }, () =>
		api.get(400602, signal()).catch(() => null),
	);
	await expect(api.get(400602, signal())).rejects.toMatchObject({
		failure: { code: "busy" },
	});
	await api.close();
	await Promise.all(pending);
	expect(fetcher).toHaveBeenCalledTimes(1);
});
test("a failed stale refresh preserves the snapshot and communicates the shared retry time", async () => {
	const dir = await mkdtemp(join(tmpdir(), "anishelf-bangumi-stale-"));
	cleanup.push(() => rm(dir, { recursive: true, force: true }));
	const database = ApplicationDatabase.openMemory();
	cleanup.push(async () => database.close());
	const fetcher = transport();
	const api = client(fetcher);
	const metadata = await createMetadataModule({
		dataDir: dir,
		store: database.metadata,
		bindIdentity: createIdentityModule(database.identity),
		providers: [new BangumiProvider(api)],
		defaultProvider: "bangumi",
		artworkHosts: ["lain.bgm.tv"],
		logger,
	});
	cleanup.push(() => metadata.close());
	const reference = metadata.resolveReference("bangumi:anime:400602");
	const original = await metadata.get(reference);
	const stored = database.metadata.current("bangumi:anime:400602");
	if (!stored) throw new Error("Expected cached snapshot.");
	database.metadata.save({ ...stored, expiresAt: 0 });
	fetcher.mockImplementation(
		async () =>
			new Response(null, { status: 429, headers: { "Retry-After": "120" } }),
	);
	const stale = await metadata.get(reference);
	expect(stale.stale).toBe(true);
	expect(stale.data).toEqual(original.data);
	await vi.waitFor(
		() =>
			expect(metadata.snapshot(original.snapshotId).refreshError?.code).toBe(
				"rate-limited",
			),
		{ timeout: 2500 },
	);
	const retained = await metadata.get(reference);
	expect(retained.snapshotId).toBe(original.snapshotId);
	expect(retained.refreshError?.retryAt).toBeGreaterThan(Date.now() + 110000);
	await expect(metadata.search({ query: "different" })).rejects.toMatchObject({
		failure: { code: "rate-limited" },
	});
	expect(fetcher).toHaveBeenCalledTimes(2);
});

test.each(["search", "detail"])(
	"%s includes explicitly labelled English/romaji and unlabelled aliases",
	async (operation) => {
		const raw = {
			...subject(),
			infobox: [
				{
					key: "别名",
					value: [
						{ v: "Frieren: Beyond Journey's End" },
						{ k: "英文名", v: " Frieren: Beyond Journey's End " },
						{ k: "罗马字", v: "Sousou no Frieren" },
						{ v: "葬送的芙莉蓮" },
						{ v: "Unlabelled Latin alias" },
						{ v: "葬送のフリーレン" },
						{ v: " " },
						{ v: 42 },
						null,
					],
				},
				{ key: "english", value: "Frieren: Beyond Journey's End" },
				{ key: "romaji", value: "Sōsō no Frieren" },
				{ key: "导演", value: "Not a work name" },
				{ key: "别名", value: "Another alias" },
			],
		};
		const provider = new BangumiProvider(
			client(async () =>
				Response.json(
					operation === "detail"
						? raw
						: { total: 1, limit: 10, offset: 0, data: [raw] },
				),
			),
		);
		const titles =
			operation === "detail"
				? (
						await provider.get(
							{ provider: "bangumi", mediaType: "anime", id: "400602" },
							signal(),
						)
					).data.titles
				: (await provider.search("Frieren", 1, 10, signal())).data.items[0]
						?.titles;
		expect(titles).toEqual([
			{ value: "葬送のフリーレン", language: null, kind: "native" },
			{ value: "葬送的芙莉莲", language: "zh-Hans", kind: "alias" },
			{
				value: "Frieren: Beyond Journey's End",
				language: "en",
				kind: "english",
			},
			{ value: "Sousou no Frieren", language: null, kind: "romaji" },
			{ value: "葬送的芙莉蓮", language: null, kind: "alias" },
			{ value: "Unlabelled Latin alias", language: null, kind: "alias" },
			{ value: "Sōsō no Frieren", language: null, kind: "romaji" },
			{ value: "Another alias", language: null, kind: "alias" },
		]);
	},
);

test.each([
	undefined,
	null,
	{},
	[null, {}, { key: "别名", value: { v: "Ignored" } }],
])(
	"missing or unrecognized infobox preserves the primary names (%j)",
	async (infobox) => {
		const provider = new BangumiProvider(
			client(async () => Response.json({ ...subject(), infobox })),
		);
		expect(
			(
				await provider.get(
					{ provider: "bangumi", mediaType: "anime", id: "400602" },
					signal(),
				)
			).data.titles,
		).toHaveLength(2);
	},
);

test("unlabelled English and romanized Wiki names are retained without guessing their language", async () => {
	const provider = new BangumiProvider(
		client(async () =>
			Response.json({
				...subject(),
				infobox: [
					{
						key: "别名",
						value: [
							{ v: "Frieren: Beyond Journey's End" },
							{ v: "Sousou no Frieren" },
							{ v: "葬送的芙莉蓮" },
						],
					},
				],
			}),
		),
	);
	const result = await provider.get(
		{ provider: "bangumi", mediaType: "anime", id: "400602" },
		signal(),
	);
	expect(result.data.titles.slice(2)).toEqual(
		["Frieren: Beyond Journey's End", "Sousou no Frieren", "葬送的芙莉蓮"].map(
			(value) => ({ value, kind: "alias", language: null }),
		),
	);
});

test("episode API shares a paged catalog, localizes on read and keeps the cache on failure", async () => {
	const dir = await mkdtemp(join(tmpdir(), "anishelf-episodes-"));
	cleanup.push(() => rm(dir, { recursive: true, force: true }));
	const db = ApplicationDatabase.openMemory();
	cleanup.push(async () => db.close());
	const rows = [
		{
			id: 1,
			ep: 1,
			sort: 13,
			name: " Origin ",
			name_cn: " 起点 ",
			desc: " First ",
			duration_seconds: 1440,
			airdate: "2026-01-02",
		},
		{ id: 2, ep: 2, name: "Next", duration_seconds: 0, airdate: "2026-02-30" },
		{ id: 3, ep: 3, name: "Duplicate" },
		{ id: 4, ep: 3, name: "Ambiguous" },
		{ id: 5, ep: 3.5, name: "Extra" },
		{ id: 6, sort: 4, name: "Unknown" },
		{ id: 7, ep: 5, name: "Repeated ID" },
		{ id: 7, ep: 6, name: "Repeated ID" },
	].map((row) => ({ ...row, type: 0, subject_id: 400602 }));
	let failed = false;
	const fetcher = vi.fn<typeof fetch>(async (input) => {
		const url = new URL((input as Request).url);
		expect(url.pathname).toBe("/v0/episodes");
		expect(url.searchParams.get("type")).toBe("0");
		if (failed) return new Response(null, { status: 503 });
		const offset = Number(url.searchParams.get("offset"));
		return Response.json({
			total: rows.length,
			limit: 4,
			offset,
			data: rows.slice(offset, offset + 4),
		});
	});
	let language: "chinese" | "native" = "chinese";
	const metadata = await createMetadataModule({
		dataDir: dir,
		store: db.metadata,
		bindIdentity: createIdentityModule(db.identity),
		providers: [new BangumiProvider(client(fetcher))],
		defaultProvider: "bangumi",
		artworkHosts: [],
		logger,
		titleDisplayPreference: () => language,
	});
	cleanup.push(() => metadata.close());
	const app = createHttpApp({
		config: { host: "localhost", port: 80, publicOrigin: "http://localhost" },
		logger,
		metadata,
	});
	cleanup.push(() => app.close());
	const ref = metadata.resolveReference("bangumi:anime:400602");
	const url = `/api/metadata/${ref.id}/episodes`;
	const [first, second] = await Promise.all([
		app.inject({ url }),
		app.inject({ url }),
	]);
	expect(first.statusCode).toBe(200);
	expect(first.json()).toEqual(second.json());
	expect(first.json().data).toEqual({
		unavailable: false,
		items: [
			{
				number: 1,
				title: "起点",
				originalTitle: "Origin",
				description: "First",
				durationSeconds: 1440,
				airDate: "2026-01-02",
			},
			{
				number: 2,
				title: "Next",
				originalTitle: "Next",
				description: null,
				durationSeconds: null,
				airDate: null,
			},
		],
	});
	expect(fetcher).toHaveBeenCalledTimes(2);
	language = "native";
	const cached = await metadata.episodes(ref, { cachedOnly: true });
	expect(cached.data.items[0]?.title).toBe("Origin");
	failed = true;
	const result = await app.inject({ url: `${url}?refresh=true` });
	expect(result.json().data).toEqual(cached.data);
	expect(result.json().refreshError).toMatchObject({ code: "unavailable" });
	expect(fetcher).toHaveBeenCalledTimes(3);
});

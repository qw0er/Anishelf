import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { afterEach, expect, test, vi } from "vitest";
import { ApplicationDatabase } from "../../../../src/app/bootstrap/database.js";
import { createSourcesModule } from "../../../../src/modules/acquisition/sources/create.js";
import {
	SourceError,
	sourcePolicy,
} from "../../../../src/modules/acquisition/sources/domain/model.js";
import { JackettConnection } from "../../../../src/modules/acquisition/sources/jackett/connection.js";
import type {
	SourceInput,
	SourcesApi,
} from "../../../../src/modules/acquisition/sources/public.js";
import type { FeedTransport } from "../../../../src/modules/acquisition/sources/rss/ports.js";

const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
	for (const close of cleanup.splice(0).reverse()) await close();
	vi.restoreAllMocks();
});
const hash = "a".repeat(40);

test("RSS reloads validators and retains entries that rolled off upstream after cache clearing", async () => {
	const directory = await mkdtemp(join(tmpdir(), "anishelf-rss-storage-"));
	cleanup.push(() => rm(directory, { recursive: true, force: true }));
	const dataDir = join(directory, "data");
	const cacheDir = join(directory, "cache");
	const input = { kind: "feed" as const, url: "https://example.org/feed" };
	const logger = pino({ level: "silent" });
	let clock = 1000;
	const xml = (episode: number, btih: string) =>
		`<rss version="2.0"><channel><item><title>Example - ${episode}</title><guid>${episode}</guid><enclosure type="application/x-bittorrent" url="magnet:?xt=urn:btih:${btih}"/></item></channel></rss>`;
	const fetch = vi.fn<FeedTransport["fetch"]>();
	const withSources = async (run: (api: SourcesApi) => Promise<void>) => {
		await mkdir(cacheDir, { recursive: true });
		const database = ApplicationDatabase.open(
			dataDir,
			undefined,
			logger,
			cacheDir,
		);
		try {
			const module = await createSourcesModule({
				dataDir,
				store: database.acquisition,
				logger,
				transport: { fetch, close: async () => {} },
				now: () => clock,
			});
			try {
				await run(module.api);
			} finally {
				await module.runtime.close();
			}
		} finally {
			database.close();
		}
	};
	const lastModified = "Tue, 20 Oct 2026 10:00:00 GMT";
	fetch.mockResolvedValueOnce({ xml: xml(3, hash), etag: "old", lastModified });
	await withSources(async (api) => (await api.fetch(input)).commit(() => {}));
	clock += sourcePolicy.refreshIntervalMs;
	fetch
		.mockResolvedValueOnce({ xml: null, etag: "old", lastModified })
		.mockResolvedValueOnce({
			xml: xml(4, "b".repeat(40)),
			etag: "new",
			lastModified: null,
		});
	await withSources(async (api) => {
		const cached = await api.fetch(input);
		expect(fetch).toHaveBeenLastCalledWith(
			input.url,
			expect.objectContaining({ etag: "old", lastModified }),
			expect.any(AbortSignal),
		);
		expect(cached.snapshot.entries.map((entry) => entry.title)).toEqual([
			"Example - 3",
		]);
		cached.commit(() => {});
		clock += sourcePolicy.refreshIntervalMs;
		const fresh = await api.fetch(input);
		fresh.commit(() => {});
		expect(api.snapshot(input)?.entries.map((entry) => entry.title)).toEqual([
			"Example - 3",
			"Example - 4",
		]);
	});
	await rm(cacheDir, { recursive: true });
	clock += sourcePolicy.refreshIntervalMs;
	fetch.mockResolvedValueOnce({
		xml: xml(5, "c".repeat(40)),
		etag: "rebuilt",
		lastModified: null,
	});
	await withSources(async (api) => {
		const rebuilt = await api.fetch(input);
		expect(fetch).toHaveBeenLastCalledWith(
			input.url,
			expect.objectContaining({ etag: null, lastModified: null }),
			expect.any(AbortSignal),
		);
		rebuilt.commit(() => {});
		expect(api.snapshot(input)?.entries.map((entry) => entry.title)).toEqual([
			"Example - 5",
		]);
	});
});

async function fixture() {
	const directory = await mkdtemp(join(tmpdir(), "anishelf-source-boundary-"));
	cleanup.push(() => rm(directory, { recursive: true, force: true }));
	const database = ApplicationDatabase.openMemory();
	cleanup.push(async () => database.close());
	const fetch = vi.fn(async () => ({
		xml: `<rss version="2.0"><channel><item><title>Example - 03</title><guid>release</guid><enclosure type="application/x-bittorrent" url="magnet:?xt=urn:btih:${hash}"/></item></channel></rss>`,
		etag: "private-validator",
		lastModified: null,
	}));
	const search = vi
		.spyOn(JackettConnection.prototype, "search")
		.mockResolvedValue({
			entries: [
				{
					id: "release",
					observationId: "release",
					title: "Example - 03",
					publishedAt: null,
					hash,
					downloadUrl: null,
					download: { kind: "magnet", uri: `magnet:?xt=urn:btih:${hash}` },
				},
			],
			coverage: { limited: false, reason: null, pages: 1, queries: 1 },
			outcome: "matches",
		});
	vi.spyOn(JackettConnection.prototype, "readTorrent").mockResolvedValue({
		kind: "magnet",
		uri: `magnet:?xt=urn:btih:${hash}`,
	});
	const logs: string[] = [];
	let clock = 1000;
	const module = await createSourcesModule({
		dataDir: directory,
		store: database.acquisition,
		logger: pino({ level: "debug" }, { write: (line) => logs.push(line) }),
		transport: { fetch, close: async () => {} },
		now: () => clock,
	});
	cleanup.push(() => module.runtime.close());
	const connector = await module.api.connector.save({
		generation: module.api.connector.settings().generation,
		url: "http://jackett:9117",
		apiKey: "private-api-key",
		origin: "external",
		providers: ["example"],
	});
	return {
		module,
		database,
		fetch,
		search,
		logs,
		connector,
		advance: (milliseconds = 3600000) => {
			clock += milliseconds;
		},
		now: () => clock,
	};
}

test.each(["feed", "search"] as const)(
	"%s fetches definitions without registration and preserves retries, atomic publication and content",
	async (kind) => {
		const f = await fixture();
		const input: SourceInput =
			kind === "feed"
				? { kind, url: "https://example.org/private/rss?key=private-feed-key" }
				: {
						kind,
						connectionRevision: f.connector.generation,
						providerId: "example",
						titles: ["Example"],
					};
		expect(Object.keys(f.module.api).sort()).toEqual([
			"connector",
			"fetch",
			"isContentCurrent",
			"readContent",
			"snapshot",
			"test",
		]);

		const diagnostic = await f.module.api.test(input);
		expect(diagnostic.entries).toHaveLength(1);
		expect(JSON.stringify(diagnostic)).not.toMatch(
			/downloadUrl|magnet:|private-api-key|private-feed-key|generation/,
		);
		expect(f.database.acquisition.sources()).toEqual([]);
		const count = f.fetch.mock.calls.length + f.search.mock.calls.length;
		const initial = f.module.api.snapshot(input);
		if (!initial) throw new Error("Missing source snapshot");
		const id = initial.id;
		expect(f.fetch.mock.calls.length + f.search.mock.calls.length).toBe(count);
		expect(f.database.acquisition.sources()).toEqual([]);
		expect(initial).toMatchObject({ checkedAt: null, entries: [] });
		const reused = await f.module.api.fetch(input);
		expect(reused.snapshot.entries).toHaveLength(1);
		expect(f.fetch.mock.calls.length + f.search.mock.calls.length).toBe(count);
		f.advance();
		if (kind === "feed")
			f.fetch.mockRejectedValueOnce(new SourceError("upstream_failure"));
		else f.search.mockRejectedValueOnce(new SourceError("upstream_failure"));
		await expect(f.module.api.fetch(input)).rejects.toMatchObject({
			code: "upstream_failure",
		});
		expect(f.module.api.snapshot(input)).toMatchObject({
			checkedAt: null,
			error: "upstream_failure",
			nextAttemptAt: f.now() + 120000,
		});
		const failedCount = f.fetch.mock.calls.length + f.search.mock.calls.length;
		await expect(f.module.api.fetch(input)).rejects.toMatchObject({
			code: "upstream_failure",
		});
		expect(f.fetch.mock.calls.length + f.search.mock.calls.length).toBe(
			failedCount,
		);
		f.advance(120000);
		const prepared = await f.module.api.fetch(input);
		const unpublished = f.module.api.snapshot(id);
		expect(unpublished).toMatchObject({ checkedAt: null, entries: [] });

		const subscription = {
			workKey: "anilist:anime:1",
			feedId: id,
			startEpisode: 1,
			enabled: true,
			revision: "subscription",
		};
		expect(() =>
			prepared.commit(() => {
				f.database.acquisition.saveSubscription(subscription, []);
				throw new Error("candidate storage failed");
			}),
		).toThrow("candidate storage failed");
		expect(f.module.api.snapshot(id)).toEqual(unpublished);
		expect(
			f.database.acquisition.subscription(subscription.workKey),
		).toBeNull();
		prepared.commit(() =>
			f.database.acquisition.saveSubscription(subscription, []),
		);
		expect(f.module.api.snapshot(id)).toEqual(prepared.snapshot);
		const reference = prepared.snapshot.entries[0]?.download;
		if (!reference) throw new Error("Missing content reference");
		expect(f.module.api.isContentCurrent(reference)).toBe(true);
		expect(
			await f.module.api.readContent(reference, new AbortController().signal),
		).toMatchObject({ kind: "magnet" });
		f.advance();
		if (kind === "feed")
			f.fetch.mockRejectedValueOnce(new SourceError("upstream_failure"));
		else f.search.mockRejectedValueOnce(new SourceError("upstream_failure"));
		await expect(f.module.api.fetch(id)).rejects.toMatchObject({
			code: "upstream_failure",
		});
		expect(f.module.api.snapshot(id)).toMatchObject({
			entries: prepared.snapshot.entries,
			checkedAt: prepared.snapshot.checkedAt,
			error: "upstream_failure",
			nextAttemptAt: f.now() + 120000,
		});
		expect(f.logs.join("")).not.toMatch(
			/private-api-key|private-feed-key|private-validator/,
		);
		if (kind === "search") {
			await f.module.api.connector.clear(f.connector.generation);
			expect(f.module.api.isContentCurrent(reference)).toBe(false);
			await expect(f.module.api.fetch(id)).rejects.toMatchObject({
				code: "source_conflict",
			});
		}
	},
);

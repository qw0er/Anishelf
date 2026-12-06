import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { afterEach, expect, test, vi } from "vitest";
import { ApplicationDatabase } from "../../../../src/app/bootstrap/database.js";
import type { ManifestPreview } from "../../../../src/modules/acquisition/manifest-preview.js";
import { createSourcesModule } from "../../../../src/modules/acquisition/sources/create.js";
import { JackettConnection } from "../../../../src/modules/acquisition/sources/jackett/connection.js";
import { SourceError } from "../../../../src/modules/acquisition/sources/public.js";
import { SubscriptionsApplication } from "../../../../src/modules/acquisition/subscriptions/application/application.js";
import type {
	AcquisitionTarget,
	ReleaseAssessmentApi,
} from "../../../../src/modules/anime/public.js";
import {
	frierenSeasonPackFixture,
	loadReleaseCorpus,
} from "../../../support/anime-release-corpus.js";

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
	for (const close of cleanup.splice(0).reverse()) await close();
	vi.restoreAllMocks();
});
const workKey = "anilist:anime:1";
const attributes = {
	subtitleLanguages: [],
	subtitleFormats: [],
	resolutions: [1080],
	videoCodecs: [],
	sources: [],
	releaseGroups: [],
	revision: 1,
};
const target: AcquisitionTarget = {
	searchTitles: ["Frieren Season 2", "Sousou no Frieren Season 2"],
	work: {
		reference: { id: "1" },
		snapshotId: "snapshot",
		titles: ["Frieren Season 2", "Sousou no Frieren Season 2"],
		year: 2026,
		format: "TV",
		episodeCount: 12,
		season: "2",
		part: null,
	},
	availableEpisodes: [],
	revision: "metadata",
};
async function fixture(manifestPreview?: Pick<ManifestPreview, "preview">) {
	const directory = await mkdtemp(
		join(tmpdir(), "anishelf-subscription-search-"),
	);
	cleanup.push(() => rm(directory, { recursive: true, force: true }));
	const db = ApplicationDatabase.openMemory();
	cleanup.push(() => db.close());
	const logs: string[] = [];
	const logger = pino({ level: "debug" }, { write: (line) => logs.push(line) });
	const search = vi
		.spyOn(JackettConnection.prototype, "search")
		.mockImplementation(async (plan) => ({
			entries:
				plan.indexerId === "first"
					? []
					: [
							{
								id: "release",
								observationId: "release",
								title: "Frieren Season 2 - 03",
								publishedAt: null,
								hash: "a".repeat(40),
								downloadUrl: null,
								download: {
									kind: "magnet",
									uri: `magnet:?xt=urn:btih:${"a".repeat(40)}`,
								},
							},
						],
			coverage: {
				limited: true,
				reason: "missing_pagination",
				pages: 1,
				queries: 1,
			},
			outcome: plan.indexerId === "first" ? "no_match" : "matches",
		}));
	let now = 1000000;
	const sources = await createSourcesModule({
		now: () => now,
		dataDir: directory,
		logger,
		store: db.acquisition,
	});
	cleanup.push(() => sources.runtime.close());
	await sources.api.connector.save({
		generation: sources.api.connector.settings().generation,
		url: "http://jackett:9117",
		apiKey: "private-key",
		origin: "external",
		providers: ["first", "second", "third"],
	});
	const anime = {
		target: vi.fn(async () => target),
		assessReleaseTitle: vi.fn<ReleaseAssessmentApi["assessReleaseTitle"]>(
			(title) => ({
				attributes,
				episode: 3,
				eligible: !title.includes("Wrong"),
				inspectionCandidate: !title.includes("Wrong"),
				reasons: title.includes("Wrong") ? ["identity_unconfirmed"] : [],
				version: "v1",
			}),
		),
	};
	const subscriptions = new SubscriptionsApplication({
		store: db.acquisition,
		sources: sources.api,
		anime,
		...(manifestPreview
			? {
					manifestPreview: {
						...manifestPreview,
						supportsSelection: async () => true,
					},
				}
			: {}),
		downloads: async () => [],
		logger,
		now: () => now,
	});
	cleanup.push(() => subscriptions.close());
	return {
		db,
		sources,
		search,
		subscriptions,
		anime,
		logs,
		advance: () => {
			now += 3600000;
		},
	};
}
const input = { workKey, revision: null, startEpisode: 1 };

test("discovery checks configured sites in order, preserves title ordinals and never publishes or grants permission", async () => {
	const f = await fixture();
	const result = await f.subscriptions.search(input);
	expect(result.source).toMatchObject({
		kind: "search",
		providerId: "second",
		titles: target.work.titles,
	});
	expect(
		result.attempts.map((value) => [value.providerId, value.outcome]),
	).toEqual([
		["first", "no_match"],
		["second", "matched"],
	]);
	expect(result.attempts[0]?.limited).toBe(true);
	expect(result.releases[0]?.waiting).toBe(true);
	expect(f.search.mock.calls.map(([plan]) => plan.indexerId)).toEqual([
		"first",
		"second",
	]);
	expect(f.db.acquisition.subscription(workKey)).toBeNull();
	expect(f.db.acquisition.authorization(workKey)).toBeNull();
	expect(
		f.db.acquisition
			.sources()
			.every(
				(row) =>
					row.snapshot?.entries.length === 0 &&
					row.snapshot?.checkedAt === null,
			),
	).toBe(true);
	expect(f.db.acquisition.candidates(workKey)).toEqual([]);
	expect(JSON.stringify(result) + f.logs.join("")).not.toMatch(
		/private-key|magnet:|observationId|downloadUrl/,
	);
});

test("a complete no-match refresh searches alternate sites and keeps the bound source", async () => {
	const f = await fixture();
	const result = await f.subscriptions.search(input);
	const saved = await f.subscriptions.save({
		...input,
		source: result.source,
		target: null,
	});
	expect(saved.subscription).toMatchObject({
		sourceKind: "search",
		source: "second",
		checkedAt: null,
	});
	expect(f.search).toHaveBeenCalledTimes(2);
	await f.subscriptions.refresh(workKey, saved.subscription?.revision ?? "");
	expect(f.db.acquisition.candidates(workKey)).toHaveLength(1);
	const stored = f.db.acquisition.subscription(workKey);
	f.advance();
	f.search.mockResolvedValue({
		entries: [],
		coverage: { limited: false, reason: null, pages: 1, queries: 1 },
		outcome: "no_match",
	});
	await f.subscriptions.refresh(workKey, saved.subscription?.revision ?? "");
	expect(f.search.mock.calls.map(([plan]) => plan.indexerId)).toEqual([
		"first",
		"second",
		"third",
		"second",
		"first",
		"third",
	]);
	expect(f.db.acquisition.subscription(workKey)?.sourceInput).toEqual(
		stored?.sourceInput,
	);
	expect(f.db.acquisition.authorization(workKey)).toBeNull();
});

function episodeRelease(
	episode: number,
	title: string,
	hash: string,
	seeders: number,
) {
	return {
		id: String(episode),
		observationId: String(episode),
		title: `Frieren Season 2 - ${episode} ${title}`,
		publishedAt: null,
		hash,
		seeders,
		seedersObservedAt: 1_000_000,
		downloadUrl: null,
		download: { kind: "magnet" as const, uri: `magnet:?xt=urn:btih:${hash}` },
	};
}

test("bound checks keep waiting episodes on the primary site and rank alternate releases for the missing episode", async () => {
	const f = await fixture();
	const primary = episodeRelease(3, "Primary", "a".repeat(40), 1);
	const alternate = episodeRelease(4, "Alternate", "b".repeat(40), 5);
	const duplicate = episodeRelease(4, "More seeds", alternate.hash, 20);
	f.anime.target.mockResolvedValue({
		...target,
		work: { ...target.work, episodeCount: 4 },
		airing: {
			status: "FINISHED",
			nextEpisode: null,
			fetchedAt: 1_000_000,
			stale: false,
			refreshError: false,
		},
	});
	f.anime.assessReleaseTitle.mockImplementation((title) => ({
		attributes,
		episode: Number(/ - (\d+)/.exec(title)?.[1]),
		eligible: true,
		inspectionCandidate: true,
		reasons: [],
		version: "v1",
	}));
	f.search.mockImplementation(async ({ indexerId }) => ({
		entries:
			indexerId === "first"
				? [primary]
				: [
						episodeRelease(3, "Other site", "c".repeat(40), 99),
						indexerId === "second" ? alternate : duplicate,
					],
		coverage: { limited: false, reason: null, pages: 1, queries: 1 },
		outcome: "matches",
	}));
	const saved = await f.subscriptions.save({
		...input,
		startEpisode: 3,
		target: null,
		source: {
			kind: "search",
			providerId: "first",
			connectionRevision: f.sources.api.connector.settings().generation,
			titles: target.searchTitles,
		},
	});
	const revision = saved.subscription?.revision ?? "";
	const initial = await f.subscriptions.refresh(workKey, revision);
	expect(initial.candidates.find(({ episode }) => episode === 3)).toMatchObject(
		{
			title: primary.title,
			reasons: ["waiting_for_level"],
		},
	);
	expect(
		initial.candidates.filter(({ episode }) => episode === 3),
	).toHaveLength(1);
	expect(
		initial.candidates.find(({ reasons }) =>
			reasons.includes("duplicate_release"),
		)?.title,
	).toBe(alternate.title);
	const waiting = initial.candidates.find(
		({ title }) => title === duplicate.title,
	);
	expect(waiting?.reasons).toEqual(["waiting_for_level"]);
	f.advance();
	const feedId = initial.subscription?.feedId;
	if (!feedId) throw new Error("Missing bound source.");
	await f.subscriptions.refreshSource(feedId);
	const checked = f.subscriptions.get(workKey);
	expect(
		checked.candidates
			.filter(({ status }) => status === "selected")
			.map(({ title }) => title),
	).toEqual([primary.title, duplicate.title]);
	const selected = f.db.acquisition
		.candidates(workKey)
		.find(({ title }) => title === duplicate.title);
	const source = selected?.selection?.source;
	expect(
		source &&
			f.subscriptions.selection().release(source.feedId, source.entryId)?.hash,
	).toBe(duplicate.hash);
	expect(checked.subscription?.source).toBe("first");
});

test.each(["missing pagination", "resumable", "failed"] as const)(
	"a bound check handles alternate sites when coverage is %s",
	async (mode) => {
		const f = await fixture();
		const saved = await f.subscriptions.save({
			...input,
			startEpisode: 3,
			target: null,
			source: {
				kind: "search",
				providerId: "first",
				connectionRevision: f.sources.api.connector.settings().generation,
				titles: target.searchTitles,
			},
		});
		if (mode === "failed")
			f.search.mockRejectedValue(new SourceError("upstream_failure"));
		if (mode === "resumable")
			f.search.mockResolvedValue({
				entries: [],
				outcome: "no_match",
				coverage: {
					limited: true,
					reason: "missing_pagination",
					pages: 1,
					queries: 1,
					resumable: true,
				},
			});
		const checked = await f.subscriptions.refresh(
			workKey,
			saved.subscription?.revision ?? "",
		);
		expect(f.search.mock.calls.map(([plan]) => plan.indexerId)).toEqual(
			mode === "missing pagination" ? ["first", "second", "third"] : ["first"],
		);
		expect(checked.subscription?.error).toBe(
			mode === "failed" ? "upstream_failure" : "discovery_unavailable",
		);
	},
);

test("an unverified pack leaves the bound source coverage unknown", async () => {
	const pack = frierenSeasonPackFixture(await loadReleaseCorpus());
	const f = await fixture({ preview: async () => [{ code: "rate_limited" }] });
	f.anime.target.mockResolvedValue(pack.target);
	f.anime.assessReleaseTitle.mockImplementation(pack.assessReleaseTitle);
	f.search.mockResolvedValue({
		entries: [
			{
				...episodeRelease(3, "", "a".repeat(40), 1),
				title: pack.title,
			},
		],
		coverage: { limited: false, reason: null, pages: 1, queries: 1 },
		outcome: "matches",
	});
	const saved = await f.subscriptions.save({
		...input,
		target: null,
		source: {
			kind: "search",
			providerId: "first",
			connectionRevision: f.sources.api.connector.settings().generation,
			titles: pack.target.searchTitles,
		},
	});
	const checked = await f.subscriptions.refresh(
		workKey,
		saved.subscription?.revision ?? "",
	);
	expect(f.search.mock.calls.map(([plan]) => plan.indexerId)).toEqual([
		"first",
	]);
	expect(checked.subscription?.error).toBe("discovery_unavailable");
	expect(checked.candidates[0]?.reasons).toContain("rate_limited");
});

test("discovery continues past a site offering only a suspected pack", async () => {
	const f = await fixture();
	const pack = frierenSeasonPackFixture(await loadReleaseCorpus());
	const singleTitle = "[G] Sousou no Frieren S2 - E03 [1080p]";
	f.anime.target.mockResolvedValue(pack.target);
	f.anime.assessReleaseTitle.mockImplementation(pack.assessReleaseTitle);
	f.search.mockImplementation(async ({ indexerId }) => {
		const first = indexerId === "first";
		const hash = (first ? "b" : "a").repeat(40);
		return {
			entries: [
				{
					id: indexerId,
					observationId: indexerId,
					title: first ? pack.title : singleTitle,
					publishedAt: null,
					hash,
					downloadUrl: null,
					download: { kind: "magnet", uri: `magnet:?xt=urn:btih:${hash}` },
				},
			],
			coverage: { limited: false, reason: null, pages: 1, queries: 1 },
			outcome: "matches",
		};
	});

	const result = await f.subscriptions.search(input);
	expect(result.attempts).toMatchObject([
		{
			providerId: "first",
			outcome: "no_eligible",
			reasons: ["pack_requires_inspection"],
		},
		{ providerId: "second", outcome: "matched" },
	]);
	expect(result.source?.providerId).toBe("second");
	expect(result.releases).toMatchObject([{ title: singleTitle, episode: 3 }]);
});

test("identity uncertainty and episode scope cannot select a source", async () => {
	const f = await fixture();
	f.anime.assessReleaseTitle.mockReturnValue({
		attributes,
		episode: 3,
		eligible: false,
		inspectionCandidate: false,
		reasons: ["identity_unconfirmed"],
		version: "v1",
	});
	const uncertain = await f.subscriptions.search(input);
	expect(uncertain.source).toBeNull();
	expect(uncertain.attempts.at(-1)?.reasons).toContain("identity_unconfirmed");
	expect(uncertain.attempts.at(-1)?.outcome).toBe("no_eligible");
	f.anime.assessReleaseTitle.mockReturnValue({
		attributes,
		episode: 3,
		eligible: true,
		inspectionCandidate: true,
		reasons: [],
		version: "v1",
	});
	const scoped = await f.subscriptions.search({ ...input, startEpisode: 4 });
	expect(scoped.source).toBeNull();
});

test("pack-only subscription discovery can inspect a prepared release without publishing it", async () => {
	const pack = frierenSeasonPackFixture(await loadReleaseCorpus());
	const hash = "b".repeat(40);
	const magnet = `magnet:?xt=urn:btih:${hash}`;
	const preview = vi.fn<ManifestPreview["preview"]>(
		async ({ candidates, signal }) => {
			expect(candidates).toHaveLength(1);
			const found = candidates[0];
			const reference = found?.entry.download;
			if (!found || !reference) throw new Error("Missing pack reference.");
			const content = found.publication.content;
			expect(content?.isContentCurrent(reference)).toBe(true);
			await expect(content?.readContent(reference, signal)).resolves.toEqual({
				kind: "magnet",
				uri: magnet,
			});
			await expect(
				content?.readContent("foreign-locator", signal),
			).rejects.toMatchObject({
				code: "download_missing",
			});
			return [];
		},
	);
	const f = await fixture({ preview });
	f.anime.target.mockResolvedValue(pack.target);
	f.anime.assessReleaseTitle.mockImplementation(pack.assessReleaseTitle);
	f.search.mockImplementation(async ({ indexerId }) => ({
		entries:
			indexerId === "first"
				? [
						{
							id: "pack",
							observationId: "pack",
							title: pack.title,
							hash,
							publishedAt: null,
							downloadUrl: null,
							download: { kind: "magnet", uri: magnet },
						},
					]
				: [],
		coverage: { limited: false, reason: null, pages: 1, queries: 1 },
		outcome: indexerId === "first" ? "matches" : "no_match",
	}));
	expect(await f.subscriptions.search(input)).toMatchObject({
		source: null,
		releases: [],
	});
	expect(preview).toHaveBeenCalledWith(
		expect.objectContaining({ scope: { startEpisode: 1 } }),
	);
	expect(
		f.db.acquisition
			.sources()
			.every((source) => !source.snapshot?.entries.length),
	).toBe(true);
	expect(f.db.acquisition.authorization(workKey)).toBeNull();
});

test("coverage can bind a later pack-only provider while a saved source stays pinned", async () => {
	const pack = frierenSeasonPackFixture(await loadReleaseCorpus());
	const hash = "b".repeat(40);
	const files = ["01.mkv", "02.mkv", "03.mkv"].map((name, index) => ({
		index,
		path: `Season 2/${name}`,
		sizeBytes: 100,
	}));
	const f = await fixture({
		preview: async ({ candidates, target }) =>
			candidates.map(({ entry }) => ({
				code: null,
				manifest: { hash, indexSource: "client", files },
				coverage: pack.mapReleaseFiles(entry.title, target, files),
				selectableEpisodes: [1, 2, 3],
			})),
	});
	f.anime.target.mockResolvedValue(pack.target);
	f.anime.assessReleaseTitle.mockImplementation(pack.assessReleaseTitle);
	const single = {
		id: "single",
		observationId: "single",
		title: "[SubsPlease] Sousou no Frieren S2 - 03 (1080p)",
		hash: "a".repeat(40),
	};
	const season = { id: "pack", observationId: "pack", title: pack.title, hash };
	f.search.mockImplementation(async ({ indexerId }) => ({
		entries: [indexerId === "first" ? single : season].map((entry) => ({
			...entry,
			publishedAt: null,
			downloadUrl: null,
			download: { kind: "magnet", uri: `magnet:?xt=urn:btih:${entry.hash}` },
		})),
		coverage: { limited: false, reason: null, pages: 1, queries: 1 },
		outcome: "matches",
	}));
	const result = await f.subscriptions.search(input);
	expect(result.source?.providerId).toBe("second");
	expect(result.attempts.map(({ episodes }) => episodes)).toEqual([
		[3],
		[1, 2, 3],
		[1, 2, 3],
	]);
	const saved = await f.subscriptions.save({
		...input,
		target: null,
		source: {
			kind: "search",
			providerId: "first",
			connectionRevision: f.sources.api.connector.settings().generation,
			titles: pack.target.searchTitles,
		},
	});
	const revision = saved.subscription?.revision;
	if (!revision) throw new Error("Missing pinned subscription.");
	f.search.mockClear();
	f.advance();
	await f.subscriptions.refresh(workKey, revision);
	expect(f.search.mock.calls.map(([plan]) => plan.indexerId)).toEqual([
		"first",
		"second",
		"third",
	]);
	const checked = f.subscriptions.get(workKey);
	expect(checked.subscription?.source).toBe("first");
	expect(
		checked.candidates
			.filter(
				({ reasons, status }) =>
					status === "selected" || reasons.includes("waiting_for_level"),
			)
			.map(({ episode, title }) => [episode, title]),
	).toEqual([
		[1, pack.title],
		[2, pack.title],
		[3, single.title],
	]);
});

test("provider failures are explained while later configured sites may still qualify", async () => {
	const f = await fixture();
	f.search.mockRejectedValueOnce(new SourceError("authentication_failed"));
	const result = await f.subscriptions.search(input);
	expect(result.attempts[0]).toMatchObject({
		providerId: "first",
		outcome: "unavailable",
		code: "authentication_failed",
	});
	expect(result.source?.providerId).toBe("second");
});

test("a changed connector rejects a previously returned choice", async () => {
	const f = await fixture();
	const result = await f.subscriptions.search(input);
	await f.sources.api.connector.clear(
		f.sources.api.connector.settings().generation,
	);
	await expect(
		f.subscriptions.save({ ...input, source: result.source, target: null }),
	).rejects.toMatchObject({ code: "ACQUISITION_CONFLICT" });
	expect(f.db.acquisition.subscription(workKey)).toBeNull();
});

test("a late search response cannot replace an edited subscription and duplicate searches are bounded", async () => {
	const f = await fixture();
	let done: (() => void) | undefined;
	f.search.mockImplementationOnce(async () => {
		await new Promise<void>((resolve) => {
			done = resolve;
		});
		return {
			entries: [],
			coverage: { limited: false, reason: null, pages: 1, queries: 1 },
			outcome: "no_match",
		};
	});
	const pending = f.subscriptions.search(input);
	await vi.waitFor(() => expect(done).toBeTypeOf("function"));
	expect(() => f.subscriptions.search(input)).toThrow("busy");
	await f.subscriptions.save({
		...input,
		source: { kind: "feed", url: "https://example.org/rss" },
		target: null,
	});
	done?.();
	await expect(pending).rejects.toMatchObject({ code: "ACQUISITION_CONFLICT" });
	expect(f.db.acquisition.subscription(workKey)?.sourceInput?.kind).toBe(
		"feed",
	);
});

test("subscription discovery sends prepared multilingual queries instead of arbitrary aliases", async () => {
	const f = await fixture();
	const selected = ["Romaji", "English", "原名", "中文名"];
	f.anime.target.mockResolvedValue({
		...target,
		searchTitles: selected,
		work: {
			...target.work,
			titles: ["Unrelated alias", ...target.work.titles],
		},
	});
	const result = await f.subscriptions.search(input);
	expect(result.source).toMatchObject({ kind: "search", titles: selected });
	expect(f.search.mock.calls.length).toBeGreaterThan(0);
	for (const [plan] of f.search.mock.calls)
		expect(plan.titles).toEqual(selected);
});

test("subscription inventory includes saved manual intent and tolerates unavailable titles without discovery", async () => {
	const f = await fixture();
	expect(await f.subscriptions.list()).toEqual([]);
	await f.subscriptions.save({
		...input,
		source: { kind: "automatic" },
		target: null,
	});
	expect(await f.subscriptions.list()).toMatchObject([
		{
			title: "Frieren Season 2",
			view: { subscription: { workKey, startEpisode: 1 } },
		},
	]);
	f.anime.target.mockRejectedValueOnce(new Error("offline"));
	expect(await f.subscriptions.list()).toMatchObject([{ title: workKey }]);
	expect(f.search).not.toHaveBeenCalled();
});

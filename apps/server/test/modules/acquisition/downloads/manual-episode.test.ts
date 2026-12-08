import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type {
	EpisodeBatchResult,
	ManualBatchPreviewResult,
	ManualEpisodePreviewResult,
} from "@anishelf/contracts/http";
import { toTorrentFile } from "parse-torrent";
import { afterEach, expect, test, vi } from "vitest";
import { registerDownloadRoutes } from "../../../../src/modules/acquisition/downloads/http/downloads.js";
import { JackettConnection } from "../../../../src/modules/acquisition/sources/jackett/connection.js";
import {
	type TorrentClient,
	TorrentError,
	type TorrentManifest,
} from "../../../../src/modules/acquisition/torrent-clients/public.js";
import { createHttpApp } from "../../../support/http.js";
import {
	cleanup,
	fixture,
	fixturePath,
	hash,
	key,
	logger,
	setupTestLifecycle,
} from "./support/acquisition-downloads-fixture.js";

setupTestLifecycle();
afterEach(() => vi.restoreAllMocks());
const magnet = {
	kind: "magnet",
	uri: `magnet:?xt=urn:btih:${hash}&tr=https%3A%2F%2Fexample.org%2Fprivate`,
} as const;
const paths = [
	"Batch/Other - 19.mkv",
	"Batch/Other - 19.zh.ass",
	"Batch/Frieren - 03.mkv",
];
const target = { workKey: key, episode: 3 } as const;

async function setup() {
	const f = await fixture(true);
	f.db.acquisition.remove(
		key,
		f.db.acquisition.subscription(key)?.revision ?? "",
	);
	await f.configure();
	f.probe.mockResolvedValue({
		version: "5.2.0",
		incompleteDirectory: fixturePath("incomplete"),
		selectiveFiles: true,
	});
	const files = paths.map((path, index) => ({ index, path, sizeBytes: 100 }));
	const priorities = files.map(() => 0);
	const inspect = vi.fn<NonNullable<TorrentClient["inspectMetadata"]>>(
		async ({ expectedHash }) =>
			({
				hash: expectedHash,
				indexSource: "client",
				files,
			}) satisfies TorrentManifest,
	);
	f.client.inspectMetadata = inspect;
	f.client.enableFiles = vi.fn(async (_hash, indices) => {
		for (const index of indices) priorities[index] = 1;
	});
	vi.spyOn(f.client, "files").mockImplementation(async () =>
		files.map((file) => ({
			...file,
			priority: priorities[file.index] ?? 0,
			selected: priorities[file.index] === 1,
			progress: f.state.task?.progress === 1 ? 1 : 0,
		})),
	);
	const add = f.add.getMockImplementation();
	if (!add) throw new Error("Missing downloader fixture.");
	f.add.mockImplementation(async (input, signal) => {
		if (!input.fileSelection) throw new Error("Missing file selection.");
		priorities.splice(0, priorities.length, ...input.fileSelection.priorities);
		await add(input, signal);
		if (f.state.task) {
			f.state.task.hash = input.fileSelection.hash;
			f.state.task.v1Hash = input.fileSelection.hash;
			f.state.task.contentPath = join(input.savePath, "Batch");
		}
	});
	f.anime.assessReleaseTitle.mockImplementation((title) => ({
		episode: title.includes("Frieren - 03") ? 3 : 19,
		eligible: title.includes("Frieren - 03"),
		inspectionCandidate: false,
		reasons: [],
		version: "1",
	}));
	const preview = async (episode = 3) => {
		const value = await f.worker.previewManualEpisode({
			workKey: key,
			episode,
			source: magnet,
		});
		if (value.code !== null) throw new Error(value.code);
		return value;
	};
	return { f, inspect, preview, priorities };
}

test("an uploaded torrent persists across restart and imports only the manually mapped video and subtitle", async () => {
	const { f, inspect, priorities } = await setup();
	const bytes = Buffer.from(
		toTorrentFile({
			infoHash: "",
			announce: ["https://example.org/private"],
			urlList: [],
			info: {
				name: Buffer.from("Batch"),
				files: paths.map((path) => ({
					path: [Buffer.from(path.split("/")[1] ?? "")],
					length: 100,
				})),
				"piece length": 16384,
				pieces: Buffer.alloc(20),
			},
		}),
	);
	const app = createHttpApp({
		config: { host: "127.0.0.1", port: 0 },
		logger,
	});
	registerDownloadRoutes(app, f.worker);
	cleanup.push(() => app.close());
	const address = await app.listen({ host: "127.0.0.1", port: 0 });
	const response = await fetch(
		`${address}/api/acquisition/downloads/episodes/manual/preview`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				...target,
				source: { kind: "torrent", base64: bytes.toString("base64") },
			}),
		},
	);
	expect(response.status).toBe(200);
	const preview = (await response.json()) as ManualEpisodePreviewResult;
	expect(preview).toMatchObject({
		code: null,
		workTitle: "Frieren",
		episode: 3,
		videos: [
			{ index: 0, suggested: false, subtitles: [paths[1]] },
			{ index: 2, suggested: true },
		],
	});
	expect(f.add).not.toHaveBeenCalled();
	expect(f.worker.activity(key).items).toEqual([]);
	if (preview.code !== null) throw new Error(preview.code);
	const command = {
		previewId: preview.previewId,
		videoIndex: 0,
		commandId: randomUUID(),
	};
	const accepted = await app.inject({
		method: "POST",
		url: "/api/acquisition/downloads/episodes/manual",
		payload: command,
	});
	expect(accepted.statusCode).toBe(200);
	const { intentId } = accepted.json();
	expect(JSON.stringify(f.worker.activity(key))).not.toContain("example.org");
	expect(await f.worker.requestManualEpisode(command)).toEqual({
		accepted: true,
		intentId,
		existing: true,
	});
	await expect(
		f.worker.requestManualEpisode({ ...command, videoIndex: 2 }),
	).rejects.toMatchObject({ code: "ACQUISITION_CONFLICT" });
	await f.restart();
	await f.worker.tick();
	expect(priorities).toEqual([1, 1, 0]);
	expect(inspect.mock.calls[1]?.[0].source).toMatchObject({
		torrent: new Uint8Array(bytes),
	});
	f.complete();
	await f.worker.tick();
	expect(f.ingestion.ingest).toHaveBeenCalledExactlyOnceWith(
		key,
		3,
		expect.objectContaining({
			relativePath: expect.stringContaining("Other - 19.mkv"),
		}),
		expect.any(AbortSignal),
		expect.objectContaining({
			target: expect.objectContaining({ episode: 3 }),
			intentId,
		}),
		expect.any(Object),
	);
	expect(f.worker.activity(key).items[0]).toMatchObject({
		id: intentId,
		state: "available",
	});
});

test("a hand-picked magnet replaces the unsubmitted failed search and retries the same file", async () => {
	const { f, priorities } = await setup();
	await f.sources.connector.save({
		generation: f.sources.connector.settings().generation,
		url: "http://jackett:9117",
		apiKey: "test-key",
		origin: "external",
		providers: ["first"],
	});
	vi.spyOn(JackettConnection.prototype, "search").mockResolvedValue({
		entries: [],
		coverage: { limited: false, reason: null, pages: 1, queries: 1 },
		outcome: "no_match",
	});
	const original = await f.worker.requestEpisode({
		...target,
		commandId: randomUUID(),
	});
	await f.worker.tick();
	const [failed] = f.worker.activity(key).items;
	expect(failed).toMatchObject({
		id: original.intentId,
		state: "blocked",
		canSupplyManualSource: true,
	});
	if (!failed) throw new Error("Missing failed search.");
	const preview = await f.worker.previewManualEpisode({
		...target,
		task: { id: failed.id, revision: failed.revision },
		source: magnet,
	});
	if (preview.code !== null) throw new Error(preview.code);
	const result = await f.worker.requestManualEpisode({
		previewId: preview.previewId,
		videoIndex: 2,
		commandId: randomUUID(),
	});
	expect(result.intentId).toBe(original.intentId);
	expect(f.worker.activity(key).items).toHaveLength(1);
	f.add.mockRejectedValueOnce(new TorrentError("rejected", "rejected"));
	await f.worker.tick();
	const [blocked] = f.worker.activity(key).items;
	if (!blocked) throw new Error("Missing rejected transfer.");
	expect(blocked).toMatchObject({
		state: "blocked",
		error: "downloader_rejected",
		canRetryAcquisition: true,
	});
	f.worker.retry(blocked.id, blocked.revision, randomUUID(), "acquisition");
	await f.worker.tick();
	expect(priorities).toEqual([0, 0, 1]);
	expect(f.add).toHaveBeenLastCalledWith(
		expect.objectContaining({ source: { magnet: magnet.uri } }),
		expect.any(AbortSignal),
	);
	expect(f.worker.activity(key).items[0]).toMatchObject({
		id: original.intentId,
		state: "bound",
	});
});

test("expired previews reserve nothing and competing commands join the same episode task", async () => {
	const { f, preview } = await setup();
	const expired = await preview();
	f.advance();
	await expect(
		f.worker.requestManualEpisode({
			previewId: expired.previewId,
			videoIndex: 0,
			commandId: randomUUID(),
		}),
	).rejects.toMatchObject({ code: "ACQUISITION_CONFLICT" });
	expect(f.worker.activity(key).items).toEqual([]);
	const [first, second] = await Promise.all([preview(), preview()]);
	const results = await Promise.all(
		[first, second].map(({ previewId }) =>
			f.worker.requestManualEpisode({
				previewId,
				videoIndex: 0,
				commandId: randomUUID(),
			}),
		),
	);
	expect(results[0]?.intentId).toBe(results[1]?.intentId);
	expect(results.map(({ existing }) => existing).sort()).toEqual([false, true]);
	expect(f.worker.activity(key).items).toHaveLength(1);
});

test("the same command replays during concurrent acceptance and after preview expiry", async () => {
	const { f, preview } = await setup();
	const { previewId } = await preview();
	const command = { previewId, videoIndex: 0, commandId: randomUUID() };
	const resolveTarget = f.anime.target.getMockImplementation();
	if (!resolveTarget) throw new Error("Missing target fixture.");
	const entered = Promise.withResolvers<void>();
	const resume = Promise.withResolvers<void>();
	f.anime.target.mockImplementationOnce(async () => {
		entered.resolve();
		await resume.promise;
		return resolveTarget();
	});
	const first = f.worker.requestManualEpisode(command);
	await entered.promise;
	try {
		expect(await f.worker.requestManualEpisode(command)).toEqual({
			accepted: true,
			intentId: command.commandId,
			existing: false,
		});
	} finally {
		resume.resolve();
	}
	const replay = {
		accepted: true,
		intentId: command.commandId,
		existing: true,
	};
	expect(await first).toEqual(replay);
	f.advance();
	expect(await f.worker.requestManualEpisode(command)).toEqual(replay);
	expect(f.worker.activity(key).items).toHaveLength(1);
});

test.each(["manifest changed", "external task"] as const)(
	"a manual selection stops before submission when the %s conflicts",
	async (scenario) => {
		const { f, preview, inspect } = await setup();
		const reviewed = await preview();
		const result = await f.worker.requestManualEpisode({
			previewId: reviewed.previewId,
			videoIndex: 0,
			commandId: randomUUID(),
		});
		if (scenario === "manifest changed") {
			inspect.mockResolvedValueOnce({
				hash,
				indexSource: "client",
				files: [{ index: 0, path: "Other pack/19.mkv", sizeBytes: 100 }],
			});
		} else {
			await f.add({
				source: { magnet: magnet.uri },
				savePath: fixturePath("external"),
				ownerKey: "external",
				fileSelection: { hash, priorities: [1, 0, 0] },
			});
			f.add.mockClear();
		}
		await f.worker.tick();
		expect(f.add).not.toHaveBeenCalled();
		expect(f.ingestion.ingest).not.toHaveBeenCalled();
		expect(f.worker.activity(key).items[0]).toMatchObject({
			id: result.intentId,
			state: "blocked",
			error:
				scenario === "manifest changed"
					? "release_evidence_changed"
					: "external_task_conflict",
		});
	},
);

test("a second manual episode expands the owned pack without reusing another episode's video", async () => {
	const { f, preview, priorities } = await setup();
	const first = await preview();
	await f.worker.requestManualEpisode({
		previewId: first.previewId,
		videoIndex: 0,
		commandId: randomUUID(),
	});
	await f.worker.tick();
	const second = await preview(4);
	await f.worker.requestManualEpisode({
		previewId: second.previewId,
		videoIndex: 2,
		commandId: randomUUID(),
	});
	await f.worker.tick();
	expect(f.add).toHaveBeenCalledTimes(1);
	expect(f.client.enableFiles).toHaveBeenCalledExactlyOnceWith(
		hash,
		[2],
		expect.any(AbortSignal),
	);
	expect(priorities).toEqual([1, 1, 1]);
	const third = await preview(5);
	await expect(
		f.worker.requestManualEpisode({
			previewId: third.previewId,
			videoIndex: 0,
			commandId: randomUUID(),
		}),
	).rejects.toMatchObject({ code: "ACQUISITION_CONFLICT" });
	expect(
		f.worker
			.activity(key)
			.items.map(({ episode }) => episode)
			.sort(),
	).toEqual([3, 4]);
});

test("retrying a submission with an unknown outcome retains the original writer", async () => {
	const { f, preview } = await setup();
	const reviewed = await preview();
	const result = await f.worker.requestManualEpisode({
		previewId: reviewed.previewId,
		videoIndex: 0,
		commandId: randomUUID(),
	});
	f.add.mockRejectedValueOnce(new TorrentError("timeout", "unknown"));
	await f.worker.tick();
	const first = f.worker.activity(key).items[0];
	if (!first) throw new Error("Missing manual download.");
	expect(first).toMatchObject({ id: result.intentId, state: "unknown" });
	f.worker.retry(first.id, first.revision, randomUUID(), "acquisition");
	await f.worker.tick();
	expect(f.add).toHaveBeenCalledTimes(1);
	expect(f.worker.activity(key).items[0]).toMatchObject({
		id: result.intentId,
		state: "unknown",
	});
});

test("manual pack mapping uses one transfer and retains the shared source for each member across restart", async () => {
	const { f, priorities } = await setup();
	const app = createHttpApp({
		config: { host: "127.0.0.1", port: 0 },
		logger,
	});
	registerDownloadRoutes(app, f.worker);
	cleanup.push(() => app.close());
	const address = await app.listen({ host: "127.0.0.1", port: 0 });
	const batchUrl = `${address}/api/acquisition/downloads/batch/manual`;
	const response = await fetch(`${batchUrl}/preview`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ workKey: key, episodes: [3, 4], source: magnet }),
	});
	expect(response.status).toBe(200);
	const preview = (await response.json()) as ManualBatchPreviewResult;
	if (preview.code !== null) throw new Error(preview.code);
	expect(preview.videos).toMatchObject([
		{ index: 0, suggestedEpisode: null },
		{ index: 2, suggestedEpisode: 3 },
	]);
	const command = {
		previewId: preview.previewId,
		commandId: randomUUID(),
		selections: [
			{ episode: 3, videoIndex: 2 },
			{ episode: 4, videoIndex: 0 },
		],
	};
	await expect(
		f.worker.requestManualBatch({
			...command,
			selections: [
				{ episode: 3, videoIndex: 2 },
				{ episode: 4, videoIndex: 2 },
			],
		}),
	).rejects.toMatchObject({ code: "INVALID_REQUEST" });
	const submission = await fetch(batchUrl, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(command),
	});
	expect(submission.status).toBe(200);
	const result = (await submission.json()) as EpisodeBatchResult;
	expect((await f.worker.requestManualBatch(command)).items).toEqual(
		result.items.map((item) => ({ ...item, existing: true })),
	);
	await f.restart();
	for (const { intentId } of result.items) {
		if (!intentId) throw new Error("Missing manual claim.");
		expect(f.db.acquisitionDownloads.manualEpisodeSource(intentId)).toEqual(
			magnet,
		);
	}
	await f.worker.tick();
	expect(f.add).toHaveBeenCalledTimes(1);
	expect(priorities).toEqual([1, 1, 1]);
	expect(f.worker.activity(key).items).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				episode: 3,
				state: "bound",
				sharedTransfer: true,
			}),
			expect.objectContaining({
				episode: 4,
				state: "bound",
				sharedTransfer: true,
			}),
		]),
	);
});

test("a manual pack is not submitted if a member loses its claim during the final remote read", async () => {
	const { f } = await setup();
	const preview = await f.worker.previewManualBatch({
		workKey: key,
		episodes: [3, 4],
		source: magnet,
	});
	if (preview.code !== null) throw new Error(preview.code);
	await f.worker.requestManualBatch({
		previewId: preview.previewId,
		commandId: randomUUID(),
		selections: [
			{ episode: 3, videoIndex: 2 },
			{ episode: 4, videoIndex: 0 },
		],
	});
	const store = f.db.acquisitionDownloads;
	const episodeIntent = store.episodeIntent.bind(store);
	let memberLost = false;
	vi.spyOn(store, "episodeIntent").mockImplementation((workKey, episode) =>
		memberLost && workKey === key && episode === 4
			? null
			: episodeIntent(workKey, episode),
	);
	const task = vi.mocked(f.client.task);
	task.mockResolvedValueOnce(null).mockImplementationOnce(async () => {
		memberLost = true;
		return null;
	});
	await f.worker.tick();

	expect(memberLost).toBe(true);
	expect(f.add).not.toHaveBeenCalled();
	expect(f.worker.activity(key).items).toHaveLength(2);
	for (const member of f.worker.activity(key).items)
		expect(member).toMatchObject({
			state: "blocked",
			error: "acquisition_configuration_changed",
		});
});

test("accepting a manual episode wakes the idle download worker", async () => {
	const { f, preview } = await setup();
	const reviewed = await preview();
	f.worker.start();
	await f.worker.tick();
	await f.worker.requestManualEpisode({
		previewId: reviewed.previewId,
		videoIndex: 2,
		commandId: randomUUID(),
	});
	await vi.waitFor(() => expect(f.add).toHaveBeenCalledTimes(1));
});

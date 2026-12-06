import { join } from "node:path";
import Database from "better-sqlite3";
import { expect, test, vi } from "vitest";
import {
	DownloadContext,
	DownloadExecution,
} from "../../../../src/modules/acquisition/downloads/application/context.js";
import { DownloadTransfers } from "../../../../src/modules/acquisition/downloads/transfers/application.js";
import { TorrentError } from "../../../../src/modules/acquisition/torrent-clients/public.js";

import {
	fixture,
	key,
	logger,
	setupTestLifecycle,
} from "./support/acquisition-downloads-fixture.js";

setupTestLifecycle();

test("an ordinary single records verified file evidence and preserves it across review and restart", async () => {
	const f = await fixture(true);
	await f.configure();
	await f.authorize();
	await f.worker.tick();
	f.complete();
	f.ingestion.ingest.mockResolvedValueOnce("review");
	await f.worker.tick();
	await f.restart();
	const item = f.db.acquisitionDownloads.episodeIntent(key, 3);
	if (!item) throw new Error("Missing review claim.");
	expect(item).toMatchObject({
		ownerKey: item.id,
		state: "bound",
		ingestion: "review",
		sourceIdentity: { sourceVersion: "v1" },
	});
	f.worker.retry(item.id, item.revision, "retry-review-file", "import");
	await f.worker.tick();
	expect(f.db.acquisitionDownloads.episodeIntent(key, 3)).toBeNull();
	expect(f.add).toHaveBeenCalledTimes(1);
	const raw = new Database(join(f.dir, "anishelf.sqlite"), { readonly: true });
	try {
		const row = raw
			.prepare(`
			SELECT task.owner_key, task.observed_selection, task.owned, file.file_index, file.path,
				file.size_bytes, file.ingestion, file.source_identity, target.accepted_target, claim.live
			FROM acquisition_episode_claims AS claim
			JOIN acquisition_transfers AS task ON task.id = claim.transfer_id
			JOIN acquisition_transfer_file_targets AS target ON target.claim_id = claim.id
			JOIN acquisition_transfer_files AS file ON file.id = target.file_id
			WHERE claim.id = ?
		`)
			.get(item.id);
		expect(row).toEqual({
			owner_key: item.id,
			owned: 1,
			live: 0,
			observed_selection: JSON.stringify([
				{ index: 0, path: "Frieren - 03.mkv", sizeBytes: 100, selected: true },
			]),
			file_index: 0,
			path: "Frieren - 03.mkv",
			size_bytes: 100,
			ingestion: "available",
			source_identity: expect.stringContaining('"sourceVersion":"v1"'),
			accepted_target: expect.stringContaining('"snapshotId":"snapshot"'),
		});
	} finally {
		raw.close();
	}
});

test("completed files become available only after confined refresh and Anime ingestion", async () => {
	const f = await fixture();
	await f.configure();
	await f.authorize();
	await f.worker.tick();
	f.complete();
	await f.worker.tick();
	expect(f.resources.inspect).toHaveBeenCalledWith(
		"root",
		"Frieren [anilist-1]/Frieren - 03.mkv",
	);
	expect(f.resources.refresh).toHaveBeenCalled();
	expect(f.ingestion.ingest).toHaveBeenCalled();
	expect(f.worker.activity(key).items[0]).toMatchObject({
		state: "available",
		ingestion: "available",
	});
	expect((await f.worker.settings()).destination?.visibilityVerified).toBe(
		true,
	);
});

test("missing completed file is an import failure and retry imports without downloading again", async () => {
	const f = await fixture();
	await f.configure();
	await f.authorize();
	await f.worker.tick();
	f.complete();
	f.resources.inspect.mockRejectedValueOnce(new Error("missing"));
	await f.worker.tick();
	expect(f.worker.activity(key).items[0]?.ingestion).toBe("failed");
	expect(f.ingestion.ingest).not.toHaveBeenCalled();
	const item = f.db.acquisitionDownloads.activity(key, 1, 100).items[0];
	if (!item) throw new Error();
	f.worker.retry(item.id, item.revision, "retry-import", "import");
	await f.worker.tick();
	expect(f.add).toHaveBeenCalledTimes(1);
	expect(f.worker.activity(key).items[0]?.state).toBe("available");
});

test("unsupported multi-video layouts and association conflicts remain reviewable", async () => {
	const f = await fixture();
	await f.configure();
	await f.authorize();
	await f.worker.tick();
	f.complete();
	vi.mocked(f.client.files).mockResolvedValue([
		{ path: "01.mkv", sizeBytes: 50, selected: true, progress: 1 },
		{ path: "02.mkv", sizeBytes: 50, selected: true, progress: 1 },
	]);
	await f.worker.tick();
	expect(f.worker.activity(key).items[0]).toMatchObject({
		ingestion: "review",
		error: "unsupported_file_layout",
	});
	expect(f.ingestion.ingest).not.toHaveBeenCalled();
});

test("an ingested resource leaves the worker and remains historical activity during later outages or removal", async () => {
	const f = await fixture();
	await f.configure();
	await f.authorize();
	await f.worker.tick();
	f.complete();
	await f.worker.tick();
	const calls = vi.mocked(f.client.task).mock.calls.length;
	vi.mocked(f.client.task).mockRejectedValue(
		new TorrentError("unavailable", "read"),
	);
	await f.worker.tick();
	expect(f.worker.activity(key).items[0]?.state).toBe("available");
	expect(vi.mocked(f.client.task).mock.calls).toHaveLength(calls);
	f.ingestion.available.mockResolvedValueOnce(false);
	await f.worker.tick();
	expect(f.worker.activity(key).items[0]).toMatchObject({
		state: "available",
		ingestion: "available",
		error: null,
	});
	expect(f.ingestion.ingest).toHaveBeenCalledTimes(1);
});

test("completed downloads are excluded from all subsequent worker batches", async () => {
	const f = await fixture();
	await f.configure();
	await f.authorize();
	await f.worker.tick();
	f.complete();
	await f.worker.tick();
	const original = f.db.acquisitionDownloads.activity(key, 1, 100).items[0];
	if (!original) throw new Error();
	for (let index = 0; index < 7; index++) {
		expect(
			f.db.acquisitionDownloads.reserve({
				...original,
				id: `available-${index}`,
				hash: `reserved-${index}`,
				episode: index + 100,
			}),
		).toBe(true);
	}
	const read = vi.spyOn(f.db.acquisitionDownloads, "workBatch");
	const first = f.worker.tick(),
		second = f.worker.tick();
	expect(first).toBe(second);
	await first;
	expect(f.ingestion.available).not.toHaveBeenCalled();
	expect(read).toHaveReturnedWith([]);
	expect(f.db.acquisitionDownloads.hasActive()).toBe(false);
});

test("transfer completion returns evidence without invoking resource verification or Anime ingestion", async () => {
	const f = await fixture();
	await f.configure();
	await f.authorize();
	await f.worker.tick();
	f.complete();
	const item = f.db.acquisitionDownloads.activity(key, 1, 100).items[0];
	if (!item) throw new Error("Missing intent");
	const context = new DownloadContext({
		store: f.db.acquisitionDownloads,
		reader: f.reader,
		connectionGeneration: () => item.destination.connectionGeneration,
		withClient: async (_generation, operation) => operation(f.client),
		logger,
	});
	const authorize = vi.fn(async () => ({
		subscriptionRevision: item.subscriptionRevision,
	}));
	const current = vi.fn(() => false);
	const transfer = new DownloadTransfers(context, { authorize, current });
	const completed = await transfer.run(new DownloadExecution(context, item));
	expect(completed?.files).toHaveLength(1);
	expect(f.resources.inspect).not.toHaveBeenCalled();
	expect(f.resources.refresh).not.toHaveBeenCalled();
	expect(f.ingestion.ingest).not.toHaveBeenCalled();
	expect(authorize).not.toHaveBeenCalled();
	expect(current).not.toHaveBeenCalled();
	expect(await completed?.verify()).toBe(true);
	vi.mocked(f.client.files).mockResolvedValueOnce([]);
	expect(await completed?.verify()).toBe(false);
	expect(f.add).toHaveBeenCalledTimes(1);
});

test("account replacement during ingestion cannot acknowledge the old download as available", async () => {
	const f = await fixture();
	await f.configure();
	await f.authorize();
	await f.worker.tick();
	f.complete();
	f.ingestion.ingest.mockImplementationOnce(async () => {
		f.changeAccount();
		return "available";
	});
	await f.worker.tick();
	expect(f.worker.activity(key).items[0]).toMatchObject({
		state: "bound",
		ingestion: "failed",
		error: "downloader_configuration_changed",
	});
	expect(f.db.acquisitionDownloads.destination()?.visibilityVerified).toBe(
		false,
	);
	expect(f.add).toHaveBeenCalledTimes(1);
});

test.each([
	"checking",
	"moving",
	"metadata",
	"error",
	"missing",
	"unknown",
] as const)(
	"a complete byte count in %s state never authorizes ingestion",
	async (state) => {
		const f = await fixture();
		await f.configure();
		await f.authorize();
		await f.worker.tick();
		f.complete();
		if (!f.state.task) throw new Error("Missing task");
		f.state.task.state = state;
		await f.worker.tick();
		expect(f.ingestion.ingest).not.toHaveBeenCalled();
		expect(f.resources.inspect).not.toHaveBeenCalled();
		expect(f.add).toHaveBeenCalledTimes(1);
	},
);

test.each(["owner", "state"] as const)(
	"ingestion rechecks %s after resource inspection",
	async (change) => {
		const f = await fixture();
		await f.configure();
		await f.authorize();
		await f.worker.tick();
		f.complete();
		f.resources.inspect.mockImplementationOnce(async () => {
			if (!f.state.task) throw new Error("Missing task");
			if (change === "owner") f.state.task.ownerKey = "another-intent";
			else f.state.task.state = "moving";
			return { sizeBytes: 100, sourceVersion: "v1" };
		});
		await f.worker.tick();
		expect(f.ingestion.ingest).not.toHaveBeenCalled();
		expect(f.worker.activity(key).items[0]).toMatchObject({
			ingestion: "failed",
			error: "download_changed",
		});
	},
);

test("a different engine's completed state imports only selected files", async () => {
	const f = await fixture();
	await f.configure();
	await f.authorize();
	await f.worker.tick();
	f.complete();
	if (!f.state.task) throw new Error("Missing task");
	f.state.task.state = "completed";
	vi.mocked(f.client.files).mockResolvedValue([
		{ path: "Frieren - 03.mkv", sizeBytes: 100, progress: 1, selected: true },
		{ path: "extra.mkv", sizeBytes: 100, progress: 0, selected: false },
	]);
	await f.worker.tick();
	expect(f.ingestion.ingest).toHaveBeenCalledTimes(1);
	expect(f.worker.activity(key).items[0]?.state).toBe("available");
});

test("accepted target survives restart and is supplied to ingestion without re-selection", async () => {
	const f = await fixture(true);
	await f.configure();
	await f.authorize();
	await f.worker.tick();
	const item = f.db.acquisitionDownloads.activity(key, 1, 100).items[0];
	if (!item?.acceptedTarget) throw Error("Missing accepted target");
	const accepted = item.acceptedTarget;
	await f.restart();
	f.complete();
	await f.worker.tick();
	const saved = f.db.acquisitionDownloads.intent(item.id);
	expect(saved?.acceptedTarget).toEqual(accepted);
	expect(f.ingestion.ingest).toHaveBeenCalledWith(
		key,
		3,
		expect.anything(),
		expect.anything(),
		expect.objectContaining({ intentId: item.id, target: accepted }),
	);
});
test("a failed metadata pin rolls back a new reservation", async () => {
	const f = await fixture();
	await f.configure();
	await f.authorize();
	Object.assign(f.ingestion, {
		retainTarget: vi.fn(() => {
			throw Error("pin failed");
		}),
	});
	await f.worker.tick();
	expect(f.db.acquisitionDownloads.activity(key, 1, 100).items).toHaveLength(0);
	expect(f.add).not.toHaveBeenCalled();
});
test("target changes and their pins commit atomically", async () => {
	const f = await fixture();
	await f.configure();
	await f.authorize();
	await f.worker.tick();
	const item = f.db.acquisitionDownloads.activity(key, 1, 100).items[0];
	if (!item?.acceptedTarget) throw Error();
	const acceptedTarget = item.acceptedTarget;
	const context = new DownloadContext({
		store: f.db.acquisitionDownloads,
		reader: f.reader,
		connectionGeneration: () => "account-1",
		withClient: async (_generation, op) => op(f.client),
		logger,
		onAcceptedTarget: () => {
			throw Error("pin failed");
		},
	});
	expect(() =>
		context.save({
			...item,
			acceptedTarget: { ...acceptedTarget, snapshotId: "another" },
		}),
	).toThrow("pin failed");
	expect(f.db.acquisitionDownloads.intent(item.id)).toEqual(item);
});
test("legacy filename-only review is retried once, while a protected review remains stopped", async () => {
	const f = await fixture();
	await f.configure();
	await f.authorize();
	await f.worker.tick();
	f.complete();
	f.ingestion.ingest.mockResolvedValueOnce("review");
	await f.worker.tick();
	const item = f.db.acquisitionDownloads.activity(key, 1, 100).items[0];
	if (!item?.acceptedTarget) throw Error();
	f.db.acquisitionDownloads.saveIntent({ ...item, acceptedTarget: null });
	const acceptedTarget = item.acceptedTarget;
	const capture = vi.fn(async () => acceptedTarget);
	Object.assign(f.ingestion, {
		captureTarget: capture,
		recoverableReview: vi.fn(async () => true),
	});
	await f.worker.tick();
	await f.worker.tick();
	expect(capture).toHaveBeenCalledTimes(1);
	expect(f.ingestion.ingest).toHaveBeenCalledTimes(2);
	expect(f.worker.activity(key).items[0]?.ingestion).toBe("available");
});
test("catalog contention retries automatically instead of leaving an otherwise valid download failed", async () => {
	const f = await fixture();
	await f.configure();
	await f.authorize();
	await f.worker.tick();
	f.complete();
	const { DomainError } = await import("../../../../src/shared/errors.js");
	f.ingestion.ingest.mockRejectedValueOnce(
		new DomainError("CATALOG_CONFLICT", "Concurrent scan"),
	);
	await f.worker.tick();
	expect(f.worker.activity(key).items[0]).toMatchObject({
		ingestion: "pending",
		error: "association_conflict_retry",
	});
	f.advance();
	await f.worker.tick();
	expect(f.worker.activity(key).items[0]?.ingestion).toBe("available");
});

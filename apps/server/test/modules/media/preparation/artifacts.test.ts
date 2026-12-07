import { readFile } from "node:fs/promises";
import { join } from "node:path";
import Database from "better-sqlite3";
import { expect, test, vi } from "vitest";
import { PreparationArtifacts } from "../../../../src/modules/media/artifacts/application.js";
import { PreparedMediaFiles } from "../../../../src/modules/media/artifacts/files.js";
import { InvalidPreparedMediaError } from "../../../../src/modules/media/artifacts/public.js";
import { MediaAssetsApplication } from "../../../../src/modules/media/catalog.js";
import { MediaInspectionBusyError } from "../../../../src/modules/media/inspection/public.js";
import { DomainError } from "../../../../src/shared/errors.js";

import {
	completed,
	fixture,
	logger,
	required,
	setupTestLifecycle,
	taskId,
} from "./support/preparation-fixture.js";

setupTestLifecycle();

test("pins borrowed artifacts and deleting cache preserves original media and durable progress", async () => {
	const f = await fixture();
	const input = await f.input();
	const session = await f.playback.open(input.fileId);
	await f.playback.save({
		token: session.token,
		generation: session.progress.generation,
		sourceVersion: session.sourceVersion,
		sequence: 1,
		positionMs: 1000,
		durationMs: 2000,
	});
	const task = await completed(f, await taskId(f.preparation.create(input)));
	const file = await f.preparation.openArtifact(required(task.artifactId));
	await expect(
		f.preparation.deleteArtifact(required(task.artifactId)),
	).rejects.toMatchObject({ code: "PREPARATION_BUSY" });
	await file.release();
	await file.release();
	await f.preparation.deleteArtifact(required(task.artifactId));
	expect((await f.preparation.get(task.id)).failureReason).toBe(
		"cache-deleted",
	);
	await expect(
		f.preparation.openArtifact(required(task.artifactId)),
	).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
	expect((await readFile(f.sourcePath)).toString()).toBe("source");
	expect(f.database.playback.get(session.progress.sourceId)?.positionMs).toBe(
		1000,
	);
	const { fileId: _fileId, ...retry } = await f.input();
	await f.preparation.retry(task.id, retry);
	expect((await completed(f, task.id)).status).toBe("ready");
});

test("insufficient disk space prevents starting preparation", async () => {
	const f = await fixture({ minimumFreeBytes: Number.MAX_SAFE_INTEGER });
	const task = await completed(
		f,
		await taskId(f.preparation.create(await f.input())),
	);
	expect(task.status).toBe("failed");
	expect(task.failureReason).toBe("storage-full");
	expect(task.resource).toBeNull();
	expect(f.processing.start).not.toHaveBeenCalled();
	expect(f.database.preparation.artifacts()).toHaveLength(0);
});

test("preparation uses disk space and checks it again before publishing", async () => {
	const f = await fixture({ minimumFreeBytes: 100 });
	const freeSpace = vi
		.spyOn(PreparedMediaFiles.prototype, "availableBytes")
		.mockResolvedValueOnce(80 * 1024 ** 3 + 100)
		.mockResolvedValueOnce(99);
	const task = await completed(
		f,
		await taskId(f.preparation.create(await f.input())),
	);
	expect(f.processing.start).toHaveBeenCalledWith(
		expect.objectContaining({ maximumBytes: 80 * 1024 ** 3 }),
	);
	expect(task.failureReason).toBe("storage-full");
	expect(f.database.preparation.artifacts()).toHaveLength(0);
	freeSpace.mockRestore();
});

test("invalidated borrowers prevent replacing the same artifact until all handles release", async () => {
	const f = await fixture();
	const ready = await completed(
		f,
		await taskId(f.preparation.create(await f.input())),
	);
	const one = await f.preparation.openArtifact(required(ready.artifactId));
	const two = await f.preparation.openArtifact(required(ready.artifactId));
	vi.spyOn(PreparedMediaFiles.prototype, "open").mockRejectedValueOnce(
		new InvalidPreparedMediaError(),
	);
	expect((await f.preparation.get(ready.id)).failureReason).toBe(
		"cache-missing",
	);
	const { fileId: _fileId, ...input } = await f.input();
	await expect(f.preparation.retry(ready.id, input)).rejects.toMatchObject({
		code: "PREPARATION_BUSY",
	});
	await one.release();
	await one.release();
	await expect(f.preparation.retry(ready.id, input)).rejects.toMatchObject({
		code: "PREPARATION_BUSY",
	});
	await two.release();
	await f.preparation.retry(ready.id, input);
	expect((await completed(f, ready.id)).status).toBe("ready");
});

test("published output inspection survives restart and existing cache entries are inspected once", async () => {
	const f = await fixture();
	const task = await completed(
		f,
		await taskId(f.preparation.create(await f.input())),
	);
	const id = required(task.artifactId);
	expect(f.database.preparation.artifact(id)?.info?.streams[0]?.codec).toBe(
		"h264",
	);
	const raw = new Database(join(f.dataDir, "anishelf.sqlite"));
	try {
		raw
			.prepare("UPDATE prepared_artifacts SET info = NULL WHERE id = ?")
			.run(id);
	} finally {
		raw.close();
	}
	f.probe.mockClear();
	await f.restart();
	expect((await f.preparation.get(task.id)).status).toBe("ready");
	expect(f.probe).toHaveBeenCalledTimes(1);
	await f.preparation.get(task.id);
	expect(f.probe).toHaveBeenCalledTimes(1);
	expect(f.database.preparation.artifact(id)?.info?.streams[0]?.codec).toBe(
		"h264",
	);
});

test("asset read model uses stored output facts independently of profiles and excludes private inspection fields", async () => {
	const f = await fixture();
	const task = await completed(
		f,
		await taskId(f.preparation.create(await f.input())),
	);
	const artifact = required(
		f.database.preparation.artifact(required(task.artifactId)),
	);
	const info = required(artifact.info);
	info.tags = { privatePath: "/private/server/media" };
	f.database.preparation.saveArtifactInfo(artifact.id, info);
	const assets = new MediaAssetsApplication({
		inspection: f.inspection,
		preparation: f.application,
		sources: f.library.sources,
		logger,
	});
	const initial = await assets.list(task.fileId, task.sourceVersion);
	const copy = required(
		initial.assets.find((asset) => asset.kind === "prepared"),
	);
	expect(copy.video?.height).toBe(90);
	expect(copy.audioTracks[0]?.sourceStreamIndex).toBe(1);
	expect(JSON.stringify(initial)).not.toContain("/private/server/media");
	expect(copy).not.toHaveProperty("taskId");
	required(f.profiles[0]).video.maxHeight = 18;
	required(copy.video).height = 999;
	const next = required(
		(await assets.list(task.fileId, task.sourceVersion)).assets.find(
			(asset) => asset.kind === "prepared",
		),
	);
	expect(next.video?.height).toBe(90);
	expect(next.revision).toBe(copy.revision);
});

test("the playback catalog includes ready copies when original inspection is busy", async () => {
	const f = await fixture();
	const input = await f.input();
	const task = await completed(f, await taskId(f.preparation.create(input)));
	const assets = new MediaAssetsApplication({
		inspection: {
			async inspect() {
				throw new MediaInspectionBusyError();
			},
		},
		preparation: f.application,
		sources: f.library.sources,
		logger,
	});
	const catalog = await assets.list(input.fileId, task.sourceVersion);
	expect(catalog.assets).toMatchObject([
		{ kind: "original", inspection: "unavailable" },
		{ kind: "prepared", id: task.artifactId },
	]);
});

test("reconcileArtifacts aggregates deferred cleanup errors into one warn summary", async () => {
	const warn = vi.fn();
	const debug = vi.fn();
	const artifacts = new PreparationArtifacts({
		closed: false,
		files: { open: async () => ({ close: async () => {} }) },
		sources: {
			hasSnapshot: true,
			accessRevision: "rev-1",
			openResources: async () => {
				throw new DomainError("RESOURCE_ROOT_UNAVAILABLE", "Offline");
			},
			assertAccessRevision: () => {},
		},
		repository: {
			artifacts: () => [
				{ id: "art-1", taskId: "task-1" },
				{ id: "art-2", taskId: "task-2" },
			],
			artifact: (id: string) => ({ id, taskId: `task-${id.split("-")[1]}` }),
		},
		required: (taskId: string) => ({
			id: taskId,
			spec: {
				source: {
					scopeId: "s",
					relativePath: "a.mkv",
					rootPath: "/r",
				},
			},
			state: { status: "ready" },
		}),
		logger: { info: vi.fn(), warn, debug },
	} as unknown as ConstructorParameters<typeof PreparationArtifacts>[0]);

	await artifacts.reconcileArtifacts();

	expect(debug).toHaveBeenCalledTimes(2);
	expect(warn).toHaveBeenCalledTimes(1);
	expect(warn).toHaveBeenCalledWith(
		expect.objectContaining({
			event: "preparation.cleanup_deferred_summary",
			count: 2,
			errors: { RESOURCE_ROOT_UNAVAILABLE: 2 },
			sampleArtifactIds: ["art-1", "art-2"],
		}),
		expect.any(String),
	);
});

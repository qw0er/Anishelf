import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { PreparedMediaFiles } from "../../../../src/modules/media/artifacts/files.js";
import { preparationPolicy } from "../../../../src/modules/media/preparation/policy.js";
import * as filesystem from "../../../../src/platform/filesystem.js";
import { DomainError } from "../../../../src/shared/errors.js";

import {
	barrier,
	cleanup,
	completed,
	fixture,
	required,
	setupTestLifecycle,
	taskId,
	waitForAbort,
} from "./support/preparation-fixture.js";

setupTestLifecycle();

test("publication moves the validated output into the prepared cache", async () => {
	const f = await fixture();
	const files = new PreparedMediaFiles(join(f.dataDir, "prepared-media"));
	await files.initialize([], preparationPolicy.minimumFreeBytes);
	const output = join(f.dataDir, "validated-output");
	await writeFile(output, "video", { flush: true });
	const id = "a".repeat(64);
	await files.publish(id, output, 5);
	await expect(readFile(output)).rejects.toMatchObject({ code: "ENOENT" });
	expect(await readFile(files.path(id), "utf8")).toBe("video");
});

test("restart marks interrupted jobs retryable and preserves unknown files", async () => {
	let blocked = true;
	const f = await fixture({
		beforeOutput: async (request) => {
			if (blocked) await waitForAbort(request);
		},
	});
	const id = await taskId(f.preparation.create(await f.input()));
	await vi.waitFor(async () =>
		expect((await f.preparation.get(id)).status).toBe("processing"),
	);
	await writeFile(
		join(f.dataDir, "prepared-media", "orphan.pending"),
		"partial",
	);
	await f.restart();
	const interrupted = await f.preparation.get(id);
	expect(interrupted.status).toBe("failed");
	expect(interrupted.failureReason).toBe("interrupted");
	expect(interrupted.resource).toBeNull();
	await expect(
		readFile(join(f.dataDir, "prepared-media", "orphan.pending")),
	).resolves.toEqual(Buffer.from("partial"));
	blocked = false;
	const { fileId: _fileId, ...retry } = await f.input();
	await f.preparation.retry(id, retry);
	expect((await completed(f, id)).status).toBe("ready");
});

test("an unavailable startup index does not invalidate a reusable completed copy", async () => {
	const f = await fixture();
	const ready = await completed(
		f,
		await taskId(f.preparation.create(await f.input())),
	);
	const snapshot = vi
		.spyOn(f.library.sources, "hasSnapshot", "get")
		.mockReturnValue(false);
	await f.restart();
	const pendingScan = await f.preparation.get(ready.id);
	expect(pendingScan.status).toBe("ready");
	expect(pendingScan.playbackAvailability).toBe("unknown");
	expect(pendingScan.resource).toBeNull();
	await expect(
		f.preparation.openArtifact(required(ready.artifactId)),
	).rejects.toMatchObject({ code: "PREPARATION_UNAVAILABLE" });
	snapshot.mockRestore();
	const checked = await f.preparation.get(ready.id);
	expect(checked.playbackAvailability).toBe("ready");
	expect(checked.resource?.url).toBe(ready.resource?.url);
});

test("periodic cleanup removes missing sources even after the catalog forgets them", async () => {
	const f = await fixture();
	const ready = await completed(
		f,
		await taskId(f.preparation.create(await f.input())),
	);
	const path = join(f.dataDir, "prepared-media", `${ready.artifactId}.media`);
	await rm(f.sourcePath);
	await f.library.startScan();
	await f.library.waitForCompletion();
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
	await f.restart();
	await vi.advanceTimersByTimeAsync(preparationPolicy.cleanupIntervalMs);
	await expect
		.poll(() => f.database.preparation.get(ready.id)?.state.status)
		.toBe("failed");
	expect(f.database.preparation.get(ready.id)?.state.failureReason).toBe(
		"source-changed",
	);
	expect(
		f.database.preparation.artifact(required(ready.artifactId)),
	).toBeUndefined();
	await expect(readFile(path)).rejects.toMatchObject({ code: "ENOENT" });
});

test.each(["missing", "wrong size"])(
	"periodic reconciliation invalidates a published copy with a %s file",
	async (problem) => {
		const f = await fixture();
		const ready = await completed(
			f,
			await taskId(f.preparation.create(await f.input())),
		);
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		await f.restart();
		const path = join(f.dataDir, "prepared-media", `${ready.artifactId}.media`);
		if (problem === "missing") await rm(path);
		else await writeFile(path, "truncated");
		const snapshot = vi
			.spyOn(f.library.sources, "hasSnapshot", "get")
			.mockReturnValue(false);
		try {
			await vi.advanceTimersByTimeAsync(preparationPolicy.cleanupIntervalMs);
			await expect
				.poll(() => f.database.preparation.get(ready.id)?.state)
				.toMatchObject({
					status: "failed",
					failureReason: "cache-missing",
				});
			expect(
				f.database.preparation.artifact(required(ready.artifactId)),
			).toBeUndefined();
			await expect(readFile(path)).rejects.toMatchObject({ code: "ENOENT" });
			await expect(readFile(f.sourcePath)).resolves.toBeInstanceOf(Buffer);
		} finally {
			snapshot.mockRestore();
		}
	},
);

test("periodic cleanup preserves valid copies and retries unavailable roots", async () => {
	const f = await fixture();
	const ready = await completed(
		f,
		await taskId(f.preparation.create(await f.input())),
	);
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
	const schedule = vi.spyOn(globalThis, "setTimeout");
	const scheduledSweeps = () =>
		schedule.mock.calls.filter(
			([, delay]) => delay === preparationPolicy.cleanupIntervalMs,
		).length;
	await f.restart();
	await vi.advanceTimersByTimeAsync(preparationPolicy.cleanupIntervalMs);
	// The timer starts an asynchronous filesystem sweep; wait for it to finish
	// and schedule the next sweep before changing the source or its root.
	await vi.waitFor(() => expect(scheduledSweeps()).toBe(2));
	expect(
		f.database.preparation.artifact(required(ready.artifactId)),
	).toBeDefined();
	await rm(f.sourcePath);
	const open = vi
		.spyOn(f.library.sources, "openResources")
		.mockRejectedValue(new DomainError("RESOURCE_ROOT_UNAVAILABLE", "Offline"));
	await vi.advanceTimersByTimeAsync(preparationPolicy.cleanupIntervalMs);
	await vi.waitFor(() => {
		expect(open).toHaveBeenCalled();
		expect(scheduledSweeps()).toBe(3);
	});
	expect(
		f.database.preparation.artifact(required(ready.artifactId)),
	).toBeDefined();
	open.mockRestore();
	await vi.advanceTimersByTimeAsync(preparationPolicy.cleanupIntervalMs);
	await expect
		.poll(() => f.database.preparation.get(ready.id)?.state.status)
		.toBe("failed");
});

test("periodic cleanup retains borrowed bytes until release and stops on close", async () => {
	const f = await fixture();
	const ready = await completed(
		f,
		await taskId(f.preparation.create(await f.input())),
	);
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
	await f.restart();
	const handle = await f.preparation.openArtifact(required(ready.artifactId));
	cleanup.push(() => handle.release());
	const path = join(f.dataDir, "prepared-media", `${ready.artifactId}.media`);
	await rm(f.sourcePath);
	await vi.advanceTimersByTimeAsync(preparationPolicy.cleanupIntervalMs);
	await expect
		.poll(() => f.database.preparation.get(ready.id)?.state.status)
		.toBe("failed");
	expect((await readFile(path)).toString()).toBe("0123456789");
	await handle.release();
	await expect(readFile(path)).rejects.toMatchObject({ code: "ENOENT" });
	const open = vi.spyOn(f.library.sources, "openResources");
	await f.application.close();
	await vi.advanceTimersByTimeAsync(preparationPolicy.cleanupIntervalMs * 2);
	expect(open).not.toHaveBeenCalled();
});

test("periodic cleanup never overlaps and shutdown waits for an in-flight sweep", async () => {
	const f = await fixture();
	const ready = await completed(
		f,
		await taskId(f.preparation.create(await f.input())),
	);
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
	await f.restart();
	const gate = barrier();
	const original = f.library.sources.openResources.bind(f.library.sources);
	const open = vi
		.spyOn(f.library.sources, "openResources")
		.mockImplementation(async (expected) => {
			await gate.promise;
			return original(expected);
		});
	await vi.advanceTimersByTimeAsync(preparationPolicy.cleanupIntervalMs * 3);
	await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(1));
	let closed = false;
	const closing = f.application.close().then(() => {
		closed = true;
	});
	await vi.advanceTimersByTimeAsync(preparationPolicy.cleanupIntervalMs);
	expect(closed).toBe(false);
	gate.resolve();
	await closing;
	await vi.advanceTimersByTimeAsync(preparationPolicy.cleanupIntervalMs * 2);
	expect(open).toHaveBeenCalledTimes(1);
	expect(
		f.database.preparation.artifact(required(ready.artifactId)),
	).toBeDefined();
});

test("periodic cleanup preserves copies on file access errors and skips an uninitialized catalog", async () => {
	const f = await fixture();
	const ready = await completed(
		f,
		await taskId(f.preparation.create(await f.input())),
	);
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
	await f.restart();
	const original = f.library.sources.openResources.bind(f.library.sources);
	const open = vi
		.spyOn(f.library.sources, "openResources")
		.mockImplementation(async (expected) => {
			const resources = await original(expected);
			vi.spyOn(resources, "inspectVideoFile").mockRejectedValue(
				new DomainError("RESOURCE_UNREADABLE", "Denied"),
			);
			return resources;
		});
	await vi.advanceTimersByTimeAsync(preparationPolicy.cleanupIntervalMs);
	await vi.waitFor(() => expect(open).toHaveBeenCalled());
	expect(
		f.database.preparation.artifact(required(ready.artifactId)),
	).toBeDefined();
	open.mockClear();
	vi.spyOn(f.library.sources, "hasSnapshot", "get").mockReturnValue(false);
	await vi.advanceTimersByTimeAsync(preparationPolicy.cleanupIntervalMs);
	expect(open).not.toHaveBeenCalled();
});

test("migrates registered legacy copies and preserves unrelated files", async () => {
	const f = await fixture();
	const ready = await completed(
		f,
		await taskId(f.preparation.create(await f.input())),
	);
	const artifactId = required(ready.artifactId);
	const directory = join(f.dataDir, "prepared-media");
	const previous = join(f.dataDir, "cache", "prepared-media");
	await mkdir(previous, { recursive: true });
	await rename(
		join(directory, `${artifactId}.media`),
		join(previous, `${artifactId}.media`),
	);
	await writeFile(join(previous, "keep.txt"), "keep");

	await f.restart();
	expect((await f.preparation.get(ready.id)).playbackAvailability).toBe(
		"ready",
	);
	await expect(
		readFile(join(previous, `${artifactId}.media`)),
	).rejects.toMatchObject({ code: "ENOENT" });
	await expect(readFile(join(previous, "keep.txt"), "utf8")).resolves.toBe(
		"keep",
	);
});

test("cross-device migration preserves the disk reserve and recovers interrupted copies", async () => {
	const f = await fixture();
	const ready = await completed(
		f,
		await taskId(f.preparation.create(await f.input())),
	);
	const id = required(ready.artifactId);
	const artifact = required(f.database.preparation.artifact(id));
	const legacy = join(f.dataDir, "cache", "legacy-migration");
	const files = new PreparedMediaFiles(
		join(f.dataDir, "migration-target"),
		undefined,
		legacy,
	);
	const destination = files.path(id);
	const pending = `${destination}.migration-pending`;
	const source = join(legacy, `${id}.media`);
	const contents = await readFile(
		join(f.dataDir, "prepared-media", `${id}.media`),
	);
	await mkdir(legacy, { recursive: true });
	await writeFile(source, contents);
	const move = filesystem.renameFile;
	vi.spyOn(filesystem, "renameFile").mockImplementation(async (from, to) => {
		if (from === source)
			throw Object.assign(new Error("Cross-device rename"), { code: "EXDEV" });
		await move(from, to);
	});
	const reserve = 1024;
	const free = vi
		.spyOn(files, "availableBytes")
		.mockResolvedValue(artifact.sizeBytes + reserve - 1);
	await expect(files.initialize([artifact], reserve)).rejects.toThrow(
		"Insufficient space",
	);
	expect(await readFile(source)).toEqual(contents);
	await expect(readFile(destination)).rejects.toMatchObject({ code: "ENOENT" });

	await writeFile(pending, "partial copy");
	free.mockResolvedValue(artifact.sizeBytes + reserve);
	await expect(files.initialize([artifact], reserve)).resolves.toEqual(
		new Set([id]),
	);
	expect(await readFile(destination)).toEqual(contents);
	await expect(readFile(source)).rejects.toMatchObject({ code: "ENOENT" });
	await expect(readFile(pending)).rejects.toMatchObject({ code: "ENOENT" });

	await writeFile(source, contents);
	free.mockResolvedValue(0);
	await expect(files.initialize([artifact], reserve)).resolves.toEqual(
		new Set([id]),
	);
	expect(await readFile(destination)).toEqual(contents);
	await expect(readFile(source)).rejects.toMatchObject({ code: "ENOENT" });
});

import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PlaybackSessionResponse } from "@anishelf/contracts/http";
import pino from "pino";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApplicationDatabase } from "../../../src/app/bootstrap/database.js";
import { PlaybackApplication } from "../../../src/modules/playback/progress/application/playback.js";
import { playbackPolicy } from "../../../src/modules/playback/progress/policy.js";
import type { LibraryApplication } from "../../../src/modules/resources/library/application/library.js";
import { LibraryIndex } from "../../../src/modules/resources/library/infrastructure/index.js";
import { createHttpApp } from "../../support/http.js";
import { createLibraryModule } from "../../support/library.js";

const headers = { host: "127.0.0.1:3000" };
let fileId: string;
const logger = pino({ enabled: false });
let directory: string;
let root: string;
let library: LibraryApplication;
let playback: PlaybackApplication;
let database: ApplicationDatabase;
let app: ReturnType<typeof createHttpApp>;

beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), "anishelf-playback-http-"));
	root = join(directory, "media");
	await mkdir(root);
	await writeFile(join(root, "episode.mp4"), "original video");
	database = ApplicationDatabase.openMemory();
	library = createLibraryModule({
		configuration: {
			settings: { resourceRoots: [root] },
			async update(next) {
				return next;
			},
		},
		index: new LibraryIndex(),
		logger,
	});
	playback = new PlaybackApplication({
		sources: library.sources,
		policy: playbackPolicy,
		repository: database.playback,
		logger,
	});
	app = createHttpApp({
		config: { host: "127.0.0.1", port: 3000 },
		logger,
		library,
		playback,
	});
	await library.startScan();
	await library.waitForCompletion();
	fileId = library
		.getDirectory("root")
		.children.find((entry) => entry.kind === "file")?.id as string;
});
afterEach(async () => {
	await app.close();
	database.close();
	vi.restoreAllMocks();
	await rm(directory, { recursive: true, force: true });
});
async function open() {
	const response = await app.inject({
		method: "POST",
		url: "/api/playback/sessions",
		headers,
		payload: { fileId },
	});
	expect(response.statusCode).toBe(201);
	return response.json<PlaybackSessionResponse>();
}
function save(session: PlaybackSessionResponse, sequence = 1) {
	return app.inject({
		method: "PUT",
		url: `/api/playback/sessions/${session.token}/progress`,
		headers,
		payload: {
			generation: session.progress.generation,
			sourceVersion: session.sourceVersion,
			sequence,
			positionMs: 40000,
			durationMs: 100000,
		},
	});
}

test("HTTP open/save/list/release flow resumes progress and rejects delayed writes", async () => {
	const session = await open();
	expect(session.file.id).toBe(fileId);
	expect(session).not.toHaveProperty("plan");
	expect(session).not.toHaveProperty("generation");
	expect(session.progress.positionMs).toBe(0);
	expect(session.progress).not.toHaveProperty("sourceId");
	expect(JSON.stringify(session)).not.toContain(root);
	const saved = await save(session);
	expect(saved.statusCode).toBe(200);
	expect(saved.headers["cache-control"]).toBe("no-store");
	expect(saved.json()).toMatchObject({
		status: "saved",
		progress: { positionMs: 40000, lastSequence: 1 },
	});
	const duplicate = await save(session);
	expect(duplicate.statusCode).toBe(200);
	expect(duplicate.json().status).toBe("duplicate");
	expect(duplicate.json().progress).toEqual(saved.json().progress);
	const list = await app.inject({
		url: "/api/history?limit=1",
		headers,
	});
	expect(list.statusCode).toBe(200);
	expect(list.headers["cache-control"]).toBe("no-store");
	expect(list.json()).toMatchObject({
		availability: "checked",
		items: [{ file: { id: fileId }, progress: { positionMs: 40000 } }],
	});
	const resumed = await open();
	expect(resumed.progress.positionMs).toBe(40000);
	expect(resumed.progress).not.toHaveProperty("revision");
	expect((await save(session, 2)).statusCode).toBe(409);
	const released = await app.inject({
		method: "DELETE",
		url: `/api/playback/sessions/${resumed.token}`,
		headers,
	});
	expect(released.statusCode).toBe(204);
	expect(released.body).toBe("");
	expect(
		(
			await app.inject({
				method: "DELETE",
				url: `/api/playback/sessions/${resumed.token}`,
				headers,
			})
		).statusCode,
	).toBe(204);
	expect((await save(resumed)).statusCode).toBe(409);
});

test("rejects invalid session bodies without opening a session", async () => {
	const operation = vi.spyOn(playback, "open");
	for (const payload of [
		{},
		{ fileId: "" },
		{ fileId: "../episode.mp4" },
		{ fileId: 1 },
		{ fileId: "file_invalid", sourceId: "private" },
	]) {
		const response = await app.inject({
			method: "POST",
			url: "/api/playback/sessions",
			headers,
			payload,
		});
		expect(response.statusCode, JSON.stringify(payload)).toBe(400);
		expect(response.json().error.code).toBe("INVALID_REQUEST");
	}
	expect(operation).not.toHaveBeenCalled();
});

test("rejects invalid save bodies before the application", async () => {
	const session = await open();
	const operation = vi.spyOn(playback, "save");
	for (const extra of [
		{ generation: "1" },
		{ generation: 0 },
		{ sequence: 0 },
		{ sequence: 1.5 },
		{ positionMs: -1 },
		{ positionMs: Number.MAX_SAFE_INTEGER + 1 },
		{ durationMs: 0 },
		{ durationMs: -1 },
		{ sourceVersion: "" },
		{ token: "body-token" },
		{ sourceId: "private-source" },
	]) {
		const response = await app.inject({
			method: "PUT",
			url: `/api/playback/sessions/${session.token}/progress`,
			headers,
			payload: {
				generation: session.progress.generation,
				sourceVersion: session.sourceVersion,
				sequence: 1,
				positionMs: 1000,
				durationMs: 100000,
				...extra,
			},
		});
		expect(response.statusCode, JSON.stringify(extra)).toBe(400);
	}
	expect(operation).not.toHaveBeenCalled();
});

test("accepts unknown duration and maps version mismatches to conflicts", async () => {
	const session = await open();
	const route = `/api/playback/sessions/${session.token}/progress`;
	const body = {
		generation: session.progress.generation,
		sourceVersion: session.sourceVersion,
		sequence: 3,
		positionMs: 1000,
		durationMs: null,
	};
	const unknownDuration = await app.inject({
		method: "PUT",
		url: route,
		headers,
		payload: body,
	});
	expect(unknownDuration.statusCode).toBe(200);
	expect(unknownDuration.json().progress).toMatchObject({
		positionMs: 1000,
		durationMs: null,
	});
	const mismatch = await app.inject({
		method: "PUT",
		url: route,
		headers,
		payload: { ...body, sequence: 4, sourceVersion: "wrong-version" },
	});
	expect(mismatch.statusCode).toBe(409);
	expect(mismatch.json().error.code).toBe("PLAYBACK_CONFLICT");
});

test("rejects invalid history limits", async () => {
	for (const query of [
		"0",
		"101",
		"-1",
		"1.5",
		"abc",
		"1&limit=2",
		"20&extra=1",
	]) {
		const response = await app.inject({
			url: `/api/history?limit=${query}`,
			headers,
		});
		expect(response.statusCode, query).toBe(400);
		expect(response.json().error.code).toBe("INVALID_REQUEST");
	}
});

test("rejects malformed release tokens", async () => {
	expect(
		(
			await app.inject({
				method: "DELETE",
				url: "/api/playback/sessions/not-a-token",
				headers,
			})
		).statusCode,
	).toBe(400);
});

test("rejects malformed Host and cross-site playback mutations before executing use cases", async () => {
	const session = await open();
	const openSession = vi.spyOn(playback, "open");
	const saveProgress = vi.spyOn(playback, "save");
	const releaseSession = vi.spyOn(playback, "release");
	const operations = [
		{
			expectedStatus: 400,
			method: "POST",
			url: "/api/playback/sessions",
			payload: { fileId },
			headers: { host: "foreign.example:3000/path" },
		},
		{
			expectedStatus: 403,
			method: "PUT",
			url: `/api/playback/sessions/${session.token}/progress`,
			headers: { ...headers, origin: "https://foreign.example" },
			payload: {
				generation: session.progress.generation,
				sourceVersion: session.sourceVersion,
				sequence: 1,
				positionMs: 1000,
				durationMs: null,
			},
		},
		{
			expectedStatus: 403,
			method: "DELETE",
			url: `/api/playback/sessions/${session.token}`,
			headers: { ...headers, "sec-fetch-site": "cross-site" },
		},
	] as const;
	for (const { expectedStatus, ...operation } of operations) {
		expect((await app.inject(operation)).statusCode, operation.method).toBe(
			expectedStatus,
		);
	}
	expect(openSession).not.toHaveBeenCalled();
	expect(saveProgress).not.toHaveBeenCalled();
	expect(releaseSession).not.toHaveBeenCalled();
	expect((await save(session)).statusCode).toBe(200);
});

test("missing and replaced sources yield useful errors and disappear from history", async () => {
	const missing = await app.inject({
		method: "POST",
		url: "/api/playback/sessions",
		headers,
		payload: { fileId: "file_unknown" },
	});
	expect(missing.statusCode).toBe(404);
	const session = await open();
	await save(session);
	await writeFile(join(root, "replacement.mp4"), "replacement video");
	await rename(join(root, "replacement.mp4"), join(root, "episode.mp4"));
	expect((await save(session, 2)).statusCode).toBe(409);
	expect(
		(await app.inject({ url: "/api/history", headers })).json().items,
	).toEqual([]);
	await rm(join(root, "episode.mp4"));
	const unavailable = await app.inject({
		method: "POST",
		url: "/api/playback/sessions",
		headers,
		payload: { fileId },
	});
	expect(unavailable.statusCode).toBe(404);
	expect(unavailable.json().error.code).toBe("RESOURCE_MISSING");
});

test("failed persistence uses typed errors and hides internal causes", async () => {
	vi.spyOn(database.playback, "get").mockImplementation(() => {
		throw new Error(`private database path ${directory}`);
	});
	const response = await app.inject({
		method: "POST",
		url: "/api/playback/sessions",
		headers,
		payload: { fileId },
	});
	expect(response.statusCode).toBe(500);
	expect(response.json().error.code).toBe("PLAYBACK_PERSISTENCE_FAILED");
	expect(response.body).not.toContain(directory);
	expect(response.json().error.requestId).toBe(
		response.headers["x-request-id"],
	);
});

test("unscanned libraries return unknown availability", async () => {
	await app.close();
	library = createLibraryModule({
		configuration: {
			settings: { resourceRoots: [root] },
			async update(next) {
				return next;
			},
		},
		index: new LibraryIndex(),
		logger,
	});
	playback = new PlaybackApplication({
		sources: library.sources,
		policy: playbackPolicy,
		repository: database.playback,
		logger,
	});
	app = createHttpApp({
		config: { host: "127.0.0.1", port: 3000 },
		logger,
		library,
		playback,
	});
	expect((await app.inject({ url: "/api/history", headers })).json()).toEqual({
		availability: "unknown",
		items: [],
	});
});

test("recent history includes completed and zero-position records, but excludes replaced files", async () => {
	const session = await open();
	for (const [sequence, positionMs] of [
		[1, 100000],
		[2, 0],
	]) {
		await app.inject({
			method: "PUT",
			url: `/api/playback/sessions/${session.token}/progress`,
			headers,
			payload: {
				generation: session.progress.generation,
				sourceVersion: session.sourceVersion,
				sequence,
				positionMs,
				durationMs: 100000,
			},
		});
		const history = await app.inject({
			method: "GET",
			url: "/api/history",
			headers,
		});
		expect(history.statusCode).toBe(200);
		expect(history.headers["cache-control"]).toBe("no-store");
		expect(history.json().items).toHaveLength(1);
		expect(history.json().items[0].progress.positionMs).toBe(positionMs);
		expect(JSON.stringify(history.json())).not.toContain(root);
	}
	await writeFile(join(root, "episode.mp4"), "replacement with different size");
	const history = await app.inject({
		method: "GET",
		url: "/api/history",
		headers,
	});
	expect(history.json().items).toEqual([]);
});

test("history pages through ties and skips missing files before issuing a cursor", async () => {
	for (const name of ["another.mp4", "missing.mp4"])
		await writeFile(join(root, name), "video");
	await library.startScan();
	await library.waitForCompletion();
	for (const entry of library.getDirectory("root").children) {
		if (entry.kind !== "file") continue;
		const session = await playback.open(entry.id);
		database.playback.save(
			{
				sourceId: session.progress.sourceId,
				generation: session.progress.generation,
				sequence: 1,
				positionMs: 100,
				durationMs: null,
			},
			entry.name === "missing.mp4" ? 20 : 10,
		);
	}
	await rm(join(root, "missing.mp4"));
	const legacy = await app.inject({ url: "/api/history", headers });
	const first = await app.inject({
		url: "/api/history?limit=1&cursor=",
		headers,
	});
	expect(first.statusCode).toBe(200);
	const { items, nextCursor } = first.json();
	expect(legacy.json().items).toHaveLength(2);
	expect(items).toEqual(legacy.json().items.slice(0, 1));
	expect(nextCursor).toEqual(expect.any(String));
	const second = await app.inject({
		url: `/api/history?limit=1&cursor=${encodeURIComponent(nextCursor)}`,
		headers,
	});
	expect(second.statusCode).toBe(200);
	expect(second.json()).toEqual({
		availability: "checked",
		items: legacy.json().items.slice(1),
	});
});

test("history without a query uses the injected application default", async () => {
	const customPlayback = new PlaybackApplication({
		sources: library.sources,
		repository: database.playback,
		logger,
		policy: {
			...playbackPolicy,
			historyLimit: 1,
			maximumListLimit: 1,
		},
	});
	const customApp = createHttpApp({
		config: { host: "127.0.0.1", port: 3000 },
		logger,
		playback: customPlayback,
	});
	try {
		const response = await customApp.inject({ url: "/api/history", headers });
		expect(response.statusCode).toBe(200);
		expect(
			(await customApp.inject({ url: "/api/history?limit=2", headers }))
				.statusCode,
		).toBe(400);
	} finally {
		await customApp.close();
	}
});

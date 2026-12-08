import { execFile } from "node:child_process";
import {
	mkdir,
	mkdtemp,
	readFile,
	rename,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type {
	PlaybackSelectionResponse,
	PlaybackSessionResponse,
} from "@anishelf/contracts/http";
import { FfmpegExecutionAdapter, MediaTools } from "@anishelf/media-tools";
import Database from "better-sqlite3";
import pino from "pino";
import { expect, test, vi } from "vitest";
import { ApplicationDatabase } from "../../../../src/app/bootstrap/database.js";
import { startBackend } from "../../../../src/app/bootstrap/start-backend.js";
import { MetadataArtworkCache } from "../../../../src/modules/anime/external-works/metadata/infrastructure/artwork.js";
import { MediaAssetsApplication } from "../../../../src/modules/media/catalog.js";
import { MediaInspectionApplication } from "../../../../src/modules/media/inspection/application.js";
import type { PreparationApplication } from "../../../../src/modules/media/preparation/application/preparation.js";
import { createPreparationApplication } from "../../../../src/modules/media/preparation/create.js";
import { MediaProcessingApplication } from "../../../../src/modules/media/preparation/execution/application/processing.js";
import {
	preparationStartResponse,
	preparationTaskResponse,
} from "../../../../src/modules/media/preparation/http/presenters.js";
import { MediaPlanningApplication } from "../../../../src/modules/media/preparation/planning/application/planning.js";
import { PlaybackSelectionApplication } from "../../../../src/modules/playback/playback-selection/application/selection.js";
import { PlaybackApplication } from "../../../../src/modules/playback/progress/application/playback.js";
import { LibraryIndex } from "../../../../src/modules/resources/library/infrastructure/index.js";
import { builtinTranscodeProfiles } from "../../../../src/modules/system/configuration/public.js";
import {
	initializeCacheDirectory,
	resolveStorageLayout,
} from "../../../../src/platform/storage-layout.js";
import { createHttpApp } from "../../../support/http.js";
import { createLibraryModule } from "../../../support/library.js";
import { expectMediaDuration } from "../../../support/media.js";
import { settingsStore } from "../../../support/settings-store.js";
import { png } from "../../anime/metadata/support/metadata-fixture.js";

const run = promisify(execFile);
function required<T>(value: T | null | undefined): T {
	if (value === null || value === undefined)
		throw new Error("Missing fixture value");
	return value;
}
test("real prepared media, history and credentials survive legacy migration and cache clearing", async (context) => {
	const tools = MediaTools.create();
	const [ffmpegStatus, ffprobeStatus] = await Promise.all([
		tools.toolStatus("ffmpeg"),
		tools.toolStatus("ffprobe"),
	]);
	if (!ffmpegStatus.available || !ffprobeStatus.available) {
		context.skip();
		return;
	}
	const ffmpeg = ffmpegStatus.path;
	const root = await mkdtemp(join(tmpdir(), "anishelf-preparation-real-"));
	const dataDir = join(root, "data");
	const cacheParent = process.env.ANISHELF_TEST_CACHE_PARENT;
	const cacheDir = cacheParent
		? await mkdtemp(join(cacheParent, "anishelf-preparation-cache-"))
		: join(root, "cache");
	if (cacheParent)
		expect((await stat(cacheDir)).dev).not.toBe((await stat(root)).dev);
	const layout = resolveStorageLayout(dataDir, cacheDir, false);
	await initializeCacheDirectory(layout);
	const database = ApplicationDatabase.open(
		dataDir,
		undefined,
		undefined,
		cacheDir,
	);
	const media = join(root, "media");
	await mkdir(media);
	const sourcePath = join(media, "真实样本 $(literal).mkv");
	const logger = pino({ enabled: false });
	const index = new LibraryIndex();
	const library = createLibraryModule({
		index,
		configuration: settingsStore(media),
		logger,
	});
	const inspection = new MediaInspectionApplication({
		repository: database.inspections,
		sources: library.sources,
		tools,
	});
	let encodeStreams = false;
	const compatibility = new MediaPlanningApplication({
		sources: library.sources,
		inspection,
		profiles: () =>
			builtinTranscodeProfiles.map((p) => ({
				...p,
				video: {
					...p.video,
					filters: encodeStreams ? ["null"] : [],
				},
				audio: {
					...p.audio,
					filters: encodeStreams ? ["anull"] : [],
				},
			})),
	});
	const playback = new PlaybackApplication({
		sources: library.sources,
		repository: database.playback,
		logger,
	});
	let processing: MediaProcessingApplication | undefined;
	let preparation: PreparationApplication | undefined;
	let app: ReturnType<typeof createHttpApp> | undefined;
	const headers = { host: "127.0.0.1:3000" };
	async function start() {
		processing = new MediaProcessingApplication({
			sources: library.sources,
			inspection,
			tools,
			executor: new FfmpegExecutionAdapter(() => tools.toolStatus("ffmpeg")),
			processingDir: layout.processingDir,
			outputDir: join(layout.preparedMediaDir, ".staging"),
		});
		preparation = createPreparationApplication({
			probe: tools.probe.bind(tools),
			sources: library.sources,
			planning: compatibility,
			processing,
			repository: database.preparation,
			profiles: () =>
				builtinTranscodeProfiles.map((p) => ({
					...p,
					video: {
						...p.video,
						filters: encodeStreams ? ["null"] : [],
					},
					audio: {
						...p.audio,
						filters: encodeStreams ? ["anull"] : [],
					},
				})),
			preparedMediaDir: layout.preparedMediaDir,
			logger,
		});
		await preparation.initialize();
		app = createHttpApp({
			config: { host: "127.0.0.1", port: 3000 },
			logger,
			preparation,
			playback,
			playbackSelection: new PlaybackSelectionApplication({
				assets: new MediaAssetsApplication({
					inspection,
					preparation,
					sources: library.sources,
					logger,
				}),
				logger,
			}),
		});
	}
	try {
		await run(
			ffmpeg,
			[
				"-nostdin",
				"-v",
				"error",
				"-f",
				"lavfi",
				"-i",
				"testsrc2=size=128x72:rate=12",
				"-f",
				"lavfi",
				"-i",
				"sine=frequency=440:sample_rate=48000",
				"-t",
				"1.25",
				"-c:v",
				"libx264",
				"-pix_fmt",
				"yuv420p",
				"-c:a",
				"aac",
				sourcePath,
			],
			{ timeout: 30000 },
		);
		const sourceInfo = await tools.probe(sourcePath);
		await library.startScan();
		await library.waitForCompletion();
		const file = [...index.snapshot.entriesById.values()].find(
			(entry) => entry.kind === "file",
		);
		if (!file) throw new Error("Missing source");
		const source = await library.sources.resolveSource(file.id);
		const profile = builtinTranscodeProfiles[0];
		if (!profile) throw new Error("Missing profile");
		await start();
		const progressSessionResponse = await required(app).inject({
			method: "POST",
			url: "/api/playback/sessions",
			headers,
			payload: { fileId: file.id },
		});
		expect(progressSessionResponse.statusCode).toBe(201);
		const progressSession =
			progressSessionResponse.json<PlaybackSessionResponse>();
		const starts = vi.spyOn(required(processing), "start");
		for (const mode of ["remux", "transcode"] as const) {
			encodeStreams = mode === "transcode";
			const request = {
				sourceVersion: source.identity.sourceVersion,
				profileId: profile.id,
			};
			const response = await required(app).inject({
				method: "POST",
				url: `/api/files/${file.id}/preparations`,
				headers,
				payload: request,
			});
			expect(response.statusCode).toBe(200);
			const id = response.json().task.id as string;
			await vi.waitFor(
				async () =>
					expect(
						preparationTaskResponse(await required(preparation).get(id)).status,
					).toBe("ready"),
				{ timeout: 15000 },
			);
			const task = preparationTaskResponse(await required(preparation).get(id));
			expect(task.mode).toBe(mode);
			const selectionResponse = await required(app).inject({
				method: "POST",
				url: "/api/playback/selection",
				headers,
				payload: {
					fileId: file.id,
					sourceVersion: source.identity.sourceVersion,
					...(mode === "transcode" ? { assetId: task.artifactId } : {}),
				},
			});
			expect(selectionResponse.statusCode, selectionResponse.body).toBe(200);
			const selection = selectionResponse.json<PlaybackSelectionResponse>();
			expect(selection.active?.asset.id).toBe(task.artifactId);
			expect(selection.active?.asset.kind).toBe("prepared");
			expect(selection.active?.resource.url).toBe(task.resource?.url);
			const save = await required(app).inject({
				method: "PUT",
				url: `/api/playback/sessions/${progressSession.token}/progress`,
				headers,
				payload: {
					generation: progressSession.progress.generation,
					sourceVersion: progressSession.sourceVersion,
					sequence: starts.mock.calls.length,
					positionMs: 500,
					durationMs: 1250,
				},
			});
			expect(save.statusCode).toBe(200);
			expect(save.json().progress.generation).toBe(
				progressSession.progress.generation,
			);

			const prepared = await required(app).inject({
				url: required(task.resource?.url),
				headers,
			});
			expect(prepared.statusCode).toBe(200);
			const path = join(root, `${mode}.mp4`);
			await writeFile(path, prepared.rawPayload);
			const info = await tools.probe(path);
			expectMediaDuration(info.duration, sourceInfo.duration);
			await run(
				ffmpeg,
				[
					"-nostdin",
					"-v",
					"error",
					"-ss",
					"0.75",
					"-i",
					path,
					"-frames:v",
					"1",
					"-f",
					"null",
					"-",
				],
				{ timeout: 30000 },
			);
			const range = await required(app).inject({
				url: required(task.resource?.url),
				headers: { ...headers, range: "bytes=0-31" },
			});
			expect(range.statusCode).toBe(206);
			expect(range.rawPayload).toEqual(prepared.rawPayload.subarray(0, 32));
			const duplicate = preparationStartResponse(
				await required(preparation).create({
					...request,
					fileId: file.id,
				}),
			);
			expect(duplicate.kind).toBe("task");
			if (duplicate.kind === "task") expect(duplicate.task.id).toBe(id);
		}
		expect(starts).toHaveBeenCalledTimes(2);
		const tasks = (await required(preparation).list()).tasks.map(
			preparationTaskResponse,
		);
		expect(
			database.inspections.find(source.identity.scopeId, file.id),
		).not.toBeNull();
		const sourceId = database.playback.registerSource(source.identity).id;
		const workId = "retained-work";
		const episodeId = "retained-episode";
		const raw = new Database(join(dataDir, "anishelf.sqlite"));
		try {
			raw
				.prepare(
					"INSERT INTO catalog_works (id, revision, created_at, updated_at) VALUES (?, 1, 1, 1)",
				)
				.run(workId);
		} finally {
			raw.close();
		}
		database.catalog.saveEpisode({
			id: episodeId,
			workId,
			kind: "regular",
			number: "1",
			label: "Episode 1",
			provenance: "confirmed",
		});
		database.catalog.replaceAssociations(sourceId, [
			{
				sourceId,
				episodeId,
				rawNumbers: ["1"],
				reason: "Confirmed fixture",
				operationKey: "migration",
				offset: 0,
			},
		]);
		const now = Date.now();
		const requestId = "pending-download";
		expect(
			database.acquisitionDownloads.reserve({
				id: requestId,
				revision: "revision",
				workKey: "anilist:anime:1",
				candidateId: "candidate",
				episode: 2,
				title: "Pending download",
				hash: "unresolved:pending-download",
				expectedHash: null,
				source: "source-reference",
				destination: {
					revision: "destination",
					scopeId: source.identity.scopeId,
					path: media,
					connectionGeneration: "client",
					validated: true,
					visibilityVerified: false,
				},
				directory: "pending",
				origin: "one-off",
				oneOff: { mode: "manual" },
				subscriptionRevision: null,
				state: "pending",
				transfer: null,
				progress: null,
				ingestion: "not-ready",
				error: null,
				attempts: 0,
				nextAttemptAt: now + 86_400_000,
				observedAt: null,
				updatedAt: now,
				createdAt: now,
				sourceIdentity: null,
				lastCommand: null,
			}),
		).toBe(true);
		const imageFetch = vi.fn(async () => new Response(png));
		const cacheArtwork = async (db: ApplicationDatabase) => {
			const cache = new MetadataArtworkCache({
				dataDir,
				directory: layout.artworkDir,
				store: db.metadata,
				hosts: ["s4.anilist.co"],
				fetch: imageFetch,
			});
			try {
				await cache.initialize();
				const art = await cache.get(
					"fixture-cover",
					"https://s4.anilist.co/fixture.png",
					{},
				);
				expect(art.status).toBe("ready");
				return required(art.id);
			} finally {
				await cache.close();
			}
		};
		const artworkId = await cacheArtwork(database);
		await required(app).close();
		await required(processing).close();
		database.close();

		const legacy = join(dataDir, "cache", "prepared-media");
		await mkdir(legacy, { recursive: true });
		await writeFile(join(legacy, "keep.txt"), "operator file");
		for (const task of tasks) {
			const filename = `${task.artifactId}.media`;
			await rename(
				join(layout.preparedMediaDir, filename),
				join(legacy, filename),
			);
		}
		const deviceToken = "s".repeat(43);
		const startBackendForStorage = () =>
			startBackend({
				env: {
					PATH: process.env.PATH,
					ANISHELF_DATA_DIR: dataDir,
					ANISHELF_CACHE_DIR: cacheDir,
					ANISHELF_INITIAL_RESOURCE_ROOTS: media,
					ANISHELF_HOST: "127.0.0.1",
					ANISHELF_LOG_LEVEL: "error",
				},
				listenPort: 0,
				localDeviceToken: deviceToken,
			});
		const apiHeaders = { Authorization: `Bearer ${deviceToken}` };
		const waitForLibrary = async (origin: string) => {
			await vi.waitFor(async () => {
				const response = await fetch(new URL("/api/library", origin), {
					headers: apiHeaders,
				});
				expect(await response.json()).toMatchObject({ ready: true });
			});
		};
		const upgraded = await startBackendForStorage();
		let accessLink: string;
		try {
			await waitForLibrary(upgraded.origin);
			for (const task of tasks) {
				const result = await fetch(
					new URL(required(task.resource?.url), upgraded.origin),
					{
						headers: { ...apiHeaders, Range: "bytes=0-31" },
					},
				);
				expect(result.status).toBe(206);
				expect((await result.arrayBuffer()).byteLength).toBe(32);
			}
			const issue = await fetch(
				new URL(`/api/media/${file.id}/access-link`, upgraded.origin),
				{ method: "POST", headers: apiHeaders },
			);
			expect(issue.ok).toBe(true);
			accessLink = ((await issue.json()) as { url: string }).url;
			const externalUpgraded = await fetch(
				new URL(accessLink, upgraded.origin),
				{
					headers: { Range: "bytes=0-31" },
				},
			);
			expect(externalUpgraded.status).toBe(206);
			expect((await externalUpgraded.arrayBuffer()).byteLength).toBe(32);
			const artwork = await fetch(
				new URL(`/api/metadata/artwork/${artworkId}`, upgraded.origin),
				{ headers: apiHeaders },
			);
			expect(artwork.headers.get("Content-Type")).toBe("image/webp");
			await artwork.arrayBuffer();
		} finally {
			await upgraded.close();
		}
		expect(await readFile(join(legacy, "keep.txt"), "utf8")).toBe(
			"operator file",
		);
		const credentials = await readFile(join(dataDir, "auth.json"));
		const sessionKey = await readFile(join(dataDir, "auth-session.key"));
		await rm(cacheDir, { recursive: true });
		const cleared = await startBackendForStorage();
		try {
			await waitForLibrary(cleared.origin);
			const expired = await fetch(new URL(accessLink, cleared.origin), {
				headers: { Range: "bytes=0-31" },
			});
			expect(expired.status).toBe(401);
			await expired.arrayBuffer();
			const reissued = await fetch(
				new URL(`/api/media/${file.id}/access-link`, cleared.origin),
				{ method: "POST", headers: apiHeaders },
			);
			expect(reissued.ok).toBe(true);
			const clearedAccessLink = ((await reissued.json()) as { url: string })
				.url;
			const external = await fetch(new URL(clearedAccessLink, cleared.origin), {
				headers: { Range: "bytes=0-31" },
			});
			expect(external.status).toBe(206);
			expect((await external.arrayBuffer()).byteLength).toBe(32);
			const history = await fetch(new URL("/api/history", cleared.origin), {
				headers: apiHeaders,
			});
			expect(await history.json()).toMatchObject({
				items: expect.arrayContaining([
					expect.objectContaining({
						progress: expect.objectContaining({ positionMs: 500 }),
					}),
				]),
			});
			const task = required(tasks[0]);
			const prepared = await fetch(
				new URL(required(task.resource?.url), cleared.origin),
				{
					headers: { ...apiHeaders, Range: "bytes=0-31" },
				},
			);
			expect(prepared.status).toBe(206);
			await prepared.arrayBuffer();
			const inspect = await fetch(
				new URL(`/api/files/${file.id}/preparation-source`, cleared.origin),
				{ headers: apiHeaders },
			);
			expect(inspect.status).toBe(200);
			await inspect.json();
		} finally {
			await cleared.close();
		}
		expect(await readFile(join(dataDir, "auth.json"))).toEqual(credentials);
		expect(await readFile(join(dataDir, "auth-session.key"))).toEqual(
			sessionKey,
		);
		const restored = ApplicationDatabase.open(
			dataDir,
			undefined,
			undefined,
			cacheDir,
		);
		try {
			expect(restored.catalog.associations(sourceId)).toEqual([
				expect.objectContaining({ episodeId }),
			]);
			expect(restored.acquisitionDownloads.intent(requestId)).toMatchObject({
				id: requestId,
				state: "pending",
			});
			expect(
				restored.inspections.find(source.identity.scopeId, file.id),
			).not.toBeNull();
			expect(restored.metadata.artwork(artworkId)).toBeNull();
			expect(await cacheArtwork(restored)).toBe(artworkId);
			expect(imageFetch).toHaveBeenCalledTimes(2);
		} finally {
			restored.close();
		}
	} finally {
		await app?.close();
		await processing?.close();
		playback.close();
		await inspection.close();
		await library.close();
		database.close();
		await rm(cacheDir, { recursive: true, force: true });
		await rm(root, { recursive: true, force: true });
	}
}, 60000);

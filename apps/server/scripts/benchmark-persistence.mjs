import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { compareSqlite } from "./benchmark-sqlite.mjs";

const backend = process.env.ANISHELF_BENCHMARK_BACKEND_DIR
	? pathToFileURL(resolve(process.env.ANISHELF_BENCHMARK_BACKEND_DIR) + sep)
	: new URL("../dist/", import.meta.url);
const fileCount = 5_000;
const coverCount = 12;
const heartbeats = 240;
const resourceScope = "s".repeat(43);

function measurement() {
	const started = performance.now();
	const peak = { rss: 0, heapUsed: 0, external: 0, arrayBuffers: 0 };
	const sample = (memory = process.memoryUsage()) => {
		for (const field of Object.keys(peak))
			peak[field] = Math.max(peak[field], memory[field]);
	};
	return {
		sample,
		report(settled = process.memoryUsage()) {
			sample(settled);
			return {
				durationMs: Math.round(performance.now() - started),
				peak,
				settled,
			};
		},
	};
}

async function scan(root) {
	const data = join(root, "state");
	const library = join(root, "library");
	await mkdir(library);
	for (let group = 0; group < 25; group++) {
		const directory = join(library, `Series ${group}`);
		await mkdir(directory);
		await Promise.all(
			Array.from({ length: fileCount / 25 }, (_, i) =>
				writeFile(join(directory, `Episode ${i}.mkv`), ""),
			),
		);
	}
	const entry = new URL("app/bootstrap/start-backend.js", backend).href;
	const child = spawn(
		process.execPath,
		[
			"--input-type=module",
			"-e",
			`
		import { startBackend } from ${JSON.stringify(entry)};
		const timer = setInterval(() => console.log(JSON.stringify({ sample: process.memoryUsage() })), 20);
		const app = await startBackend({ env: process.env, listenPort: 0 }).catch(error => { clearInterval(timer); throw error; });
		process.once("SIGTERM", () => { clearInterval(timer); void app.close(); });
	`,
		],
		{
			env: {
				...process.env,
				ANISHELF_DATA_DIR: data,
				ANISHELF_CACHE_DIR: join(root, "cache"),
				ANISHELF_INITIAL_RESOURCE_ROOTS: library,
				ANISHELF_HOST: "127.0.0.1",
				ANISHELF_LOG_LEVEL: "info",
				ANISHELF_LOG_DESTINATION: "stdout",
			},
			stdio: ["ignore", "pipe", "inherit"],
		},
	);
	const exit = once(child, "exit");
	const deadline = setTimeout(() => child.kill("SIGKILL"), 60_000);
	const cold = measurement();
	let startedMs;
	let scannedMs;
	const lines = createInterface({ input: child.stdout });
	let lastSample;
	try {
		for await (const line of lines) {
			if (!line.startsWith("{")) continue;
			const record = JSON.parse(line);
			if (record.sample) {
				lastSample = record.sample;
				cold.sample(lastSample);
			}
			if (record.event === "application.started")
				startedMs = cold.report(lastSample).durationMs;
			if (record.event === "scan.completed")
				scannedMs = cold.report(lastSample).durationMs;
			if (startedMs !== undefined && scannedMs !== undefined && record.sample)
				break;
		}
		if (startedMs === undefined || scannedMs === undefined)
			throw new Error("Cold scan did not complete");
		return { startedMs, scannedMs, ...cold.report(lastSample) };
	} finally {
		child.kill("SIGTERM");
		await exit;
		clearTimeout(deadline);
	}
}

async function hotPaths(root) {
	const { ApplicationDatabase } = await import(
		new URL("app/bootstrap/database.js", backend)
	);
	const { LibraryIndex } = await import(
		new URL("modules/resources/library/infrastructure/index.js", backend)
	);
	const { MetadataArtworkCache } = await import(
		new URL(
			"modules/anime/external-works/metadata/infrastructure/artwork.js",
			backend,
		)
	);
	const { createResourceId } = await import(
		new URL("modules/resources/library/domain/model.js", backend)
	);
	const index = new LibraryIndex();
	const files = Array.from({ length: fileCount }, (_, id) => ({
		kind: "file",
		id: createResourceId("file", `episode-${id}.mkv`),
		parentId: "root",
		relativePath: `episode-${id}.mkv`,
		name: `Episode ${id}`,
	}));
	index.replace([
		{
			kind: "directory",
			id: "root",
			parentId: null,
			name: "root",
			relativePath: "",
		},
		...files,
	]);
	const change = measurement();
	change.sample();
	index.apply([{ ...files[0], name: "Renamed episode" }], []);
	const singleFileUpdate = change.report();

	const image = await sharp({
		create: { width: 1200, height: 800, channels: 3, background: "#8ab3cf" },
	})
		.png()
		.toBuffer();
	const directory = join(root, "hot-paths");
	const db = ApplicationDatabase.open(directory);
	let coverRequests = 0;
	const art = new MetadataArtworkCache({
		dataDir: directory,
		store: db.metadata,
		hosts: ["example.test"],
		fetch: async () => {
			coverRequests++;
			return new Response(image, { headers: { "Content-Type": "image/png" } });
		},
	});
	try {
		await art.initialize();
		const covers = measurement();
		covers.sample();
		const sampler = setInterval(covers.sample.bind(covers, undefined), 10);
		try {
			const cached = await Promise.all(
				Array.from({ length: coverCount }, (_, id) =>
					art.get(`cover-${id}`, `https://example.test/${id}.png`, {}),
				),
			);
			if (cached.some((entry) => entry.status !== "ready"))
				throw new Error("Cover cache workload failed");
		} finally {
			clearInterval(sampler);
		}
		const concurrentCovers = {
			...covers.report(),
			bytes: db.metadata
				.artworks()
				.reduce((total, asset) => total + asset.sizeBytes, 0),
		};

		const warm = measurement();
		warm.sample();
		const requestsBefore = coverRequests;
		const warmStatuses = await Promise.all(
			Array.from({ length: coverCount }, (_, id) =>
				art.get(`cover-${id}`, `https://example.test/${id}.png`, {}),
			),
		);
		if (
			warmStatuses.some((entry) => entry.status !== "ready") ||
			coverRequests !== requestsBefore
		)
			throw new Error("Warm cover requests did not reuse cached bytes.");
		const warmCovers = {
			...warm.report(),
			upstreamRequests: coverRequests - requestsBefore,
		};

		const startedAt = Date.now();
		const sourceId = db.playback.registerSource({
			scopeId: resourceScope,
			fileId: "episode",
			relativePath: "episode.mkv",
			sourceVersion: "v1",
		}).id;
		const { generation } = db.playback.openGeneration(sourceId);
		const wal = join(directory, "anishelf.sqlite-wal");
		const before = (await stat(wal)).size;
		const playback = measurement();
		playback.sample();
		for (let sequence = 1; sequence <= heartbeats; sequence++) {
			const positionMs = sequence * 15_000;
			const saved = db.playback.save(
				{ sourceId, generation, sequence, positionMs, durationMs: 3_600_000 },
				startedAt + positionMs,
			);
			if (saved.status !== "saved")
				throw new Error("Playback write was rejected");
		}
		return {
			singleFileUpdate,
			concurrentCovers,
			warmCovers,
			playback: {
				...playback.report(),
				transactions: heartbeats,
				walGrowthBytes: (await stat(wal)).size - before,
			},
		};
	} finally {
		await art.close();
		db.close();
	}
}

const root = await mkdtemp(
	join(
		process.env.ANISHELF_BENCHMARK_WORK_DIR ?? tmpdir(),
		"anishelf-persistence-benchmark-",
	),
);
try {
	console.log(
		JSON.stringify(
			process.argv.includes("--sqlite")
				? {
						node: process.version,
						platform: process.platform,
						sqlite: await compareSqlite(root, backend),
					}
				: {
						node: process.version,
						platform: process.platform,
						fileCount,
						coverCount,
						cold: await scan(root),
						...(await hotPaths(root)),
					},
			null,
			2,
		),
	);
} finally {
	await rm(root, { recursive: true, force: true });
}

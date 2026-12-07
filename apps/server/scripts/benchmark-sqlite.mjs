import { execFile as exec } from "node:child_process";
import { copyFile, mkdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import Database from "better-sqlite3";

const execFile = promisify(exec);
const filename = fileURLToPath(import.meta.url);
const rows = 12_000;
const samples = 20;
const variants = {
	baseline: "",
	pageCache32MiB: "cache_size = -32000",
	memoryTempStore: "temp_store = MEMORY",
	synchronousNormal: "synchronous = NORMAL",
};

function seed(path) {
	const connection = new Database(path);
	try {
		connection.pragma("journal_mode = WAL");
		connection.exec(`
			WITH RECURSIVE seq(n) AS (
				VALUES(1) UNION ALL SELECT n + 1 FROM seq WHERE n < ${rows}
			) INSERT INTO metadata_snapshots
				(id, key, kind, fetched_at, expires_at, accessed_at, failure_present, data)
			SELECT 'id-'||n, 'work-'||n, 'detail', n, n+1, n, 0,
				json_object('title', printf('%0900d', (n*73)%11997)) FROM seq;
			INSERT INTO resource_roots (id, created_at_ms) VALUES ('root', 1);
			INSERT INTO media_sources (id, root_id, file_id, relative_path, source_version, created_at_ms)
			VALUES ('source', 'root', 'file', 'episode.mkv', 'v1', 1);
			INSERT INTO playback_progress (source_id) VALUES ('source');
		`);
		connection.pragma("wal_checkpoint(TRUNCATE)");
	} finally {
		connection.close();
	}
}

function percentile(times, fraction) {
	return Number(
		times
			.toSorted((a, b) => a - b)
			[Math.ceil(times.length * fraction) - 1].toFixed(2),
	);
}

async function trial(path, variant) {
	const db = new Database(path);
	try {
		db.pragma("journal_mode = WAL");
		db.pragma("synchronous = FULL");
		if (variants[variant]) db.pragma(variants[variant]);
		const get = db.prepare("SELECT data FROM metadata_snapshots WHERE id = ?");
		const ordered = db.prepare(`
			SELECT id FROM metadata_snapshots
			WHERE kind = 'detail'
			ORDER BY json_extract(data, '$.title')
			LIMIT 200 OFFSET ?
		`);
		const sample = (operation) => {
			const begin = performance.now();
			operation();
			return performance.now() - begin;
		};
		const startRss = process.memoryUsage.rss();
		let peakRss = startRss;
		const pointReads = [];
		const sorts = [];
		for (let i = 0; i < samples; i++) {
			pointReads.push(
				sample(() => {
					for (let row = 1; row <= rows; row += 6)
						get.get(`id-${((i + row * 917) % rows) + 1}`);
				}),
			);
			peakRss = Math.max(peakRss, process.memoryUsage.rss());
			sorts.push(sample(() => ordered.all(i * 200)));
			peakRss = Math.max(peakRss, process.memoryUsage.rss());
		}
		const write = db.transaction((sequence) => {
			db.prepare(`
				UPDATE playback_progress SET last_sequence = ?, position_ms = ?, last_viewed_at_ms = ?
				WHERE source_id = 'source'
			`).run(sequence, sequence * 15000, sequence * 15000);
		});
		const wal = `${path}-wal`;
		const before = (await stat(wal)).size;
		const playbackWritesMs = sample(() => {
			for (let sequence = 1; sequence <= 240; sequence++) write(sequence);
		});
		return {
			cachePages: db.pragma("cache_size", { simple: true }),
			tempStore: db.pragma("temp_store", { simple: true }),
			synchronous: db.pragma("synchronous", { simple: true }),
			pointReadMedianMs: percentile(pointReads, 0.5),
			sortMedianMs: percentile(sorts, 0.5),
			sortP95Ms: percentile(sorts, 0.95),
			playbackWritesMs: Number(playbackWritesMs.toFixed(2)),
			walGrowthBytes: (await stat(wal)).size - before,
			sampledRssGrowthMiB: Number(
				((peakRss - startRss) / 1024 ** 2).toFixed(1),
			),
		};
	} finally {
		db.close();
	}
}

export async function compareSqlite(root, backend) {
	const { ApplicationDatabase } = await import(
		new URL("app/bootstrap/database.js", backend)
	);
	const directory = join(root, "sqlite-tuning");
	const template = join(directory, "anishelf.sqlite");
	await mkdir(directory);
	ApplicationDatabase.open(directory).close();
	seed(template);
	const trials = {};
	for (const variant of Object.keys(variants)) {
		const path = join(directory, `${variant}.sqlite`);
		await copyFile(template, path);
		const { stdout } = await execFile(process.execPath, [
			filename,
			path,
			variant,
		]);
		trials[variant] = JSON.parse(stdout);
	}
	return { rows, samples, trials };
}

if (process.argv[1] === filename) {
	const [, , path, variant] = process.argv;
	if (!path || !Object.hasOwn(variants, variant))
		throw new Error("Missing SQLite benchmark trial.");
	console.log(JSON.stringify(await trial(path, variant)));
}

import {
	chmod,
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { JackettConfigurationFile } from "../../../src/modules/acquisition/sources/jackett/configuration.js";
import {
	QbittorrentConfigurationFile,
	readBundledConnection,
} from "../../../src/modules/acquisition/torrent-clients/qbittorrent/configuration.js";
import * as filesystem from "../../../src/platform/filesystem.js";

const directories: string[] = [];
afterEach(async () => {
	vi.restoreAllMocks();
	await Promise.all(
		directories
			.splice(0)
			.map((path) => rm(path, { recursive: true, force: true })),
	);
});

async function dataDirectory() {
	const directory = await mkdtemp(join(tmpdir(), "anishelf-private-config-"));
	directories.push(directory);
	return directory;
}

const legacy = { version: 1, generation: "legacy" } as const;
const qbittorrentConnection = {
	url: "http://qbittorrent.test:8080",
	username: "test-user",
	password: "test-password",
};
const providers = [
	{
		name: "Jackett",
		filename: "jackett.json",
		ConfigurationFile: JackettConfigurationFile,
		connection: {
			url: "http://jackett.test:9117",
			apiKey: "test-key",
			origin: "external",
			indexers: ["example"],
		},
	},
	{
		name: "qBittorrent",
		filename: "qbittorrent.json",
		ConfigurationFile: QbittorrentConfigurationFile,
		connection: qbittorrentConnection,
	},
];

test.each(providers)(
	"$name reads v1 files, repairs modes, and rejects malformed and oversized configurations",
	async ({ name, filename, ConfigurationFile, connection }) => {
		const data = await dataDirectory();
		const file = new ConfigurationFile(data);
		const directory = join(data, "acquisition");
		const path = join(directory, filename);
		await expect(file.read()).resolves.toBeNull();
		await mkdir(directory);
		await expect(file.read()).resolves.toBeNull();
		const saved = { ...legacy, connection };
		await writeFile(path, JSON.stringify(saved));
		if (process.platform !== "win32") {
			await chmod(directory, 0o755);
			await chmod(path, 0o644);
		}
		await expect(file.read()).resolves.toEqual(saved);
		if (process.platform !== "win32") {
			expect((await stat(directory)).mode & 0o777).toBe(0o700);
			expect((await stat(path)).mode & 0o777).toBe(0o600);
		}
		for (const invalid of [
			"{",
			JSON.stringify({ ...saved, version: 2 }),
			JSON.stringify(saved).padEnd(64 * 1024 + 1),
		]) {
			await writeFile(path, invalid);
			await expect(file.read()).rejects.toMatchObject({
				code: "ACQUISITION_UNAVAILABLE",
				message: `${name} configuration could not be read.`,
			});
		}
	},
);

test.each(providers)(
	"$name preserves its previous file when replacement fails and can retry",
	async ({ name, filename, ConfigurationFile }) => {
		const data = await dataDirectory();
		const file = new ConfigurationFile(data);
		const directory = join(data, "acquisition");
		const path = join(directory, filename);
		const previous = { ...legacy, connection: null };
		await file.write(previous);
		if (process.platform !== "win32") {
			expect((await stat(directory)).mode & 0o777).toBe(0o700);
			expect((await stat(path)).mode & 0o777).toBe(0o600);
		}
		const next = { ...previous, generation: "next" };
		const replace = vi
			.spyOn(filesystem, "renameFile")
			.mockRejectedValueOnce(new Error("Replacement failed."));
		await expect(file.write(next)).rejects.toMatchObject({
			code: "ACQUISITION_UNAVAILABLE",
			message: `${name} configuration could not be saved.`,
		});
		expect(replace).toHaveBeenCalledTimes(1);
		expect(await readFile(path, "utf8")).toBe(JSON.stringify(previous));
		expect(await readdir(directory)).toEqual([filename]);
		await file.write(next);
		await expect(new ConfigurationFile(data).read()).resolves.toEqual(next);
	},
);

test("the external bundled connection requires its marker and leaves file modes alone", async () => {
	const path = join(await dataDirectory(), "bundled.json");
	const value = { ...legacy, connection: qbittorrentConnection };
	await writeFile(path, JSON.stringify(value));
	await expect(readBundledConnection(path)).rejects.toMatchObject({
		code: "ACQUISITION_UNAVAILABLE",
		message: "Bundled qBittorrent credentials could not be loaded.",
	});
	const bundled = { ...value, bundled: true };
	await writeFile(path, JSON.stringify(bundled));
	if (process.platform !== "win32") await chmod(path, 0o644);
	await expect(readBundledConnection(path)).resolves.toEqual(bundled);
	if (process.platform !== "win32")
		expect((await stat(path)).mode & 0o777).toBe(0o644);
});

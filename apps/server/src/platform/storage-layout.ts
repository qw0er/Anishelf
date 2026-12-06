import { createHash } from "node:crypto";
import { lstat, mkdir, readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { userCacheDir, userDataDir } from "platformdirs";
import { DomainError } from "../shared/errors.js";
import { canonicalPath } from "./canonical-path.js";
import { pathContains } from "./paths.js";
import { writeStateFile } from "./state-file.js";
import { storageRules } from "./storage.js";

export interface StorageLayout {
	dataDir: string;
	cacheDir: string;
	preparedMediaDir: string;
	processingDir: string;
	artworkDir: string;
}

export function resolveStorageLayout(
	dataDir: string,
	cacheOverride: string | undefined,
	system: boolean,
): StorageLayout {
	const defaultData = system
		? "/var/lib/anishelf"
		: userDataDir("anishelf", false);
	const defaultCache = system
		? "/var/cache/anishelf"
		: userCacheDir(
				process.platform === "win32" ? "anishelf-cache" : "anishelf",
				false,
			);
	const profile = createHash("sha256").update(resolve(dataDir)).digest("hex");
	const cacheDir =
		cacheOverride ??
		(resolve(dataDir) === resolve(defaultData)
			? defaultCache
			: join(`${defaultCache}-instances`, profile));
	return {
		dataDir,
		cacheDir,
		preparedMediaDir: join(dataDir, "prepared-media"),
		processingDir: join(cacheDir, "media-processing"),
		artworkDir: join(cacheDir, "metadata-artwork"),
	};
}

export async function validateCacheSeparation(
	cacheDir: string,
	protectedPaths: readonly string[],
): Promise<void> {
	const cache = await canonicalPath(cacheDir);
	for (const path of protectedPaths) {
		const protectedPath = await canonicalPath(path);
		if (
			pathContains(cache, protectedPath) ||
			pathContains(protectedPath, cache)
		)
			throw new DomainError(
				"CONFIG_INVALID",
				"cacheDir must be separate from application data, file logs, offline storage and resource directories.",
			);
	}
}

export async function initializeCacheDirectory(
	layout: StorageLayout,
): Promise<void> {
	await mkdir(layout.cacheDir, {
		recursive: true,
		mode: storageRules.directoryMode,
	});
	const root = await lstat(layout.cacheDir);
	if (!root.isDirectory() || root.isSymbolicLink())
		throw new DomainError(
			"CONFIG_INVALID",
			"cacheDir must be a private directory.",
		);
	const filename = ".anishelf-cache-owner";
	const marker = join(layout.cacheDir, filename);
	const owner = `${await canonicalPath(layout.dataDir)}\n`;
	const entries = await readdir(layout.cacheDir);
	if (entries.length === 0)
		await writeStateFile(marker, owner, { createOnly: true });
	const state = await lstat(marker).catch((error: NodeJS.ErrnoException) => {
		if (error.code !== "ENOENT") throw error;
	});
	if (
		!state?.isFile() ||
		state.size !== Buffer.byteLength(owner) ||
		(await readFile(marker, "utf8")) !== owner
	)
		throw new DomainError(
			"CONFIG_INVALID",
			"cacheDir contains files and is not owned by this Anishelf installation.",
		);
}

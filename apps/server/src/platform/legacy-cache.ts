import { lstat, readdir, rmdir } from "node:fs/promises";
import { join } from "node:path";
import type { Logger } from "pino";
import { removeFile } from "./filesystem.js";

// LEGACY_COMPAT(storage-legacy-caches): Remove retired on-disk cache directories left by pre-v3.0.0 versions.
export async function cleanupLegacyCaches(
	dataDir: string,
	logger: Logger,
): Promise<void> {
	const root = join(dataDir, "cache");
	try {
		await cleanupRetiredFiles(join(dataDir, "subtitle-fonts"));
		if (!(await lstat(root).catch(missing))?.isDirectory()) return;
		await cleanupRetiredFiles(join(root, "subtitles"));
		for (const name of [
			"metadata-artwork",
			"media-processing",
			"prepared-media",
		]) {
			const dir = join(root, name);
			const info = await lstat(dir).catch(missing);
			if (!info?.isDirectory()) continue;
			for (const entry of await readdir(dir, { withFileTypes: true })) {
				if (
					name === "metadata-artwork" &&
					entry.isFile() &&
					/^(?:[a-f0-9]{64}|[a-f0-9-]{36}\.pending)$/.test(entry.name)
				)
					await removeFile(join(dir, entry.name), { force: true });
				if (
					name === "media-processing" &&
					entry.isDirectory() &&
					/^job-[a-zA-Z0-9]{6}$/.test(entry.name)
				)
					await removeFile(join(dir, entry.name), {
						recursive: true,
						force: true,
					});
			}
			await removeEmptyDirectory(dir);
		}
		await removeEmptyDirectory(root);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
		logger.warn(
			{ event: "storage.legacy_cache_cleanup_deferred", err: error },
			"Legacy cache cleanup will retry.",
		);
	}
}

function missing(error: NodeJS.ErrnoException): undefined {
	if (error.code !== "ENOENT") throw error;
}

async function removeEmptyDirectory(path: string) {
	await rmdir(path).catch((error: NodeJS.ErrnoException) => {
		if (error.code !== "ENOTEMPTY" && error.code !== "ENOENT") throw error;
	});
}

async function cleanupRetiredFiles(path: string) {
	const directory = await lstat(path).catch(missing);
	if (!directory?.isDirectory()) return;
	for (const entry of await readdir(path, { withFileTypes: true }))
		if (
			entry.isFile() &&
			/^(?:[a-f0-9]{64}(?:\.[a-z0-9]{1,8})?|[a-f0-9-]{36}\.pending)$/.test(
				entry.name,
			)
		)
			await removeFile(join(path, entry.name), { force: true });
	await removeEmptyDirectory(path);
}

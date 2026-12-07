import { createHash } from "node:crypto";
import { constants } from "node:fs";
import {
	copyFile,
	lstat,
	mkdir,
	open,
	readdir,
	statfs,
} from "node:fs/promises";
import { join } from "node:path";
import type { MediaInfo } from "@anishelf/media-tools";
import type { Logger } from "pino";
import {
	isWindowsSharingError,
	removeFile,
	renameFile,
	syncDirectory,
} from "../../../platform/filesystem.js";
import { storageRules } from "../../../platform/storage.js";
import type { PreparedArtifact } from "../preparation/public.js";
import { InvalidPreparedMediaError } from "./public.js";

/** Private files addressed only by opaque execution fingerprints. */
export class PreparedMediaFiles {
	constructor(
		private readonly root: string,
		private readonly logger?: Logger,
		private readonly legacyRoot?: string,
	) {}
	path(id: string): string {
		if (!/^[a-f0-9]{64}$/.test(id))
			throw new Error("Invalid prepared artifact identity.");
		return join(this.root, `${id}.media`);
	}
	async initialize(
		artifacts: PreparedArtifact[],
		minimumFreeBytes: number,
	): Promise<Set<string>> {
		await mkdir(this.root, {
			recursive: true,
			mode: storageRules.directoryMode,
		});
		const root = await lstat(this.root);
		if (!root.isDirectory() || root.isSymbolicLink())
			throw new Error("Invalid prepared media directory.");
		await this.migrate(artifacts, minimumFreeBytes);
		const keep = new Set(artifacts.map((artifact) => `${artifact.id}.media`));
		for (const entry of await readdir(this.root, { withFileTypes: true })) {
			const { name } = entry;
			if (
				!entry.isFile() ||
				keep.has(name) ||
				!/^[a-f0-9]{64}\.media(?:\.migration-pending)?$/.test(name)
			)
				continue;
			try {
				await removeFile(join(this.root, name), {
					force: true,
				});
			} catch (err) {
				if (!isWindowsSharingError(err)) throw err;
				this.logger?.warn(
					{ event: "preparation.orphan_cleanup_deferred", name, err },
					"Prepared-media cache entry is still in use.",
				);
			}
		}
		const valid = new Set<string>();
		for (const artifact of artifacts) {
			try {
				const handle = await this.open(artifact);
				await handle.close();
				valid.add(artifact.id);
			} catch (error) {
				if (
					!(
						error instanceof Error &&
						"code" in error &&
						error.code === "ENOENT"
					) &&
					!(error instanceof InvalidPreparedMediaError)
				)
					throw error;
			}
		}
		return valid;
	}
	private async migrate(
		artifacts: PreparedArtifact[],
		minimumFreeBytes: number,
	): Promise<void> {
		if (!this.legacyRoot || this.legacyRoot === this.root || !artifacts.length)
			return;
		const legacy = this.legacyRoot;
		const parent = await lstat(join(legacy, "..")).catch(missingFile);
		if (!parent) return;
		if (!parent.isDirectory())
			throw new Error("Invalid legacy cache directory.");
		const directory = await lstat(legacy).catch(missingFile);
		if (!directory) return;
		if (!directory.isDirectory())
			throw new Error("Invalid legacy prepared media directory.");
		for (const artifact of artifacts) {
			const destination = this.path(artifact.id);
			const source = join(legacy, `${artifact.id}.media`);
			const pending = `${destination}.migration-pending`;
			let stage = "verify-source";
			try {
				const sourceInfo = await lstat(source).catch(missingFile);
				if (!sourceInfo) continue;
				const handle = await this.openAt(source, artifact.sizeBytes);
				await handle.close();
				stage = "verify-destination";
				const existing = await lstat(destination).catch(missingFile);
				if (existing) {
					if (
						!existing.isFile() ||
						existing.size !== artifact.sizeBytes ||
						(await digest(source)) !== (await digest(destination))
					)
						throw new Error(
							"Existing prepared copy conflicts with the legacy copy.",
						);
				} else {
					stage = "rename";
					try {
						await renameFile(source, destination);
					} catch (error) {
						if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
						stage = "copy-cross-device";
						await this.copyLegacy(
							source,
							pending,
							destination,
							artifact.sizeBytes,
							minimumFreeBytes,
						);
					}
				}
				stage = "sync-destination";
				await syncDirectory(this.root);
				stage = "cleanup-legacy";
				await removeFile(source, { force: true });
				await removeFile(pending, { force: true });
				await syncDirectory(legacy);
				this.logger?.info(
					{
						event: "preparation.artifact_migrated",
						artifactId: artifact.id,
						stage: "complete",
					},
					"Prepared media migrated.",
				);
			} catch (err) {
				this.logger?.warn(
					{
						event: "preparation.artifact_migration_deferred",
						artifactId: artifact.id,
						stage,
						err,
					},
					"Prepared media migration requires a retry.",
				);
				throw err;
			}
		}
	}
	private async copyLegacy(
		source: string,
		pending: string,
		destination: string,
		sizeBytes: number,
		minimumFreeBytes: number,
	) {
		await removeFile(pending, { force: true });
		if ((await this.availableBytes()) - sizeBytes < minimumFreeBytes)
			throw new Error("Insufficient space to migrate the prepared copy.");
		await copyFile(source, pending, constants.COPYFILE_EXCL);
		const target = await open(pending, constants.O_RDWR | constants.O_NOFOLLOW);
		try {
			if (
				(await target.stat()).size !== sizeBytes ||
				(await digest(source)) !== (await digest(pending))
			)
				throw new Error("Copied prepared media failed verification.");
			await target.chmod(storageRules.fileMode);
			await target.sync();
		} finally {
			await target.close();
		}
		await renameFile(pending, destination);
	}
	async availableBytes(): Promise<number> {
		const stats = await statfs(this.root, { bigint: true });
		const bytes = stats.bavail * stats.bsize;
		return Number(
			bytes > BigInt(Number.MAX_SAFE_INTEGER)
				? BigInt(Number.MAX_SAFE_INTEGER)
				: bytes,
		);
	}
	async publish(
		id: string,
		processedPath: string,
		sizeBytes: number,
	): Promise<void> {
		const path = this.path(id);
		// The processor has already synced this private output.
		const handle = await this.openAt(processedPath, sizeBytes);
		await handle.close();
		try {
			await renameFile(processedPath, path);
		} catch (err) {
			this.logger?.warn(
				{ event: "preparation.publish_failed", id, err },
				"Could not move validated media into the prepared cache.",
			);
			throw err;
		}
		await syncDirectory(this.root);
	}
	private async openAt(path: string, sizeBytes: number) {
		const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
		try {
			const stat = await handle.stat();
			if (!stat.isFile() || stat.size !== sizeBytes || stat.size <= 0)
				throw new InvalidPreparedMediaError();
			return handle;
		} catch (error) {
			await handle.close();
			throw error;
		}
	}
	open(artifact: PreparedArtifact) {
		return this.openAt(this.path(artifact.id), artifact.sizeBytes);
	}
	async inspect(
		artifact: PreparedArtifact,
		probe: (path: string) => Promise<MediaInfo>,
	) {
		const handle = await this.open(artifact);
		try {
			return await probe(this.path(artifact.id));
		} finally {
			await handle.close();
		}
	}
	async remove(id: string): Promise<void> {
		await removeFile(this.path(id), { force: true });
	}
}

function missingFile(error: NodeJS.ErrnoException): undefined {
	if (error.code !== "ENOENT") throw error;
}

async function digest(path: string): Promise<string> {
	const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
	const hash = createHash("sha256");
	for await (const chunk of file.createReadStream()) hash.update(chunk);
	return hash.digest("hex");
}

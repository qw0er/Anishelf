import { createHash } from "node:crypto";
import { constants, type Dirent, type Stats } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { access, lstat, open, readdir, realpath, stat } from "node:fs/promises";
import { extname, join, relative } from "node:path";
import { subtitleMimeTypes } from "@anishelf/contracts/subtitles";
import { pathContains, relativePathParts } from "../../../../platform/paths.js";
import { storageRules } from "../../../../platform/storage.js";
import { DomainError } from "../../../../shared/errors.js";
import type { DeepReadonly } from "../../../../shared/policy.js";
import type { PersistentSettings } from "../../../system/public.js";
import { resourceRootId } from "../domain/identity.js";
import { getVideoMimeType } from "../domain/mime.js";
import type { FileSourceIdentity, RootIssue } from "../domain/model.js";
import { assertFileSource } from "../domain/validation.js";
import {
	type ResourceAccessRuntimePolicy,
	resourceAccessRuntimePolicy,
} from "../policy.js";
import type {
	OpenedResourceFile,
	ResourceFileMetadata,
	ResourceSourceMetadata,
} from "../ports.js";

function denied(): never {
	throw new DomainError(
		"RESOURCE_ACCESS_DENIED",
		"Access to this resource is denied.",
	);
}

function accessError(cause: unknown): DomainError {
	if (cause instanceof DomainError) return cause;
	const code =
		typeof cause === "object" && cause !== null && "code" in cause
			? cause.code
			: undefined;
	if (code === "ENOENT" || code === "ENOTDIR")
		return new DomainError(
			"RESOURCE_MISSING",
			"The resource is no longer available.",
			{ cause },
		);
	if (code === "ELOOP")
		return new DomainError(
			"RESOURCE_ACCESS_DENIED",
			"Symbolic links are not allowed.",
			{ cause },
		);
	return new DomainError(
		"RESOURCE_UNREADABLE",
		"The resource could not be read.",
		{ cause },
	);
}

function metadata(info: Stats, mimeType: string): ResourceFileMetadata {
	return {
		sizeBytes: info.size,
		modifiedAt: Math.max(0, Math.floor(info.mtimeMs)),
		mimeType,
	};
}

async function resolveResourceRoot(
	settings: Readonly<PersistentSettings>,
): Promise<string> {
	if (settings.resourceRoots.length === 0)
		throw new DomainError(
			"RESOURCE_ROOT_NOT_CONFIGURED",
			"Set a resource directory before accessing the library.",
		);
	try {
		if (settings.resourceRoots.length !== 1)
			throw new Error("A specific resource directory is required.");
		const root = await realpath(settings.resourceRoots[0] as string);
		if (!(await stat(root)).isDirectory()) throw new Error("Not a directory");
		await access(root, constants.R_OK | constants.X_OK);
		return root;
	} catch (cause) {
		throw new DomainError(
			"RESOURCE_ROOT_UNAVAILABLE",
			"The resource directory is missing or unreadable.",
			{ cause },
		);
	}
}

/** Uses the same root policy as scanning and media access. */
export async function checkResourceRoot(
	settings: Readonly<PersistentSettings>,
): Promise<RootIssue | null> {
	try {
		await resolveResourceRoot(settings);
		return null;
	} catch (error) {
		if (
			!(error instanceof DomainError) ||
			(error.code !== "RESOURCE_ROOT_NOT_CONFIGURED" &&
				error.code !== "RESOURCE_ROOT_UNAVAILABLE")
		)
			throw error;
		return { code: error.code, message: error.message };
	}
}

/** Shared read-only filesystem policy for the scanner and media delivery. */
export class ResourceAccess {
	private constructor(
		private readonly root: string,
		private readonly policy: DeepReadonly<ResourceAccessRuntimePolicy>,
	) {}

	get scopeId(): string {
		return resourceRootId(this.root);
	}

	static async create(
		settings: Readonly<PersistentSettings>,
		policy: DeepReadonly<ResourceAccessRuntimePolicy> = resourceAccessRuntimePolicy,
	): Promise<ResourceAccess> {
		return new ResourceAccess(await resolveResourceRoot(settings), policy);
	}

	/** Transient tool input; directory resolution and confinement stay inside Resources. */
	async filePath(relativePath: string): Promise<string> {
		const file = await this.openFile(relativePath);
		await file.release();
		return join(this.root, relativePath);
	}

	/** An empty relative path denotes the root directory. Symlink entries are not followed. */
	async readDirectory(relativePath = ""): Promise<Dirent[]> {
		try {
			const { path, info } = await this.validatePath(relativePath);
			if (!info.isDirectory()) denied();
			await access(path, constants.R_OK | constants.X_OK);
			return await readdir(path, { withFileTypes: true });
		} catch (cause) {
			throw accessError(cause);
		}
	}

	async inspectVideoFile(relativePath: string): Promise<ResourceFileMetadata> {
		const file = await this.openFile(relativePath);
		try {
			return {
				sizeBytes: file.sizeBytes,
				modifiedAt: file.modifiedAt,
				mimeType: file.mimeType,
			};
		} finally {
			await file.release();
		}
	}

	async inspectVideoFileWithVersion(
		relativePath: string,
	): Promise<ResourceSourceMetadata> {
		return this.inspectOpenedSourceWithVersion(
			await this.openFile(relativePath),
		);
	}

	async inspectVideoFileWithPath(relativePath: string) {
		const { file, canonicalPath } = await this.openTypedFile(
			relativePath,
			"video",
		);
		return {
			relativePath: relative(this.root, canonicalPath),
			metadata: await this.inspectOpenedSourceWithVersion(file),
		};
	}

	async inspectSubtitleSource(
		relativePath: string,
	): Promise<ResourceSourceMetadata> {
		return this.inspectOpenedSourceWithVersion(
			await this.openSubtitleFile(relativePath),
		);
	}

	private async sourceMetadata(
		file: OpenedResourceFile,
	): Promise<ResourceSourceMetadata> {
		const info = await file.handle.stat({ bigint: true });
		const sourceVersion = createHash("sha256")
			.update(
				JSON.stringify([
					storageRules.sourceVersion,
					info.size.toString(),
					info.mtimeNs.toString(),
					info.ctimeNs.toString(),
					info.dev.toString(),
					info.ino.toString(),
				]),
			)
			.digest("base64url");
		return {
			sizeBytes: Number(info.size),
			modifiedAt: Math.max(0, Math.floor(Number(info.mtimeMs))),
			mimeType: file.mimeType,
			sourceVersion,
		};
	}

	private async inspectOpenedSourceWithVersion(
		file: OpenedResourceFile,
	): Promise<ResourceSourceMetadata> {
		try {
			return await this.sourceMetadata(file);
		} finally {
			await file.release();
		}
	}

	/** Validate the version of the actual opened handle before subtitle content is read. */
	async openSubtitleSource(
		expected: FileSourceIdentity,
	): Promise<OpenedResourceFile> {
		if (expected.scopeId !== this.scopeId)
			throw new DomainError("PLAYBACK_CONFLICT", "The resource root changed.");
		const file = await this.openSubtitleFile(expected.relativePath);
		try {
			const current = await this.sourceMetadata(file);
			assertFileSource(expected, {
				scopeId: this.scopeId,
				relativePath: expected.relativePath,
				sourceVersion: current.sourceVersion,
			});
			return { ...file, ...current };
		} catch (error) {
			await file.release();
			throw error;
		}
	}

	async revalidateSubtitleSource(expected: FileSourceIdentity): Promise<void> {
		const file = await this.openSubtitleSource(expected);
		await file.release();
	}

	async openFile(relativePath: string): Promise<OpenedResourceFile> {
		return (await this.openTypedFile(relativePath, "video")).file;
	}

	async openSubtitleFile(relativePath: string): Promise<OpenedResourceFile> {
		return (await this.openTypedFile(relativePath, "subtitle")).file;
	}

	private async openTypedFile(
		relativePath: string,
		kind: "video" | "subtitle",
	): Promise<{ file: OpenedResourceFile; canonicalPath: string }> {
		let handle: FileHandle | undefined;
		try {
			const { path, info } = await this.validatePath(relativePath);
			const format = this.policy.subtitles.formats[extname(path).toLowerCase()];
			let mimeType: string | null = null;
			if (kind === "video") {
				mimeType = getVideoMimeType(
					path,
					this.policy.resourceAccess.videoMimeTypes,
				);
			} else if (kind === "subtitle" && format != null) {
				mimeType = subtitleMimeTypes[format];
			} else {
				mimeType = null;
			}
			if (!info.isFile() || mimeType === null) denied();
			// Nonblocking open prevents a replaced FIFO from hanging the process.
			const fileHandle = await open(
				path,
				constants.O_RDONLY |
					(constants.O_NOFOLLOW ?? 0) |
					(constants.O_NONBLOCK ?? 0),
			);
			handle = fileHandle;
			const opened = await fileHandle.stat();
			const current = await this.validatePath(relativePath);
			if (
				!opened.isFile() ||
				opened.dev !== info.dev ||
				opened.ino !== info.ino ||
				opened.dev !== current.info.dev ||
				opened.ino !== current.info.ino
			)
				denied();
			let released = false;
			return {
				canonicalPath: current.canonicalPath,
				file: {
					handle: fileHandle,
					...metadata(opened, mimeType),
					async release() {
						if (released) return;
						released = true;
						await fileHandle.close();
					},
				},
			};
		} catch (cause) {
			if (handle) await handle.close().catch(() => {});
			throw accessError(cause);
		}
	}

	private async validatePath(
		relativePath: string,
	): Promise<{ path: string; canonicalPath: string; info: Stats }> {
		const components =
			relativePath === "" ? [] : relativePathParts(relativePath);
		if (!components) denied();
		const path = join(this.root, ...components);
		if (!pathContains(this.root, path)) denied();
		let current = this.root;
		let info = await lstat(current);
		if (info.isSymbolicLink() || !info.isDirectory()) denied();
		for (const [index, component] of components.entries()) {
			current = join(current, component);
			info = await lstat(current);
			if (info.isSymbolicLink()) denied();
			if (index < components.length - 1 && !info.isDirectory())
				throw new DomainError(
					"RESOURCE_MISSING",
					"The resource is no longer available.",
				);
		}
		const canonicalPath = await realpath(path);
		if (!pathContains(this.root, canonicalPath)) denied();
		return { path, canonicalPath, info };
	}
}

import { canonicalPath } from "../../../../platform/canonical-path.js";
import { pathContains } from "../../../../platform/paths.js";
import { DomainError } from "../../../../shared/errors.js";
import type { DeepReadonly } from "../../../../shared/policy.js";
import type {
	ResourceAccessApi,
	ResourceRootsApi,
} from "../../resource-access/public.js";
import type {
	DirectoryInfo,
	DirectoryListing,
	FileEntry,
	FileInfo,
	LibraryChange,
	LibraryEntry,
	LibraryStatus,
	ResourceInfo,
} from "../domain/model.js";
import { createResourceId } from "../domain/model.js";
import type { LibraryIndex } from "../infrastructure/index.js";
import type { LibraryRuntimePolicy } from "../policy.js";
import type { LibraryApi } from "../public.js";
import type { LibrarySynchronizer } from "./library-synchronizer.js";
import type { ResourceCommands } from "./mutations.js";
import type { ResourceSettingsApplication } from "./settings.js";

/** Explicit projection prevents new internal fields from leaking into public results. */
function directoryInfo(
	entry: Extract<LibraryEntry, { kind: "directory" }>,
): DirectoryInfo {
	return {
		kind: "directory",
		id: entry.id,
		parentId: entry.parentId,
		name: entry.name,
	};
}
function resourceInfo(entry: LibraryEntry): ResourceInfo {
	if (entry.kind === "directory") return directoryInfo(entry);
	return fileInfo(entry);
}
function fileInfo(entry: FileEntry): FileInfo {
	return {
		kind: "file",
		id: entry.id,
		parentId: entry.parentId,
		name: entry.name,
		sizeBytes: entry.sizeBytes,
		modifiedAt: entry.modifiedAt,
		mimeType: entry.mimeType,
		...(entry.sourceVersion ? { sourceVersion: entry.sourceVersion } : {}),
	};
}

export class LibraryApplication<
	TPolicy extends LibraryRuntimePolicy = LibraryRuntimePolicy,
> implements LibraryApi
{
	readonly policy: DeepReadonly<TPolicy>;
	readonly sources: ResourceAccessApi;
	readonly settings: ResourceSettingsApplication;
	readonly commands: ResourceCommands;
	readonly startScan: LibrarySynchronizer["startScan"];
	readonly waitForCompletion: LibrarySynchronizer["waitForCompletion"];
	readonly cancelScan: LibrarySynchronizer["cancelScan"];
	readonly close: LibrarySynchronizer["close"];
	private readonly synchronizer: LibrarySynchronizer;
	constructor(
		private readonly options: {
			roots: ResourceRootsApi;
			index: LibraryIndex;
			policy: DeepReadonly<TPolicy>;
			sources: ResourceAccessApi;
			synchronizer: LibrarySynchronizer;
			settings: ResourceSettingsApplication;
			commands: ResourceCommands;
		},
	) {
		this.policy = options.policy;
		this.sources = options.sources;
		this.synchronizer = options.synchronizer;
		this.settings = options.settings;
		this.commands = options.commands;
		this.startScan = this.synchronizer.startScan.bind(this.synchronizer);
		this.waitForCompletion = this.synchronizer.waitForCompletion.bind(
			this.synchronizer,
		);
		this.cancelScan = this.synchronizer.cancelScan.bind(this.synchronizer);
		this.close = this.synchronizer.close.bind(this.synchronizer);
	}
	get state() {
		return this.synchronizer.state;
	}
	getSettings() {
		return this.settings.getSettings();
	}
	async downloadRoots() {
		return (await this.options.roots.list(this.getSettings())).map(
			({ scopeId, name, path }) => ({ scopeId, name, path }),
		);
	}
	async validateDownloadRoot(scopeId: string, incompletePath: string) {
		const settings = this.getSettings();
		const root = await this.options.roots.resolve(settings, scopeId);
		await this.options.roots.open(root);
		const incomplete = await canonicalPath(incompletePath);
		for (const watched of await this.options.roots.list(settings)) {
			if (pathContains(await canonicalPath(watched.path), incomplete))
				throw new DomainError(
					"INVALID_REQUEST",
					"Incomplete downloads must be outside watched roots.",
				);
		}
	}
	private async downloadAccess(
		scopeId: string,
		path: string,
		role: "video" | "subtitle" = "video",
	) {
		if (
			!path ||
			path.includes("\0") ||
			path.includes("\\") ||
			path.length > 4096 ||
			path.split("/").some((part) => !part || part === "." || part === "..")
		)
			throw new DomainError("INVALID_REQUEST", "Invalid download file path.");
		const epoch = this.sources.accessRevision;
		const root = await this.options.roots.resolve(this.getSettings(), scopeId);
		const resources = await this.options.roots.open(root);
		if (role === "subtitle") {
			const metadata = await resources.inspectSubtitleSource(path);
			this.sources.assertAccessRevision(epoch);
			return { metadata, epoch, relativePath: path };
		}
		const { relativePath, metadata } =
			await resources.inspectVideoFileWithPath(path);
		this.sources.assertAccessRevision(epoch);
		return { metadata, epoch, relativePath };
	}
	async inspectDownload(scopeId: string, path: string) {
		return (await this.downloadAccess(scopeId, path)).metadata;
	}
	async inspectDownloadSubtitle(scopeId: string, path: string) {
		return (await this.downloadAccess(scopeId, path, "subtitle")).metadata;
	}
	async refreshDownload(scopeId: string, path: string) {
		const before = await this.downloadAccess(scopeId, path);
		await this.synchronizer.refreshPaths(scopeId, [before.relativePath]);
		this.sources.assertAccessRevision(before.epoch);
		const id = createResourceId("file", before.relativePath, scopeId);
		return (await this.sources.resolveSource(id, before.metadata.sourceVersion))
			.identity;
	}
	getFile(id: string) {
		return this.sources.getFile(id);
	}
	openMedia(id: string) {
		return this.sources.openMedia(id);
	}
	async getStatus(): Promise<LibraryStatus> {
		// Capture index and task state together before the asynchronous availability check.
		const settings = this.getSettings();
		const revision = this.options.index.revision;
		const scannedAt = this.options.index.scannedAt;
		const scan = this.state;
		const { roots, issue: rootIssue } =
			await this.options.roots.inspect(settings);
		const error = rootIssue ?? (scan?.status === "failed" ? scan.error : null);
		return {
			monitor: this.synchronizer.monitorState,
			ready: rootIssue === null,
			roots: roots.map((root) => ({
				id: root.scopeId,
				name: root.name,
				available: root.error === null,
				error: root.error,
			})),
			revision,
			scan,
			error,
			stale: scannedAt !== null && error !== null,
		};
	}

	onSnapshotChanged(listener: (change: LibraryChange) => void): () => void {
		return this.synchronizer.onSnapshotChanged(listener);
	}
	onResourcesDeleted(
		listener: (deleted: {
			scopeId: string;
			fileIds: readonly string[];
		}) => void,
	): () => void {
		return this.commands.onDeleted(listener);
	}
	readDirectoryFiles(id: string): FileInfo[] {
		try {
			return this.options.index
				.listChildren(id)
				.filter((entry): entry is FileEntry => entry.kind === "file")
				.map(fileInfo);
		} catch (error) {
			if (error instanceof DomainError && error.code === "RESOURCE_NOT_FOUND")
				return [];
			throw error;
		}
	}
	readFilePage(
		revision: number,
		offset: number,
		limit: number,
	): { files: FileInfo[]; nextOffset: number | null } {
		const page = this.options.index.readFilePage(revision, offset, limit);
		return { files: page.files.map(fileInfo), nextOffset: page.nextOffset };
	}

	getDirectory(id: string): DirectoryListing {
		return {
			directory: directoryInfo(this.options.index.getDirectory(id)),
			breadcrumbs: this.options.index.getAncestors(id).map(directoryInfo),
			children: this.options.index.listChildren(id).map(resourceInfo),
		};
	}
	searchDirectory(id: string, query: string) {
		return this.options.index
			.searchDescendants(id, query)
			.map(({ entry, parentPath }) => ({
				resource: resourceInfo(entry),
				parentPath,
			}));
	}
}

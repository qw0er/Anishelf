import { createHash, randomUUID } from "node:crypto";
import {
	lstat,
	mkdir,
	readdir,
	readFile,
	rename,
	rm,
	writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { fileTypeFromBuffer } from "file-type";
import { LRUCache } from "lru-cache";
import type { Logger } from "pino";
import sharp from "sharp";
import { abortable } from "../../../shared/abortable.js";
import { metadataDefaults as policy } from "../defaults.js";
import { artworkBannerWidth, bannerArtworkVariant } from "../domain/banner.js";
import {
	type ArtworkAsset,
	type ArtworkStatus,
	MetadataError,
	type ReadOptions,
} from "../domain/model.js";
import type { ArtworkRecord, MetadataStore } from "../ports.js";
import { boundedBody } from "./transport.js";

const validId = /^[a-f0-9]{64}$/;
/** Parallel provider downloads; a poster wall must not serialize behind one slow host. */
const maximumConcurrentDownloads = 4;
const hotArtworkMemoryBytes = 24 * 1024 ** 2;
const hotArtworkMaxEntryBytes = 2 * 1024 ** 2;
function artworkCacheKey(key: string, kind: "cover" | "banner"): string {
	return kind === "banner" ? JSON.stringify([key, bannerArtworkVariant]) : key;
}
/** Only provider-owned image hosts; never an arbitrary URL or filesystem proxy. */
export class MetadataArtworkCache {
	private readonly lifetime = new AbortController();
	private readonly pending = new Map<string, Promise<ArtworkStatus>>();
	private activeDownloads = 0;
	private readonly waitingSlots: (() => void)[] = [];
	private readonly directory: string;
	private ready = false;
	private readonly recency = new Map<string, number>();
	private readonly hotAssets = new LRUCache<string, ArtworkAsset>({
		maxSize: hotArtworkMemoryBytes,
		maxEntrySize: hotArtworkMaxEntryBytes,
		sizeCalculation: (asset) => Math.max(1, asset.bytes.length),
	});
	constructor(
		private readonly options: {
			dataDir: string;
			directory?: string;
			disabled?: boolean;
			hosts: readonly string[];
			store: MetadataStore;
			logger?: Logger;
			fetch?: typeof fetch;
			budgetBytes?: number;
			maximumBytes?: number;
		},
	) {
		this.directory =
			options.directory ?? join(options.dataDir, "cache", "metadata-artwork");
	}
	async initialize(): Promise<void> {
		if (this.options.disabled) return;
		await mkdir(this.directory, { recursive: true, mode: 0o700 });
		if (!(await lstat(this.directory)).isDirectory())
			throw new Error("Invalid artwork cache directory.");
		const known = new Set<string>();
		this.recency.clear();
		this.hotAssets.clear();
		for (const asset of this.options.store.artworks()) {
			try {
				if (!validId.test(asset.id))
					throw new Error("Invalid artwork identity.");
				const info = await lstat(join(this.directory, asset.id));
				if (!info.isFile() || info.size !== asset.sizeBytes)
					throw new Error("Missing artwork.");
				known.add(asset.id);
				this.recency.set(asset.id, info.mtimeMs);
			} catch {
				this.options.store.removeArtwork(asset.id);
			}
		}
		for (const name of await readdir(this.directory))
			if (
				!known.has(name) &&
				(validId.test(name) || /^[a-f0-9-]{36}\.pending$/.test(name))
			)
				await rm(join(this.directory, name), { force: true });
		await this.prune();
		this.ready = true;
	}
	private url(value: string): URL {
		const url = new URL(value);
		if (
			url.protocol !== "https:" ||
			!this.options.hosts.includes(url.hostname) ||
			url.port ||
			url.username ||
			url.password
		)
			throw new MetadataError({
				code: "invalid-response",
				message: "Provider artwork URL is not allowed.",
				retryAt: null,
			});
		return url;
	}
	async get(
		baseKey: string,
		url: string | null,
		options: ReadOptions,
		kind: "cover" | "banner" = "cover",
	): Promise<ArtworkStatus> {
		this.lifetime.signal.throwIfAborted();
		options.signal?.throwIfAborted();
		if (!url || !this.ready)
			return { id: null, status: "missing", failure: null };
		const key = artworkCacheKey(baseKey, kind);
		const existing = this.options.store.artworkByKey(key, url);
		const usable = async (
			asset: ArtworkRecord | null,
		): Promise<ArtworkStatus | null> => {
			if (!asset) return null;
			try {
				await this.read(asset.id);
				return { id: asset.id, status: "ready", failure: null };
			} catch {
				return null;
			}
		};
		const cached = await usable(existing);
		if (cached && !options.refresh) return cached;
		const fallback = async () => {
			const current =
				cached ?? (await usable(this.options.store.artworkByKey(key)));
			if (current || kind !== "banner") return current;
			// LEGACY_COMPAT(metadata-artwork-key): Fall back to unscoped baseKey entries for previously cached banners.
			return (
				(await usable(this.options.store.artworkByKey(baseKey, url))) ??
				usable(this.options.store.artworkByKey(baseKey))
			);
		};
		if (options.cachedOnly)
			return (
				cached ??
				(await fallback()) ?? {
					id: null,
					status: "missing",
					failure: null,
				}
			);
		const pendingKey = JSON.stringify([key, url]);
		let pending = this.pending.get(pendingKey);
		if (!pending) {
			if (this.pending.size >= 16) {
				// Cached bytes stay available even when the refresh queue is full.
				if (cached) return cached;
				const retained = await fallback();
				return {
					id: retained?.id ?? null,
					status: retained ? "ready" : "failed",
					failure: {
						code: "busy",
						message: "Artwork queue is full. Retry shortly.",
						retryAt: null,
					},
				};
			}
			pending = (async () => {
				await this.slot();
				try {
					const signal = this.lifetime.signal;
					const started = performance.now();
					const requestId = createHash("sha256")
						.update(pendingKey)
						.digest("hex");
					const temporary = join(this.directory, `${randomUUID()}.pending`);
					try {
						let target = this.url(url),
							response: Response | undefined;
						for (let redirects = 0; redirects <= 3; redirects++) {
							const headers = new AbortController();
							const timer = setTimeout(
								() => headers.abort(),
								policy.requestTimeoutMs,
							);
							const requestSignal = AbortSignal.any([signal, headers.signal]);
							response = await abortable(
								(this.options.fetch ?? fetch)(target, {
									redirect: "manual",
									signal: requestSignal,
								}),
								requestSignal,
							).finally(() => clearTimeout(timer));
							if (![301, 302, 303, 307, 308].includes(response.status)) break;
							await response.body?.cancel();
							const location = response.headers.get("location");
							if (!location || redirects === 3)
								throw new Error("Invalid artwork redirect.");
							target = this.url(new URL(location, target).href);
						}
						if (!response?.ok) throw new Error("Artwork request failed.");
						const input = await boundedBody(
							response,
							this.options.maximumBytes ?? policy.artworkMaximumBytes,
							signal,
						);
						const type = await fileTypeFromBuffer(input);
						if (
							!type ||
							![
								"image/jpeg",
								"image/png",
								"image/webp",
								"image/avif",
								"image/gif",
							].includes(type.mime)
						)
							throw new MetadataError({
								code: "invalid-response",
								message: "Provider artwork is not a supported image.",
								retryAt: null,
							});
						const bytes = await sharp(input, {
							limitInputPixels: 16 * 1024 ** 2,
						})
							.autoOrient()
							.resize({
								width: kind === "banner" ? artworkBannerWidth : 600,
								withoutEnlargement: true,
							})
							.webp()
							.toBuffer();
						signal.throwIfAborted();
						if (
							bytes.byteLength >
							(this.options.budgetBytes ?? policy.artworkBudgetBytes)
						)
							throw new Error("Artwork cache budget exceeded.");
						const id = createHash("sha256")
							.update(JSON.stringify([key, url]))
							.update(bytes)
							.digest("hex");
						await writeFile(temporary, bytes, { flag: "wx", mode: 0o600 });
						await rename(temporary, join(this.directory, id));
						this.options.store.saveArtwork({
							id,
							key,
							url,
							mimeType: "image/webp",
							sizeBytes: bytes.byteLength,
							accessedAt: Date.now(),
						});
						this.recency.set(id, Date.now());
						await this.prune(id);
						this.options.logger?.debug(
							{
								event: "metadata.artwork_cached",
								requestId,
								artworkId: id,
								kind,
								...(kind === "banner" ? { variant: bannerArtworkVariant } : {}),
								sizeBytes: bytes.byteLength,
								elapsedMs: Math.round(performance.now() - started),
							},
							"Provider artwork cached.",
						);
						return { id, status: "ready" as const, failure: null };
					} catch (cause) {
						this.lifetime.signal.throwIfAborted();
						const failure =
							cause instanceof MetadataError
								? cause.failure
								: {
										code: "unavailable" as const,
										message: "Artwork could not be cached. Retry shortly.",
										retryAt: null,
									};
						const retained = await fallback();
						this.options.logger?.warn(
							{
								event: "metadata.artwork_failed",
								requestId,
								code: failure.code,
								retained: Boolean(retained),
								elapsedMs: Math.round(performance.now() - started),
							},
							"Artwork caching failed; usable cached artwork is retained.",
						);
						return retained
							? { ...retained, failure }
							: { id: null, status: "failed" as const, failure };
					} finally {
						await rm(temporary, { force: true });
					}
				} finally {
					this.release();
				}
			})();
			this.pending.set(pendingKey, pending);
			void pending
				.finally(() => this.pending.delete(pendingKey))
				.catch(() => {});
		}
		if (cached) {
			// A refresh never keeps the browser waiting for the provider.
			this.options.logger?.debug(
				{
					event: "metadata.artwork_refresh_started",
					artworkId: cached.id,
				},
				"Refreshing cached artwork in the background.",
			);
			void pending.catch(() => {});
			return cached;
		}
		return abortable(pending, options.signal ?? this.lifetime.signal);
	}
	private async slot(): Promise<void> {
		if (this.activeDownloads < maximumConcurrentDownloads) {
			this.activeDownloads++;
			return;
		}
		await new Promise<void>((resolve) => this.waitingSlots.push(resolve));
	}
	private release(): void {
		const waiting = this.waitingSlots.shift();
		if (waiting) waiting();
		else this.activeDownloads--;
	}
	/** Newest record for a key without reading bytes or contacting the provider. */
	async cached(
		key: string,
		kind: "cover" | "banner" = "cover",
	): Promise<string | null> {
		this.lifetime.signal.throwIfAborted();
		// Records are reconciled with the disk at startup and on read/evict failures.
		return this.ready
			? (this.options.store.artworkByKey(artworkCacheKey(key, kind))?.id ??
					null)
			: null;
	}
	async read(id: string): Promise<ArtworkAsset> {
		this.lifetime.signal.throwIfAborted();
		if (!this.ready || !validId.test(id))
			throw new MetadataError({
				code: "not-found",
				message: "Artwork was not found.",
				retryAt: null,
			});
		const hot = this.hotAssets.get(id);
		if (hot) {
			this.recency.set(id, Date.now());
			return hot;
		}
		const asset = this.options.store.artwork(id);
		if (!asset)
			throw new MetadataError({
				code: "not-found",
				message: "Artwork was not found.",
				retryAt: null,
			});
		try {
			const pathname = join(this.directory, id);
			if (!(await lstat(pathname)).isFile())
				throw new Error("Invalid artwork cache file.");
			const bytes = await readFile(pathname);
			if (bytes.length !== asset.sizeBytes)
				throw new Error("Artwork size changed.");
			this.recency.set(asset.id, Date.now());
			const result: ArtworkAsset = { id, bytes, mimeType: asset.mimeType };
			if (bytes.length <= hotArtworkMaxEntryBytes)
				this.hotAssets.set(id, result);
			return result;
		} catch (cause) {
			this.options.store.removeArtwork(id);
			this.recency.delete(id);
			this.hotAssets.delete(id);
			throw new MetadataError(
				{
					code: "not-found",
					message:
						"Artwork is no longer cached. Reload the work detail to retry.",
					retryAt: null,
				},
				{ cause },
			);
		}
	}
	private async prune(protect?: string): Promise<void> {
		const assets = this.options.store
			.artworks()
			.sort(
				(a, b) =>
					(this.recency.get(a.id) ?? a.accessedAt) -
					(this.recency.get(b.id) ?? b.accessedAt),
			);
		let size = assets.reduce((sum, asset) => sum + asset.sizeBytes, 0);
		for (const asset of assets) {
			if (size <= (this.options.budgetBytes ?? policy.artworkBudgetBytes))
				break;
			if (asset.id === protect) continue;
			await rm(join(this.directory, asset.id), { force: true });
			this.options.store.removeArtwork(asset.id);
			this.recency.delete(asset.id);
			this.hotAssets.delete(asset.id);
			this.options.logger?.debug(
				{
					event: "metadata.artwork_evicted",
					artworkId: asset.id,
					sizeBytes: asset.sizeBytes,
				},
				"Artwork evicted to enforce the cache budget.",
			);
			size -= asset.sizeBytes;
		}
	}
	async close(): Promise<void> {
		this.lifetime.abort();
		this.hotAssets.clear();
		await Promise.allSettled([...this.pending.values()]);
	}
}

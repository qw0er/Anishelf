import type { Logger } from "pino";
import { Agent, type Dispatcher, request } from "undici";
import type { ReleaseDownload } from "../../modules/acquisition/sources/domain/download.js";
import { SourceError } from "../../modules/acquisition/sources/domain/model.js";
import {
	PublicSourceTransport,
	publicSourceUrl,
} from "../../modules/acquisition/sources/infrastructure/public-transport.js";
import type { SourceRequestGate } from "../../modules/acquisition/sources/infrastructure/request-gate.js";
import { sourceOriginKey } from "../../modules/acquisition/sources/infrastructure/request-keys.js";
import { sourceRequestObservation } from "../../modules/acquisition/sources/infrastructure/request-observation.js";
import { discardBody } from "../../modules/acquisition/sources/infrastructure/response-body.js";
import { sourceRetryAt } from "../../modules/acquisition/sources/infrastructure/retry-after.js";
import { JackettIndexerHealth } from "./indexer-health.js";
import type { TorrentRead } from "./model.js";
import { jackettPolicy } from "./policy.js";
import { jackettConnectionKey, jackettIndexerKey } from "./request-keys.js";
import { indexerId, jackettUrl } from "./validation.js";
import { document } from "./xml.js";

/** Transport failures carry platform codes such as `ECONNREFUSED` or `UND_ERR_SOCKET`. */
function causeCode(error: unknown): string {
	const code = (error as { code?: unknown } | null)?.code;
	return typeof code === "string" ? code : "unknown";
}

export class JackettTransport {
	readonly base: string;
	private readonly agent: Dispatcher;
	private readonly indexerHealth: JackettIndexerHealth;
	private readonly publicTransport: PublicSourceTransport;
	private readonly shutdown = new AbortController();
	constructor(
		url: string,
		private readonly apiKey: string,
		readonly generation: string,
		private readonly logger: Logger,
		private readonly requestGate: SourceRequestGate,
		dispatcher?: Dispatcher,
		publicTransport?: PublicSourceTransport,
	) {
		this.base = jackettUrl(url);
		this.indexerHealth = new JackettIndexerHealth(logger);
		this.agent =
			dispatcher ??
			new Agent({ connections: 2, maxResponseSize: 10 * 1024 * 1024 });
		this.publicTransport =
			publicTransport ?? new PublicSourceTransport(undefined, requestGate);
	}
	private requestKeys(indexer: string | null): string[] {
		return [
			sourceOriginKey(this.base),
			jackettConnectionKey(this.base),
			...(indexer === null
				? []
				: [jackettIndexerKey(this.base, indexerId(indexer))]),
		];
	}
	redact(value: string): string {
		return value
			.split(this.apiKey)
			.join("[redacted]")
			.split(encodeURIComponent(this.apiKey))
			.join("[redacted]");
	}
	async api(
		indexer: string | null,
		parameters: Record<string, string>,
		signal: AbortSignal,
	): Promise<{ xml: string; durationMs: number }> {
		const id = indexer === null ? "all" : indexerId(indexer);
		if (
			indexer === null &&
			(parameters.t !== "indexers" || parameters.configured !== "true")
		)
			throw new SourceError("invalid_indexer");
		const url = new URL(
			`api/v2.0/indexers/${id}/results/torznab/api`,
			this.base,
		);
		for (const [key, value] of Object.entries(parameters)) {
			const freshSearch =
				key === "cache" && value === "false" && parameters.t === "search";
			if (
				!freshSearch &&
				!["t", "q", "limit", "offset", "configured"].includes(key)
			)
				throw new SourceError("invalid_query");
			url.searchParams.set(key, value);
		}
		url.searchParams.set("apikey", this.apiKey);
		const response = await this.body(
			url,
			5 * 1024 * 1024,
			signal,
			this.requestKeys(indexer),
			{
				validateXml: true,
				searchIndexer: parameters.t === "search" ? id : null,
				timeoutMs:
					parameters.t === "search"
						? jackettPolicy.searchTimeoutMs
						: jackettPolicy.requestTimeoutMs,
			},
		);
		if (response.redirect) throw new SourceError("redirect_rejected");
		return {
			xml: Buffer.from(response.bytes).toString("utf8"),
			durationMs: response.durationMs,
		};
	}
	download(input: string, indexer: string): ReleaseDownload {
		try {
			if (!input || input.length > 16384 || /[\r\n\0\\]/.test(input))
				throw new Error();
			const url = new URL(input, this.base);
			if (url.username || url.password || url.hash) throw new Error();
			if (url.protocol === "magnet:") {
				if (
					this.hasSecret(input) ||
					!url.searchParams
						.getAll("xt")
						.some((xt) => /^urn:btih:([a-f0-9]{40}|[a-z2-7]{32})$/i.test(xt))
				)
					throw new Error();
				return { kind: "magnet", uri: url.href };
			}
			if (url.origin !== new URL(this.base).origin) {
				if (
					this.hasSecret(input) ||
					[...url.searchParams.keys()].some((key) =>
						/api.?key|passkey/i.test(key),
					)
				)
					throw new Error();
				return { kind: "public-torrent", url: publicSourceUrl(url.href) };
			}
			const prefix = new URL(this.base).pathname;
			if (!url.pathname.startsWith(prefix)) throw new Error();
			const parts = url.pathname
				.slice(prefix.length)
				.replace(/\/$/, "")
				.split("/")
				.map(decodeURIComponent);
			if (parts[0] !== "dl" || parts[1] !== indexerId(indexer))
				throw new Error();
			let path: string, file: string;
			if (parts.length === 2) {
				if (
					[...url.searchParams.keys()].some(
						(key) =>
							!["jackett_apikey", "apikey", "path", "file"].includes(key),
					)
				)
					throw new Error();
				for (const key of url.searchParams.keys()) {
					if (url.searchParams.getAll(key).length !== 1) throw new Error();
					if (
						["apikey", "jackett_apikey"].includes(key) &&
						url.searchParams.get(key) !== this.apiKey
					)
						throw new Error();
				}
				path = url.searchParams.get("path") ?? "";
				file = url.searchParams.get("file") ?? "download";
			} else if (
				parts.length === 5 &&
				parts[2] === this.apiKey &&
				!url.search
			) {
				path = parts[3] ?? "";
				file = parts[4] ?? "download";
			} else throw new Error();
			if (
				!/^[A-Za-z0-9_-]{1,8192}$/.test(path) ||
				file.length > 4096 ||
				this.hasSecret(path) ||
				this.hasSecret(file)
			)
				throw new Error();
			return {
				kind: "jackett-torrent",
				generation: this.generation,
				indexerId: indexer,
				path,
				file,
			};
		} catch {
			throw new SourceError("invalid_download_locator");
		}
	}
	private hasSecret(value: string) {
		for (let depth = 0; depth < 3; depth++) {
			if (
				value.includes(this.apiKey) ||
				value.includes(encodeURIComponent(this.apiKey))
			)
				return true;
			try {
				const decoded = decodeURIComponent(value);
				if (decoded === value) break;
				value = decoded;
			} catch {
				break;
			}
		}
		return false;
	}
	async readTorrent(
		descriptor: ReleaseDownload,
		signal: AbortSignal,
	): Promise<TorrentRead> {
		const combined = AbortSignal.any([signal, this.shutdown.signal]);
		const keys = this.requestKeys(
			descriptor.kind === "jackett-torrent" ? descriptor.indexerId : null,
		);
		let current = descriptor;
		for (let hop = 0; hop < 4; hop++) {
			if (current.kind === "magnet") {
				this.download(current.uri, "validation");
				return { kind: "magnet", uri: current.uri };
			}
			if (current.kind === "public-torrent") {
				if (this.hasSecret(current.url))
					throw new SourceError("invalid_download_locator");
				return {
					kind: "bytes",
					bytes: await this.readPublicTorrent(current.url, combined, keys),
				};
			}
			if (current.generation !== this.generation)
				throw new SourceError("source_conflict");
			const url = new URL(`dl/${indexerId(current.indexerId)}/`, this.base);
			url.search = new URLSearchParams({
				path: current.path,
				file: current.file,
				jackett_apikey: this.apiKey,
			}).toString();
			// Validate even descriptors supplied by an internal caller before reconstructing credentials.
			this.download(url.href, current.indexerId);
			const response = await this.body(
				url,
				10 * 1024 * 1024,
				combined,
				this.requestKeys(current.indexerId),
			);
			if (!response.redirect) return { kind: "bytes", bytes: response.bytes };
			if (this.hasSecret(response.redirect))
				throw new SourceError("invalid_download_locator");
			const next = this.download(
				new URL(response.redirect, url).href,
				current.indexerId,
			);
			if (!next) throw new SourceError("invalid_download_locator");
			current = next;
		}
		throw new SourceError("redirect_rejected");
	}
	private readPublicTorrent(url: string, signal: AbortSignal, keys: string[]) {
		return this.publicTransport.read(url, signal, keys, this.requestGate);
	}
	private body(
		url: URL,
		maximumBytes: number,
		signal: AbortSignal,
		keys: string[],
		options: {
			validateXml?: boolean;
			timeoutMs?: number;
			searchIndexer?: string | null;
		} = {},
	) {
		const combined = AbortSignal.any([signal, this.shutdown.signal]);
		const queuedAt = performance.now();
		const observation = sourceRequestObservation.getStore();
		const searchIndexer = options.searchIndexer;
		if (searchIndexer) this.indexerHealth.check(searchIndexer);
		const exchange = async () => {
			if (searchIndexer) this.indexerHealth.check(searchIndexer);
			const started = performance.now();
			if (observation) {
				observation.httpRequests++;
				if (searchIndexer) observation.pageRequests++;
				observation.queueWaitMs += Math.round(started - queuedAt);
			}
			try {
				const response = await this.exchange(
					url,
					maximumBytes,
					combined,
					options.timeoutMs ?? jackettPolicy.requestTimeoutMs,
				).finally(() => {
					if (observation)
						observation.httpDurationMs += Math.round(
							performance.now() - started,
						);
				});
				// Publish XML throttling before releasing the request budget.
				if (options.validateXml && !response.redirect)
					document(Buffer.from(response.bytes).toString("utf8"));
				if (searchIndexer && !response.redirect)
					this.indexerHealth.succeeded(searchIndexer);
				return response;
			} catch (error) {
				if (searchIndexer)
					throw (
						this.indexerHealth.failed(
							searchIndexer,
							observation?.sourceId,
							error,
						) ?? error
					);
				throw error;
			}
		};
		return this.requestGate.runMany(keys, combined, exchange);
	}
	private async exchange(
		url: URL,
		maximumBytes: number,
		signal: AbortSignal,
		timeoutMs: number,
	) {
		const started = performance.now();
		const content = url.pathname.includes("/dl/");
		const headers = new AbortController();
		const timer = content
			? setTimeout(() => headers.abort(), timeoutMs)
			: undefined;
		const timeout = content ? headers.signal : AbortSignal.timeout(timeoutMs);
		const combined = AbortSignal.any([signal, timeout]);
		try {
			const response = await request(url, {
				dispatcher: this.agent,
				signal: combined,
				...(content ? { bodyTimeout: timeoutMs } : {}),
				headers: {
					"accept-encoding": "identity",
					accept: "application/xml, application/x-bittorrent",
				},
			});
			if (content) clearTimeout(timer);
			const status = response.statusCode;
			if ([301, 302, 303, 307, 308].includes(status)) {
				await discardBody(response);
				if (typeof response.headers.location !== "string")
					throw new SourceError("redirect_rejected");
				return {
					bytes: new Uint8Array(),
					redirect: response.headers.location,
					durationMs: Math.round(performance.now() - started),
				};
			}
			if (status === 401 || status === 403) {
				this.reportStatus(url, response, "authentication_failed");
				await discardBody(response);
				throw new SourceError("authentication_failed");
			}
			if (status === 429 || status === 503) {
				this.reportStatus(url, response, "rate_limited");
				await discardBody(response);
				throw new SourceError(
					"rate_limited",
					sourceRetryAt(response.headers["retry-after"]),
				);
			}
			if (
				status !== 200 ||
				(response.headers["content-encoding"] &&
					response.headers["content-encoding"] !== "identity")
			) {
				this.reportStatus(url, response, "upstream_failure");
				await discardBody(response);
				throw new SourceError("upstream_failure");
			}
			const chunks: Buffer[] = [];
			let size = 0;
			for await (const chunk of response.body) {
				size += chunk.length;
				if (size > maximumBytes) {
					// The async iterator owns the stream here, so it reports this abort itself.
					response.body.destroy();
					throw new SourceError("response_too_large");
				}
				chunks.push(Buffer.from(chunk));
			}
			return {
				bytes: new Uint8Array(Buffer.concat(chunks)),
				redirect: null,
				durationMs: Math.round(performance.now() - started),
			};
		} catch (error) {
			if (error instanceof SourceError) throw error;
			let reason: "request_cancelled" | "request_timeout" | "upstream_failure" =
				"upstream_failure";
			if (signal.aborted) reason = "request_cancelled";
			else if (timeout.aborted || causeCode(error) === "UND_ERR_BODY_TIMEOUT")
				reason = "request_timeout";
			const fields = {
				event: "acquisition.transport_failed",
				host: url.host,
				endpoint: url.pathname,
				reason,
				cause: causeCode(error),
				durationMs: Math.round(performance.now() - started),
				timeoutMs,
			};
			if (reason === "request_cancelled")
				this.logger.debug(fields, "Source request cancelled.");
			else
				this.logger.debug(
					fields,
					"Source request failed before a response arrived.",
				);
			throw new SourceError(reason);
		} finally {
			clearTimeout(timer);
		}
	}
	private reportStatus(
		url: URL,
		response: Dispatcher.ResponseData,
		code: string,
	) {
		this.logger.warn(
			{
				event: "acquisition.upstream_status",
				host: url.host,
				endpoint: url.pathname,
				statusCode: response.statusCode,
				contentType: response.headers["content-type"] ?? null,
				contentLength: response.headers["content-length"] ?? null,
				code,
			},
			"Source endpoint returned an unexpected status.",
		);
	}
	async close() {
		this.shutdown.abort();
		await Promise.allSettled([
			this.agent.close(),
			this.publicTransport.close(),
		]);
	}
}

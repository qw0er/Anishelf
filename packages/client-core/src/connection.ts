import {
	type ApiRequestPolicy,
	createApiClient,
	throwIfCancelled,
} from "./api-client.ts";

function httpUrl(value: string, base?: string): URL | null {
	try {
		const url = new URL(value, base);
		return (url.protocol === "http:" || url.protocol === "https:") &&
			!url.username &&
			!url.password
			? url
			: null;
	} catch {
		return null;
	}
}

/** A server origin, its session state, and the lifetime of work started against it. */
export function createServerConnection({
	origin,
	fetch: transport,
	policy,
	sameOrigin = false,
}: {
	origin: string;
	fetch: (url: string, init: RequestInit) => Promise<Response>;
	policy?: ApiRequestPolicy;
	sameOrigin?: boolean;
}) {
	const server = httpUrl(origin);
	if (server?.pathname !== "/" || server.search || server.hash)
		throw new TypeError("Expected an HTTP(S) server origin.");
	const base = server.origin;
	const lifetime = new AbortController();
	const { signal } = lifetime;

	function resolveResourceUrl(value: string, absolute = !sameOrigin) {
		const url = httpUrl(value, base);
		if (
			(!value.startsWith("/") && !/^https?:\/\//i.test(value)) ||
			value.startsWith("//") ||
			value.includes("\\") ||
			!url ||
			url.origin !== base ||
			url.pathname.startsWith("//")
		)
			return null;
		return absolute ? url.href : `${url.pathname}${url.search}${url.hash}`;
	}

	async function send(path: string, init: RequestInit) {
		const url = resolveResourceUrl(path);
		if (!url)
			throw new TypeError("Expected a resource on the configured server.");
		return transport(url, init);
	}

	const api = createApiClient({
		fetch: send,
		signal,
		...(policy ? { policy } : {}),
	});

	async function fetchResource(path: string, init: RequestInit = {}) {
		const requestSignal = init.signal
			? AbortSignal.any([signal, init.signal])
			: signal;
		throwIfCancelled(requestSignal);
		const response = await send(path, {
			credentials: policy?.credentials ?? "omit",
			...init,
			signal: requestSignal,
		});
		throwIfCancelled(requestSignal);
		return response;
	}

	return {
		origin: base,
		signal,
		api,
		resolveResourceUrl,
		fetchResource,
		dispose() {
			lifetime.abort();
		},
	};
}

/** Bound the wait for headers and each chunk of a size-limited resource. */
export async function readNetworkBlob(
	getResponse: (signal: AbortSignal) => Promise<Response>,
	{ lifetime, maximumBytes }: { lifetime: AbortSignal; maximumBytes: number },
) {
	const stallTimeoutMs = 30_000;
	const request = new AbortController();
	const signal = AbortSignal.any([lifetime, request.signal]);
	const abortStalled = () =>
		request.abort(
			new DOMException("The resource stopped responding.", "TimeoutError"),
		);
	let timer = setTimeout(abortStalled, stallTimeoutMs);
	try {
		const response = await getResponse(signal);
		clearTimeout(timer);
		timer = setTimeout(abortStalled, stallTimeoutMs);
		if (!response.ok || !response.body) {
			await response.body?.cancel();
			throw new Error("Resource unavailable.");
		}
		const reader = response.body.getReader();
		const chunks: Uint8Array<ArrayBuffer>[] = [];
		let bytes = 0;
		try {
			while (true) {
				const { done, value } = await reader.read();
				signal.throwIfAborted();
				if (done)
					return new Blob(chunks, {
						type: response.headers.get("content-type") ?? "",
					});
				clearTimeout(timer);
				timer = setTimeout(abortStalled, stallTimeoutMs);
				bytes += value.byteLength;
				if (bytes > maximumBytes)
					throw new Error("Resource exceeds the size limit.");
				chunks.push(new Uint8Array(value));
			}
		} finally {
			void reader.cancel().catch(() => {});
			reader.releaseLock();
		}
	} finally {
		clearTimeout(timer);
	}
}

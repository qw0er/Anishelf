import { ApiClientError, isRequestCancelled } from "@anishelf/client-core";
import { createCookieConnection } from "@anishelf/client-core/cookie-authentication";
import { expect, test, vi } from "vitest";

interface CapturedRequest {
	path: string;
	headers: Record<string, string>;
}

test("API clients keep session bootstrap, CSRF tokens and expiry notifications separate", async () => {
	function client(token: string) {
		const requests: CapturedRequest[] = [];
		const authEvents: string[] = [];
		const {
			connection: { api },
		} = createCookieConnection({
			origin: "https://example.test",
			async fetch(path, init) {
				requests.push({
					path,
					headers: init.headers as Record<string, string>,
				});
				switch (path) {
					case "/api/auth/session":
						return Response.json({ authenticated: true, csrfToken: token });
					case "/api/private":
						return Response.json(
							{
								error: {
									code: "AUTH_REQUIRED",
									message: "Sign in.",
									requestId: "id",
								},
							},
							{ status: 401 },
						);
					default:
						return new Response(null, { status: 204 });
				}
			},
			onAuthRequired: () => authEvents.push("expired"),
		});
		return { api, requests, authEvents };
	}

	const first = client("first");
	const second = client("second");
	await Promise.all([
		first.api.request("/api/one", "POST"),
		first.api.request("/api/two", "POST"),
		second.api.request("/api/one", "POST"),
	]);
	for (const [instance, token] of [
		[first, "first"],
		[second, "second"],
	] as const) {
		const [session, ...mutations] = instance.requests;
		expect(session?.path).toBe("/api/auth/session");
		expect(mutations.length).toBe(instance === first ? 2 : 1);
		for (const request of mutations)
			expect(request.headers["x-csrf-token"]).toBe(token);
	}

	const error = await first.api
		.request("/api/private", "GET")
		.catch((cause: unknown) => cause);
	expect(error).toBeInstanceOf(ApiClientError);
	expect((error as ApiClientError).status).toBe(401);

	await first.api.request("/api/three", "POST");
	await second.api.request("/api/two", "POST");
	expect(first.authEvents).toEqual(["expired"]);
	expect(second.authEvents).toEqual([]);
	expect(first.requests.at(-2)?.path).toBe("/api/auth/session");
	expect(second.requests.at(-2)?.path).toBe("/api/one");
	expect(second.requests.at(-1)?.headers["x-csrf-token"]).toBe("second");
});

function coreClient(
	fetchImpl: (
		input: RequestInfo | URL,
		init?: RequestInit,
	) => Promise<Response>,
) {
	return createCookieConnection({
		origin: "https://example.test",
		fetch: (path, init) => fetchImpl(path, init),
		onAuthRequired: () => {},
	}).connection.api;
}

test.each([400, 403, 404, 503])(
	"HTTP %s errors preserve the public code, message, status and request ID",
	async (status) => {
		const api = coreClient(async () =>
			Response.json(
				{
					error: {
						code: "RESOURCE_ROOT_UNAVAILABLE",
						message: "The resource directory is unavailable.",
						requestId: "body-id",
					},
				},
				{ status },
			),
		);
		await expect(api.request("/api/library", "GET")).rejects.toMatchObject({
			name: "ApiClientError",
			kind: "http",
			status,
			code: "RESOURCE_ROOT_UNAVAILABLE",
			message: "The resource directory is unavailable.",
			requestId: "body-id",
		});
	},
);

test.each([
	"<html>secret /private/config</html>",
	JSON.stringify({ error: { code: 123, message: "secret /private/config" } }),
	JSON.stringify({ message: "secret /private/config" }),
])("malformed HTTP errors use a safe fallback: %s", async (body) => {
	const api = coreClient(
		async () =>
			new Response(body, {
				status: 500,
				headers: { "x-request-id": "header-id" },
			}),
	);
	const error = await api
		.request("/api/library", "GET")
		.catch((cause: unknown) => cause);
	expect(error).toBeInstanceOf(ApiClientError);
	expect(error).toMatchObject({
		kind: "http",
		status: 500,
		code: null,
		requestId: "header-id",
	});
	expect((error as ApiClientError).message).not.toContain("secret");
	expect((error as ApiClientError).message).not.toContain("/private");
});

test("invalid success JSON is distinguished from HTTP and network failures", async () => {
	const api = coreClient(
		async () =>
			new Response("<html>wrong server</html>", {
				headers: { "x-request-id": "id" },
			}),
	);
	await expect(api.request("/api/library", "GET")).rejects.toMatchObject({
		kind: "invalid_response",
		status: 200,
		code: null,
		requestId: "id",
	});
});

test("network failures get a displayable message without the raw exception", async () => {
	const api = coreClient(async () => {
		throw new TypeError("secret URL");
	});
	const error = await api
		.request("/api/library", "GET")
		.catch((cause: unknown) => cause);
	expect(error).toBeInstanceOf(ApiClientError);
	expect(error).toMatchObject({
		kind: "network",
		status: null,
		code: null,
		requestId: null,
	});
	expect((error as ApiClientError).message).not.toContain("secret URL");
});

test("already aborted requests never call fetch", async () => {
	const fetcher = vi.fn<typeof fetch>();
	const api = coreClient(fetcher);
	const controller = new AbortController();
	controller.abort();
	const error = await api
		.request("/api/library", "GET", { signal: controller.signal })
		.catch((cause: unknown) => cause);
	expect(isRequestCancelled(error)).toBe(true);
	expect(error).not.toBeInstanceOf(ApiClientError);
	expect(fetcher).not.toHaveBeenCalled();
});

test("aborting one request leaves a newer independent request usable", async () => {
	const fetcher = vi
		.fn<typeof fetch>()
		.mockImplementationOnce(
			(_input, init) =>
				new Promise<Response>((_resolve, reject) => {
					init?.signal?.addEventListener(
						"abort",
						() => reject(init.signal?.reason),
						{ once: true },
					);
				}),
		)
		.mockResolvedValueOnce(Response.json({ id: "root" }));
	const api = coreClient(fetcher);
	const oldController = new AbortController();
	const old = api
		.request("/api/directories/old", "GET", { signal: oldController.signal })
		.catch((cause: unknown) => cause);
	const current = api.request("/api/directories/root", "GET");
	oldController.abort();
	expect(isRequestCancelled(await old)).toBe(true);
	expect(await current).toEqual({ id: "root" });
	expect(fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
});

test("cancellation while consuming JSON remains cancellation", async () => {
	const controller = new AbortController();
	const response = Response.json({ ready: true });
	vi.spyOn(response, "json").mockImplementation(async () => {
		controller.abort();
		throw controller.signal.reason;
	});
	const api = coreClient(async () => response);
	const error = await api
		.request("/api/library", "GET", { signal: controller.signal })
		.catch((cause: unknown) => cause);
	expect(isRequestCancelled(error)).toBe(true);
	expect(error).not.toBeInstanceOf(ApiClientError);
});

test("a cancelled response is discarded even if fetch ignores the signal", async () => {
	const controller = new AbortController();
	const api = coreClient(async () => {
		controller.abort();
		return Response.json({ ready: true });
	});
	const error = await api
		.request("/api/library", "GET", { signal: controller.signal })
		.catch((cause: unknown) => cause);
	expect(isRequestCancelled(error)).toBe(true);
});

test("custom abort reasons are still recognized as cancellation", async () => {
	const fetcher = vi.fn<typeof fetch>();
	const api = coreClient(fetcher);
	const controller = new AbortController();
	controller.abort("navigation changed");
	const error = await api
		.request("/api/library", "GET", { signal: controller.signal })
		.catch((cause: unknown) => cause);
	expect(isRequestCancelled(error)).toBe(true);
	expect(fetcher).not.toHaveBeenCalled();
});

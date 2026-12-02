import { ApiClientError, createApiClient } from "@anishelf/client-core";
import { expect, test, vi } from "vitest";
import type { ServerSignInResult } from "../src/ipc/desktop.js";
import { DesktopAuthentication } from "../src/renderer/server/authentication.js";

test("a stale session check clears its credential before a queued sign-in", async () => {
	const response = Promise.withResolvers<never>();
	const signIn = vi.fn(
		async (): Promise<ServerSignInResult> => ({
			status: "ok",
			origin: "https://anishelf.example.com",
		}),
	);
	const clearDeviceToken = vi.fn(async () => {});
	const authentication = new DesktopAuthentication(
		{ request: () => response.promise },
		{ signIn, clearDeviceToken },
		"https://anishelf.example.com",
	);
	const session = authentication.getSession({ retry: true });
	const login = authentication.signIn("password");
	await Promise.resolve();
	expect(signIn).not.toHaveBeenCalled();

	response.reject(
		new ApiClientError({ kind: "http", status: 401, message: "Unauthorized" }),
	);
	await expect(session).resolves.toEqual({ authenticated: false });
	await login;
	expect(clearDeviceToken).toHaveBeenCalledBefore(signIn);
});

test("a rejected sign-in does not block a retry", async () => {
	const signIn = vi
		.fn(
			async (): Promise<ServerSignInResult> => ({
				status: "ok",
				origin: "https://anishelf.example.com",
			}),
		)
		.mockResolvedValueOnce({ status: "rejected", httpStatus: 429 });
	const authentication = new DesktopAuthentication(
		{ request: vi.fn() },
		{ signIn, clearDeviceToken: vi.fn() },
		"https://anishelf.example.com",
	);
	const rejected = authentication.signIn("password");
	const retry = authentication.signIn("password");
	await expect(rejected).rejects.toMatchObject({ status: 429 });
	await expect(retry).resolves.toBeUndefined();
});

test("the startup session check retries a timeout and a transient HTTP failure", async () => {
	vi.useFakeTimers();
	const firstTimeout = new AbortController();
	const timeout = vi
		.spyOn(AbortSignal, "timeout")
		.mockReturnValueOnce(firstTimeout.signal);
	try {
		const fetch = vi
			.fn(
				async (_path: string, _init: RequestInit) =>
					new Response(null, { status: 204 }),
			)
			.mockImplementationOnce(
				(_path, { signal }) =>
					new Promise((_, reject) => {
						signal?.addEventListener("abort", () => reject(signal.reason), {
							once: true,
						});
					}),
			)
			.mockResolvedValueOnce(new Response(null, { status: 503 }));
		const clearDeviceToken = vi.fn();
		const authentication = new DesktopAuthentication(
			createApiClient({ fetch }),
			{ signIn: vi.fn(), clearDeviceToken },
			"https://anishelf.example.com",
		);
		const session = authentication.getSession({ retry: true });
		await vi.advanceTimersByTimeAsync(0);
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(timeout).toHaveBeenCalledWith(10_000);

		firstTimeout.abort(new DOMException("Timed out", "TimeoutError"));
		await vi.advanceTimersByTimeAsync(1_000);
		expect(fetch).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(2_000);
		await expect(session).resolves.toEqual({ authenticated: true });
		expect(fetch).toHaveBeenCalledTimes(3);
		expect(clearDeviceToken).not.toHaveBeenCalled();
	} finally {
		timeout.mockRestore();
		vi.useRealTimers();
	}
});

test("the startup session check stops after two retries", async () => {
	vi.useFakeTimers();
	try {
		const error = new ApiClientError({ kind: "network", message: "Offline" });
		const request = vi.fn().mockRejectedValue(error);
		const authentication = new DesktopAuthentication(
			{ request },
			{ signIn: vi.fn(), clearDeviceToken: vi.fn() },
			"https://anishelf.example.com",
		);
		const result = expect(
			authentication.getSession({ retry: true }),
		).rejects.toBe(error);
		await vi.advanceTimersByTimeAsync(3_000);
		await result;
		expect(request).toHaveBeenCalledTimes(3);
	} finally {
		vi.useRealTimers();
	}
});

test("leaving the startup route prevents another session request", async () => {
	vi.useFakeTimers();
	try {
		const controller = new AbortController();
		const request = vi
			.fn()
			.mockRejectedValue(
				new ApiClientError({ kind: "network", message: "Offline" }),
			);
		const authentication = new DesktopAuthentication(
			{ request },
			{ signIn: vi.fn(), clearDeviceToken: vi.fn() },
			"https://anishelf.example.com",
		);
		const result = expect(
			authentication.getSession({ signal: controller.signal, retry: true }),
		).rejects.toMatchObject({ name: "AbortError" });
		await vi.advanceTimersByTimeAsync(0);
		expect(request).toHaveBeenCalledTimes(1);
		controller.abort();
		await vi.advanceTimersByTimeAsync(3_000);
		await result;
		expect(request).toHaveBeenCalledTimes(1);
	} finally {
		vi.useRealTimers();
	}
});

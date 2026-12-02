import { ApiClientError, throwIfCancelled } from "@anishelf/client-core";
import type { ClientAuthentication } from "@anishelf/client-core/authentication";
import type { createServerConnection } from "@anishelf/client-core/connection";
import type { DesktopBridge } from "../../ipc/desktop.js";

const currentDevicePath = "/api/auth/device-sessions/current";
const sessionTimeoutMs = 5_000;
const bootstrapSessionTimeoutMs = 10_000;
const sessionRetryDelaysMs = [1_000, 2_000];
const transientSessionStatuses = [408, 500, 502, 503, 504];

function isUnauthorized(error: unknown) {
	return error instanceof ApiClientError && error.status === 401;
}

function signInError(status: number): ApiClientError {
	if (status === 0) {
		return new ApiClientError({
			kind: "network",
			message:
				"Cannot connect to the server. Check your connection and try again.",
		});
	}
	let message = "Could not sign in. Check the server and try again.";
	if (status === 401) message = "Invalid password.";
	if (status === 429) message = "Too many login attempts. Try again later.";
	return new ApiClientError({ kind: "http", status, message });
}

export class DesktopAuthentication implements ClientAuthentication {
	private pending = Promise.resolve();

	constructor(
		private readonly api: Pick<
			ReturnType<typeof createServerConnection>["api"],
			"request"
		>,
		private readonly desktop: Pick<
			DesktopBridge,
			"signIn" | "clearDeviceToken"
		>,
		private readonly origin: string,
	) {
		this.changePassword = this.changePassword.bind(this);
	}

	signIn(password: string): Promise<void> {
		return this.signInTo(this.origin, password).then((result) => {
			if (result.status === "ok") return;
			if (result.status === "rejected") throw signInError(result.httpStatus);
			throw signInError(result.status === "unreachable" ? 0 : 500);
		});
	}

	signInTo(origin: string, password: string) {
		return this.run(() => this.desktop.signIn(origin, password));
	}

	getSession({
		signal,
		retry = false,
	}: Parameters<ClientAuthentication["getSession"]>[0] = {}): ReturnType<
		ClientAuthentication["getSession"]
	> {
		const timeoutMs = retry ? bootstrapSessionTimeoutMs : sessionTimeoutMs;
		return this.run(async () => {
			for (let attempt = 0; ; attempt++) {
				throwIfCancelled(signal);
				const timeout = AbortSignal.timeout(timeoutMs);
				try {
					await this.api.request(currentDevicePath, "GET", {
						signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
					});
					return { authenticated: true };
				} catch (error) {
					throwIfCancelled(signal);
					if (isUnauthorized(error)) {
						await this.desktop.clearDeviceToken(this.origin);
						return { authenticated: false };
					}
					const failure = timeout.aborted
						? new ApiClientError({
								kind: "network",
								message: "The session check timed out.",
								cause: timeout.reason,
							})
						: error;
					const delayMs = retry ? sessionRetryDelaysMs[attempt] : undefined;
					if (
						delayMs === undefined ||
						!(failure instanceof ApiClientError) ||
						(failure.kind !== "network" &&
							!transientSessionStatuses.includes(failure.status ?? 0))
					) {
						throw failure;
					}
					console.debug("desktop.session_check_retry_scheduled", {
						attempt: attempt + 2,
						delayMs,
						timedOut: timeout.aborted,
						status: failure.status,
					});
					await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
				}
			}
		});
	}

	signOut(): Promise<void> {
		return this.run(async () => {
			try {
				await this.api.request(currentDevicePath, "DELETE");
			} catch (error) {
				if (!isUnauthorized(error)) throw error;
			}
			await this.desktop.clearDeviceToken(this.origin);
		});
	}

	changePassword(currentPassword: string, password: string): Promise<void> {
		return this.run(async () => {
			await this.api.request(
				"/api/auth/password",
				"PUT",
				{},
				{ currentPassword, password },
			);
			await this.desktop.clearDeviceToken(this.origin);
		});
	}

	// A session check must not clear a credential from a concurrent sign-in.
	private run<T>(operation: () => Promise<T>): Promise<T> {
		const result = this.pending.then(operation);
		this.pending = result.then(
			() => {},
			() => {},
		);
		return result;
	}
}

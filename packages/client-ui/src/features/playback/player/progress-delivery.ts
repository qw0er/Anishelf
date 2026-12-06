import {
	ApiClientError,
	isRequestCancelled,
	type RequestOptions,
} from "../../../shared/api/client.js";
import { getClientRuntime } from "../../../shared/api/connection.js";
import type {
	PlaybackSessionResponse,
	SavePlaybackProgressRequest,
} from "../../../shared/api/contracts.js";
import { savePlaybackProgress } from "./api.js";
import type { PlaybackPolicy } from "./policy.js";

interface DeliveryState {
	session: PlaybackSessionResponse | null;
	error: { operation: "load" | "save"; cause: unknown } | null;
	saving: boolean;
}

type ProgressSample = Pick<
	SavePlaybackProgressRequest,
	"positionMs" | "durationMs" | "normalPlayedMs" | "naturalEnd"
>;

export function isRetryablePlaybackError(cause: unknown): boolean {
	if (isRequestCancelled(cause)) return true;
	return (
		cause instanceof ApiClientError &&
		(cause.kind === "network" ||
			(cause.kind === "http" &&
				(cause.status === 408 ||
					cause.status === 429 ||
					(cause.status !== null && cause.status >= 500))))
	);
}

interface DeliveryOptions {
	fileId: string;
	policy: PlaybackPolicy;
	session(): DeliveryState["session"];
	error(): DeliveryState["error"];
	closed(): boolean;
	publish(change: Partial<DeliveryState>): void;
	request<T>(operation: (options: RequestOptions) => Promise<T>): Promise<T>;
	retry(): void;
}

export class PlaybackProgressDelivery {
	private sequence = 0;
	private pending: SavePlaybackProgressRequest | null = null;
	private inFlight: SavePlaybackProgressRequest | null = null;
	private sending: Promise<boolean> | null = null;
	private lastSaved: SavePlaybackProgressRequest | null = null;
	private retryTimer: ReturnType<typeof setTimeout> | undefined;
	private retryDelayMs = 0;

	private readonly options: DeliveryOptions;

	constructor(options: DeliveryOptions) {
		this.options = options;
	}

	get operation() {
		return this.sending;
	}

	clearRetry() {
		clearTimeout(this.retryTimer);
	}

	reset(sequence: number) {
		this.sequence = sequence;
		this.pending = null;
		this.lastSaved = null;
		this.retryDelayMs = 0;
	}

	enqueue(progress: ProgressSample | null, retry: boolean): void {
		const session = this.options.session();
		if (!session || !progress) return;

		// Preserve sequence/payload for an ambiguous failed write unless a newer position exists.
		const latest = this.pending ?? this.inFlight ?? this.lastSaved;
		if (
			!latest ||
			latest.positionMs !== progress.positionMs ||
			latest.durationMs !== progress.durationMs ||
			latest.normalPlayedMs !== progress.normalPlayedMs ||
			latest.naturalEnd !== progress.naturalEnd
		) {
			this.pending = {
				...progress,
				generation: session.progress.generation,
				sourceVersion: session.sourceVersion,
				sequence: ++this.sequence,
			};
		}
		if (!this.pending || (this.options.error() && !retry)) return;
		clearTimeout(this.retryTimer);
		if (!this.sending) {
			this.sending = this.drain().finally(() => {
				this.sending = null;
			});
		}
	}
	private async drain(): Promise<boolean> {
		this.options.publish({ saving: true });
		try {
			while (this.pending) {
				const payload = this.pending;
				this.pending = null;
				this.inFlight = payload;
				const session = this.options.session();
				if (!session) return false;
				try {
					if (!getClientRuntime().platform.isOnline())
						throw new ApiClientError({
							kind: "network",
							message: "Browser is offline.",
						});
					const result = await this.options.request((options) =>
						savePlaybackProgress(session.token, payload, options),
					);
					this.lastSaved = payload;
					if (this.options.error()?.operation === "save")
						console.info("[playback] Progress synchronization recovered.", {
							fileId: this.options.fileId,
						});
					this.retryDelayMs = 0;
					this.options.publish({
						session: { ...session, progress: result.progress },
						error: null,
					});
				} catch (cause) {
					this.retainFailed(payload);
					this.saveFailed(cause);
					return false;
				} finally {
					this.inFlight = null;
				}
			}
			return true;
		} finally {
			this.options.publish({ saving: false });
		}
	}
	private retainFailed(payload: SavePlaybackProgressRequest) {
		this.pending ??= payload;
	}
	private saveFailed(cause: unknown): void {
		const retryable = isRetryablePlaybackError(cause);
		if (!this.options.error() || !retryable)
			console.warn("[playback] Progress synchronization failed.", {
				fileId: this.options.fileId,
				retryable,
				kind:
					cause instanceof ApiClientError ? cause.kind : "timeout-or-unknown",
				status: cause instanceof ApiClientError ? cause.status : null,
				code: cause instanceof ApiClientError ? cause.code : null,
				requestId: cause instanceof ApiClientError ? cause.requestId : null,
			});
		this.options.publish({ error: { operation: "save", cause } });
		if (this.options.closed() || !retryable) return;
		this.retryDelayMs = Math.min(
			this.retryDelayMs > 0
				? this.retryDelayMs * 2
				: this.options.policy.progressRetryInitialMs,
			this.options.policy.progressRetryMaximumMs,
		);
		this.retryTimer = setTimeout(() => {
			this.options.retry();
		}, this.retryDelayMs);
	}
}

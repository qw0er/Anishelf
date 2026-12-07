import {
	type MediaTimeline,
	mediaTimeMs,
	sourceTimeMs,
} from "@anishelf/contracts/media";
import type {
	LibmediaPlaybackProgress,
	LibmediaPlaybackSnapshot,
	LibmediaPlaybackState,
	LibmediaPlayerEvents,
} from "libmedia-react-player";
import {
	ApiClientError,
	type RequestOptions,
} from "../../../shared/api/client.js";
import { getClientRuntime } from "../../../shared/api/connection.js";
import type { PlaybackSessionResponse } from "../../../shared/api/contracts.js";
import { openPlaybackSession, releasePlaybackSession } from "./api.js";
import { PlaybackEvidence } from "./evidence.js";
import type { PlaybackPolicy } from "./policy.js";
import {
	isRetryablePlaybackError,
	PlaybackProgressDelivery,
} from "./progress-delivery.js";
import { capturePlaybackPosition, type Position } from "./progress-position.js";

export interface PlaybackSessionState {
	session: PlaybackSessionResponse | null;
	loading: boolean;
	saving: boolean;
	restored: boolean;
	error: { operation: "load" | "save"; cause: unknown } | null;
}

export interface PlaybackBinding {
	initialPositionMs: number;
	events: Pick<
		LibmediaPlayerEvents,
		| "onPlaybackStateChange"
		| "onReady"
		| "onTimeUpdate"
		| "onSeeked"
		| "onEnded"
	>;
	accepts(sessionId: string): boolean;
	checkpoint(snapshot: LibmediaPlaybackSnapshot): void;
	dispose(): void;
}

/** Owns one file's progress lifecycle; React and the media player are adapters. */
export class PlaybackSessionController {
	private state: PlaybackSessionState = {
		session: null,
		loading: true,
		saving: false,
		restored: false,
		error: null,
	};
	private evidence = new PlaybackEvidence();
	private naturalEnd = false;
	private binding: PlaybackBinding | null = null;
	private syncBinding: (() => void) | null = null;
	private position: Position | null = null;
	private opening: Promise<void> | null = null;
	private closed = false;
	private keepalive = false;
	private timer: ReturnType<typeof setInterval> | undefined;
	private seekTimer: ReturnType<typeof setTimeout> | undefined;
	private readonly fileId: string;
	private readonly notify: (state: PlaybackSessionState) => void;
	private readonly policy: PlaybackPolicy;
	private readonly delivery: PlaybackProgressDelivery;
	constructor(
		fileId: string,
		notify: (state: PlaybackSessionState) => void,
		policy: PlaybackPolicy,
	) {
		this.policy = policy;
		this.fileId = fileId;
		this.notify = notify;
		this.delivery = new PlaybackProgressDelivery({
			fileId,
			policy,
			session: () => this.state.session,
			error: () => this.state.error,
			closed: () => this.closed,
			publish: (change) => this.publish(change),
			request: (operation) => this.request(operation),
			retry: () => this.queueSave(true),
		});
	}

	async open(after: Promise<unknown> = Promise.resolve()): Promise<void> {
		if (this.opening) return this.opening;
		this.opening = (async () => {
			await after;
			if (this.closed) return;
			this.delivery.clearRetry();
			this.publish({
				session: null,
				loading: true,
				restored: false,
				error: null,
			});
			try {
				const session = await this.request((options) =>
					openPlaybackSession(this.fileId, options),
				);
				this.delivery.reset(session.progress.lastSequence);
				this.evidence = new PlaybackEvidence();
				this.naturalEnd = false;
				this.position = null;
				this.publish({ session, loading: false });
			} catch (cause) {
				this.publish({ loading: false, error: { operation: "load", cause } });
			}
		})().finally(() => {
			this.opening = null;
		});
		return this.opening;
	}

	bind(
		timeline: MediaTimeline,
		sourceVersion: string,
		readSnapshot?: () => LibmediaPlaybackSnapshot | null,
	): PlaybackBinding | null {
		const { session } = this.state;
		if (!session || this.closed || session.sourceVersion !== sourceVersion)
			return null;

		this.binding?.dispose();
		if (this.position && this.state.restored) this.queueSave();
		const previous = this.position ?? session.progress;
		const duration = timeline.sourceDurationMs ?? previous.durationMs;
		const initialPositionMs =
			(this.position === null && session.progress.completed) ||
			(duration !== null && previous.positionMs >= duration - 100)
				? 0
				: mediaTimeMs(previous.positionMs, timeline);

		let state: LibmediaPlaybackState | undefined;
		const retired = new Set<string>();
		let mediaPositionMs: number | undefined;
		let ended = false;
		const active = () => !this.closed && this.binding === binding;
		const accepts = (id: string) => active() && state?.sessionId === id;
		const capture = (progress: LibmediaPlaybackProgress, atEnd = false) => {
			const position = capturePlaybackPosition(progress, timeline, atEnd);
			if (position) {
				this.position = position;
				mediaPositionMs = atEnd
					? (progress.durationMs ?? progress.positionMs)
					: progress.positionMs;
			}
		};
		const playing = () =>
			state?.status === "playing" && !state.buffering && !state.seeking;
		const sample = () => {
			if (playing() && state && mediaPositionMs !== undefined)
				this.evidence.sample(mediaPositionMs, state.playbackRate);
		};
		const syncSnapshot = () => {
			if (!this.state.restored || ended || state?.seeking) return;
			const snapshot = readSnapshot?.();
			if (!snapshot || !accepts(snapshot.sessionId) || snapshot.seeking) return;
			capture(snapshot);
			sample();
		};
		const binding: PlaybackBinding = {
			initialPositionMs,
			accepts,
			checkpoint: (snapshot) => {
				if (!accepts(snapshot.sessionId) || !this.state.restored) return;
				if (!snapshot.seeking && !ended) {
					capture(snapshot);
					sample();
				}
				void this.flush(true);
			},
			events: {
				onPlaybackStateChange: (next) => {
					if (!active() || retired.has(next.sessionId)) return;
					if (state && next.sessionId !== state.sessionId) {
						if (next.status !== "loading") return;
						// React can restart the player's effects while keeping this binding.
						retired.add(state.sessionId);
						ended = false;
						this.evidence.reset();
						this.publish({ restored: false });
					}
					const wasPlaying = playing();
					const changedRate = next.playbackRate !== state?.playbackRate;
					const isPaused =
						next.status === "paused" && state?.status !== "paused";
					if (wasPlaying && isPaused) syncSnapshot();
					if (
						next.status !== "playing" ||
						next.seeking ||
						next.buffering ||
						changedRate
					)
						this.evidence.reset();
					if (next.status === "playing" && state?.status !== "playing") {
						ended = false;
						this.naturalEnd = false;
					}
					state = next;
					if (this.state.restored && (!wasPlaying || changedRate)) sample();
					if (isPaused && this.state.restored) {
						syncSnapshot();
						this.queueSave();
					}
				},
				onReady: (progress) => {
					if (
						!accepts(progress.sessionId) ||
						progress.initialPositionResult?.restored !== true ||
						this.state.restored
					)
						return;
					capture(progress);
					this.publish({ restored: true });
				},
				onTimeUpdate: (progress) => {
					if (
						!accepts(progress.sessionId) ||
						!this.state.restored ||
						state?.seeking
					)
						return;
					capture(progress);
					sample();
				},
				onSeeked: (progress) => {
					if (!accepts(progress.sessionId) || !this.state.restored) return;
					ended = false;
					this.naturalEnd = false;
					this.evidence.reset();
					capture(progress);
					sample();
					clearTimeout(this.seekTimer);
					this.seekTimer = setTimeout(
						() => this.queueSave(),
						this.policy.progressSeekDelayMs,
					);
				},
				onEnded: (progress) => {
					if (!accepts(progress.sessionId) || !this.state.restored || ended)
						return;
					ended = true;
					this.evidence.reset();
					const duration = timeline.sourceDurationMs;
					const end = progress.durationMs ?? progress.positionMs;
					this.naturalEnd =
						duration === null
							? timeline.sourceOriginMs === 0 && timeline.mediaOriginMs === 0
							: sourceTimeMs(end, timeline) >= duration - 1000;
					capture(progress, true);
					this.queueSave();
				},
			},
			dispose: () => {
				if (!active()) return;
				syncSnapshot();
				this.clearBinding();
			},
		};
		this.binding = binding;
		this.syncBinding = syncSnapshot;
		this.naturalEnd = false;
		this.publish({ restored: false });
		this.timer = setInterval(() => {
			if (this.state.restored && playing()) {
				syncSnapshot();
				this.queueSave();
			}
		}, this.policy.progressSaveIntervalMs);
		return binding;
	}

	private clearBinding(): void {
		this.binding = null;
		this.syncBinding = null;
		this.evidence.reset();
		clearInterval(this.timer);
		clearTimeout(this.seekTimer);
	}

	async retry(): Promise<void> {
		if (this.closed) return;
		const error = this.state.error;
		if (
			!this.state.session ||
			error?.operation === "load" ||
			(error?.cause instanceof ApiClientError &&
				error.cause.code === "PLAYBACK_CONFLICT")
		) {
			this.clearBinding();
			if (this.delivery.operation) await this.delivery.operation;
			if (this.state.session) await this.release();
			await this.open();
		} else {
			this.queueSave(true);
			await this.delivery.operation;
		}
	}

	reconnect(): void {
		if (
			!this.closed &&
			this.state.error?.operation === "save" &&
			isRetryablePlaybackError(this.state.error.cause)
		)
			this.queueSave(true);
	}

	async flush(keepalive = false): Promise<boolean> {
		if (this.closed) return false;
		this.keepalive ||= keepalive;
		this.syncBinding?.();
		if (!this.state.session || !this.position) return true;
		if (this.state.error && !isRetryablePlaybackError(this.state.error.cause))
			return false;
		this.queueSave(true);
		return (await this.delivery.operation) ?? this.state.error === null;
	}

	async dispose(): Promise<void> {
		if (this.closed) return;
		this.binding?.dispose();
		this.clearBinding();
		this.delivery.clearRetry();
		this.closed = true;
		await this.opening;
		await this.delivery.operation;
		if (
			this.position &&
			(!this.state.error || isRetryablePlaybackError(this.state.error.cause))
		)
			this.queueSave(true);
		await this.delivery.operation;
		await this.release();
	}

	private queueSave(retry = false): void {
		clearTimeout(this.seekTimer);
		this.delivery.enqueue(
			this.position
				? {
						...this.position,
						normalPlayedMs: this.evidence.normalPlayedMs,
						naturalEnd: this.naturalEnd,
					}
				: null,
			retry,
		);
	}

	private async release(): Promise<void> {
		const session = this.state.session;
		if (!session) return;
		if (!getClientRuntime().platform.isOnline()) return;
		try {
			await this.request((options) =>
				releasePlaybackSession(session.token, options),
			);
		} catch {
			/* Server idle expiry bounds cleanup after a failed release. */
		}
	}
	private async request<T>(
		operation: (options: RequestOptions) => Promise<T>,
	): Promise<T> {
		const controller = new AbortController();
		const timer = setTimeout(
			() => controller.abort(),
			this.policy.requestTimeoutMs,
		);
		try {
			return await operation({
				signal: controller.signal,
				keepalive: this.keepalive,
			});
		} finally {
			clearTimeout(timer);
		}
	}
	private publish(change: Partial<PlaybackSessionState>): void {
		this.state = { ...this.state, ...change };
		if (!this.closed) this.notify(this.state);
	}
}

// @vitest-environment happy-dom
import { afterEach, describe, expect, test, vi } from "vitest";
import { createSystemMediaHost } from "../../src/app/system-media.js";
import type { SystemMediaAction } from "../../src/shared/platform.js";

function createMediaSessionStub() {
	const handlers = new Map<
		MediaSessionAction,
		MediaSessionActionHandler | null
	>();
	const positionStates: Array<MediaPositionState | undefined> = [];
	const media = {
		metadata: null as MediaMetadata | null,
		playbackState: "none" as MediaSessionPlaybackState,
		setActionHandler: vi.fn(
			(
				action: MediaSessionAction,
				handler: MediaSessionActionHandler | null,
			) => {
				handlers.set(action, handler);
			},
		),
		setPositionState: vi.fn((state?: MediaPositionState) => {
			positionStates.push(state);
		}),
	};
	return {
		media: media as unknown as MediaSession,
		raw: media,
		handlers,
		positionStates,
	};
}

const originalMediaMetadata = globalThis.MediaMetadata;
const originalCreateImageBitmap = globalThis.createImageBitmap;
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

afterEach(() => {
	vi.restoreAllMocks();
	globalThis.MediaMetadata = originalMediaMetadata;
	globalThis.createImageBitmap = originalCreateImageBitmap;
	URL.createObjectURL = originalCreateObjectURL;
	URL.revokeObjectURL = originalRevokeObjectURL;
});

function stubMediaGlobals() {
	class MockMediaMetadata {
		title: string;
		artwork: MediaImage[];
		constructor(init: MediaMetadataInit = {}) {
			this.title = init.title ?? "";
			this.artwork = [...(init.artwork ?? [])];
		}
	}
	globalThis.MediaMetadata =
		MockMediaMetadata as unknown as typeof MediaMetadata;
}

describe("createSystemMediaHost", () => {
	test("opens a session with default artwork and dispatches play/pause actions", async () => {
		stubMediaGlobals();
		const { media, raw, handlers } = createMediaSessionStub();
		const received: SystemMediaAction[] = [];
		const host = createSystemMediaHost(media, {
			fetchResource: vi.fn(),
			defaultArtwork: [
				{ src: "/icon-192.png", type: "image/png", sizes: "192x192" },
			],
		});

		const session = host.open({ title: "Episode 1" }, async (action) => {
			received.push(action);
		});

		expect(raw.metadata?.title).toBe("Episode 1");
		expect(raw.metadata?.artwork).toEqual([
			{ src: "/icon-192.png", type: "image/png", sizes: "192x192" },
		]);
		expect(handlers.get("play")).toBeTypeOf("function");
		expect(handlers.get("pause")).toBeTypeOf("function");

		handlers.get("play")?.({ action: "play" });
		handlers.get("pause")?.({ action: "pause" });
		await vi.waitFor(() => {
			expect(received).toEqual([{ kind: "play" }, { kind: "pause" }]);
		});

		session.close();
	});

	test("updates playback state, seek handlers, and clamped position state", async () => {
		stubMediaGlobals();
		const { media, raw, handlers, positionStates } = createMediaSessionStub();
		const received: SystemMediaAction[] = [];
		const host = createSystemMediaHost(media, {
			fetchResource: vi.fn(),
		});

		const session = host.open({ title: "Episode 2" }, async (action) => {
			received.push(action);
		});

		session.update({
			status: "playing",
			positionMs: 30_000,
			durationMs: 24_000,
			playbackRate: 1.5,
		});

		expect(raw.playbackState).toBe("playing");
		expect(handlers.get("seekto")).toBeTypeOf("function");
		expect(handlers.get("seekbackward")).toBeTypeOf("function");
		expect(handlers.get("seekforward")).toBeTypeOf("function");
		expect(positionStates.at(-1)).toEqual({
			duration: 24,
			position: 24,
			playbackRate: 1.5,
		});

		handlers.get("seekto")?.({ action: "seekto", seekTime: 12 });
		handlers.get("seekbackward")?.({ action: "seekbackward" });
		handlers.get("seekforward")?.({ action: "seekforward", seekOffset: 5 });
		await vi.waitFor(() => {
			expect(received).toEqual([
				{ kind: "seekTo", positionMs: 12_000 },
				{ kind: "seekBy", offsetMs: -10_000 },
				{ kind: "seekBy", offsetMs: 5_000 },
			]);
		});

		session.update({
			status: "paused",
			positionMs: 12_000,
			durationMs: null,
			playbackRate: 1,
		});

		expect(raw.playbackState).toBe("paused");
		expect(handlers.get("seekto")).toBeNull();
		expect(handlers.get("seekbackward")).toBeNull();
		expect(handlers.get("seekforward")).toBeNull();
		expect(positionStates.at(-1)).toBeUndefined();

		session.close();
	});

	test("fetches artwork, revokes old blob URLs, and falls back to default artwork on error", async () => {
		stubMediaGlobals();
		let blobCounter = 0;
		URL.createObjectURL = vi.fn(() => `blob:artwork-${++blobCounter}`);
		const revokeObjectURL = vi.fn();
		URL.revokeObjectURL = revokeObjectURL;
		globalThis.createImageBitmap = vi.fn(
			async () =>
				({
					width: 300,
					height: 450,
					close: vi.fn(),
				}) as unknown as ImageBitmap,
		);

		let rejectFirst!: (reason?: unknown) => void;
		const fetchResource = vi
			.fn()
			.mockImplementationOnce(
				(_path: string, init: RequestInit) =>
					new Promise<Response>((_resolve, reject) => {
						rejectFirst = reject;
						init.signal?.addEventListener("abort", () =>
							reject(new DOMException("Aborted", "AbortError")),
						);
					}),
			)
			.mockResolvedValueOnce(
				new Response(new Blob(["img"], { type: "image/jpeg" }), {
					status: 200,
					headers: { "content-type": "image/jpeg" },
				}),
			)
			.mockResolvedValueOnce(new Response(null, { status: 404 }));

		const { media, raw } = createMediaSessionStub();
		const defaultArtwork = [
			{ src: "/icon-192.png", type: "image/png", sizes: "192x192" },
		];
		const host = createSystemMediaHost(media, {
			fetchResource,
			defaultArtwork,
		});

		const session = host.open(
			{ title: "Work A", artworkUrl: "/api/cover/1" },
			async () => {},
		);

		// Supersede the in-flight artwork request.
		session.setMetadata({ title: "Work B", artworkUrl: "/api/cover/2" });
		rejectFirst?.(new Error("ignored"));

		await vi.waitFor(() => {
			expect(raw.metadata?.artwork).toEqual([
				{ src: "blob:artwork-1", type: "image/jpeg", sizes: "300x450" },
			]);
		});

		// Failing artwork fetch falls back to defaultArtwork and revokes previous blob URL.
		session.setMetadata({ title: "Work C", artworkUrl: "/api/cover/missing" });
		await vi.waitFor(() => {
			expect(fetchResource).toHaveBeenCalledTimes(3);
		});
		expect(revokeObjectURL).toHaveBeenCalledWith("blob:artwork-1");
		expect(raw.metadata?.artwork).toEqual(defaultArtwork);

		session.close();
	});

	test("handles missing or throwing setPositionState and throwing setActionHandler", () => {
		stubMediaGlobals();
		const { media } = createMediaSessionStub();
		const failingMedia = {
			...media,
			setActionHandler: vi.fn(() => {
				throw new TypeError("Unsupported action");
			}),
			setPositionState: vi.fn(() => {
				throw new TypeError("Invalid position");
			}),
		} as unknown as MediaSession;

		const host = createSystemMediaHost(failingMedia, {
			fetchResource: vi.fn(),
		});
		const session = host.open({ title: "Episode 3" }, async () => {});

		expect(() =>
			session.update({
				status: "playing",
				positionMs: 1000,
				durationMs: 10_000,
				playbackRate: 1,
			}),
		).not.toThrow();

		// Also verify when setPositionState is undefined.
		const partialMedia = {
			metadata: null,
			playbackState: "none",
			setActionHandler: vi.fn(),
		} as unknown as MediaSession;
		const partialHost = createSystemMediaHost(partialMedia, {
			fetchResource: vi.fn(),
		});
		const partialSession = partialHost.open(
			{ title: "Episode 4" },
			async () => {},
		);
		expect(() =>
			partialSession.update({
				status: "playing",
				positionMs: 1000,
				durationMs: 10_000,
				playbackRate: 1,
			}),
		).not.toThrow();
		partialSession.close();
	});

	test("close clears handlers, metadata, playbackState, and ignores subsequent calls", () => {
		stubMediaGlobals();
		const { media, raw, handlers, positionStates } = createMediaSessionStub();
		const host = createSystemMediaHost(media, {
			fetchResource: vi.fn(),
		});

		const session = host.open({ title: "Episode 5" }, async () => {});
		session.update({
			status: "playing",
			positionMs: 5000,
			durationMs: 20_000,
			playbackRate: 1,
		});
		session.close();

		expect(raw.metadata).toBeNull();
		expect(raw.playbackState).toBe("none");
		expect(handlers.get("play")).toBeNull();
		expect(handlers.get("pause")).toBeNull();
		expect(handlers.get("seekto")).toBeNull();
		expect(positionStates.at(-1)).toBeUndefined();

		session.setMetadata({ title: "After close" });
		session.update({
			status: "playing",
			positionMs: 6000,
			durationMs: 20_000,
			playbackRate: 1,
		});
		expect(raw.metadata).toBeNull();
		expect(raw.playbackState).toBe("none");
	});
});

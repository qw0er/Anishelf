import type { OfflineCacheHost } from "@anishelf/contracts/offline-cache";

export interface ClientStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

export interface PlayerMedia {
	url: string;
	mimeType: string;
}

type ExternalPlayerMode = "url-template" | "command";

export interface UrlTemplatePlayer {
	readonly kind: "url-template";
	readonly id: string;
	readonly name: string;
	readonly template: string;
}

export interface CommandPlayer {
	readonly kind: "command";
	readonly id: string;
	readonly name: string;
	readonly executable: string;
	readonly args: readonly string[];
}

export type ExternalPlayer = UrlTemplatePlayer | CommandPlayer;

export type ExternalPlayerDraft =
	| { kind: "url-template"; name: string; template: string }
	| { kind: "command"; name: string; executable: string; args: string[] };

export interface ExternalPlayerCatalog {
	readonly presets: readonly ExternalPlayer[];
	readonly custom: readonly ExternalPlayer[];
	readonly error: boolean;
}

/**
 * Host boundary for external-player settings and handoff.
 *
 * Web stores URL templates in browser storage and opens a custom-scheme URL.
 * Desktop stores command players in the main process and spawns the executable.
 */
export interface ExternalPlayerHost {
	readonly mode: ExternalPlayerMode;
	list(): ExternalPlayerCatalog;
	validate(draft: ExternalPlayerDraft): string | null;
	add(draft: ExternalPlayerDraft): Promise<void>;
	remove(id: string): Promise<void>;
	describe(player: ExternalPlayer): string;
	link?(player: ExternalPlayer, media: PlayerMedia): string | undefined;
	launch(player: ExternalPlayer, media: PlayerMedia): Promise<void>;
	subscribe(listener: () => void): () => void;
}

export type VideoDownloadProgress =
	| { status: "preparing" }
	| { status: "downloading"; percent: number | null };

export type SystemMediaAction =
	| { kind: "play" }
	| { kind: "pause" }
	| { kind: "seekTo"; positionMs: number }
	| { kind: "seekBy"; offsetMs: number };

interface SystemMediaPlayback {
	status: "playing" | "paused";
	positionMs: number;
	durationMs: number | null;
	playbackRate: number;
}

export interface SystemMediaMetadata {
	title: string;
	artworkUrl?: string | undefined;
}

export interface SystemMediaSession {
	setMetadata(metadata: SystemMediaMetadata): void;
	update(playback: SystemMediaPlayback): void;
	close(): void;
}

export interface SystemMediaHost {
	open(
		metadata: SystemMediaMetadata,
		handleAction: (action: SystemMediaAction) => Promise<void>,
	): SystemMediaSession;
}

export interface ClientPlatform {
	offlineCache?: { host: OfflineCacheHost; server: string };
	systemMedia?: SystemMediaHost;
	keepDisplayAwake?(): () => void;
	onSystemPause?(callback: () => void): () => void;
	onSystemResume?(callback: () => void): () => void;
	updates: {
		kind: "web" | "desktop";
		check(): Promise<ClientUpdateCheck>;
	};
	preferences: ClientStorage;
	sessionStorage: ClientStorage;
	preferredLanguages(): readonly string[];
	device: {
		userAgent: string;
		platform?: string;
		maxTouchPoints?: number;
		userAgentData?: { platform: string };
	};
	onPreferenceChange(key: string, callback: () => void): () => void;
	externalPlayers: ExternalPlayerHost;
	cancelMal?(state: string): Promise<void>;
	authorizeMal?(url: string): Promise<string>;
	openExternal(url: string): void;
	copyText(text: string): Promise<void>;
	/** Host-native directory picker for paths on the host machine. */
	chooseDirectory?: () => Promise<string | null>;
	downloadFile(url: string, filename: string): void;
	downloadText(content: string, filename: string, mediaType: string): void;
	videoDownloads?: {
		getProgress(key: string): VideoDownloadProgress | undefined;
		subscribe(listener: () => void): () => void;
		start(
			key: string,
			resolve: () => Promise<{ url: string; name: string }>,
		): Promise<{ name: string; reveal(): Promise<void> } | undefined>;
	};
	isVisible(): boolean;
	isOnline(): boolean;
	onForegroundChange(callback: () => void): () => void;
	onPlaybackLifecycle(handlers: {
		onBackground: () => void;
		onOnline: () => void;
	}): () => void;
}

import type { UpdateCheck } from "@anishelf/contracts/http";

export type ClientUpdateCheck = Omit<UpdateCheck, "status"> & {
	status: UpdateCheck["status"] | "no-package";
	downloads?: readonly { name: string; url: string }[];
};

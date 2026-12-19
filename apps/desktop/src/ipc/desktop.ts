import type { OfflineCacheHost } from "@anishelf/contracts/offline-cache";

export interface CommandPlayerDraft {
	name: string;
	executable: string;
	args: string[];
}

export interface CommandPlayerConfig extends CommandPlayerDraft {
	id: string;
}

export interface CommandPlayerPreset extends CommandPlayerDraft {
	id: string;
}

export interface ExternalPlayerListResponse {
	presets: CommandPlayerPreset[];
	players: CommandPlayerConfig[];
	error: boolean;
}

export type ServerSignInResult =
	| { status: "ok"; origin: string }
	| { status: "rejected"; httpStatus: number }
	| {
			status:
				| "invalidAddress"
				| "invalidResponse"
				| "slowResponse"
				| "unreachable"
				| "saveFailed"
				| "busy"
				| "localStartFailed";
	  };

export interface DesktopLoginItemState {
	supported: boolean;
	enabled: boolean;
}

export interface DesktopPreferences {
	showTrayIcon: boolean;
	keepRunningInBackground: boolean;
	startHiddenAtLogin: boolean;
}

export interface DesktopUpdateCheck {
	status:
		| "available"
		| "current"
		| "ahead"
		| "uncomparable"
		| "no-release"
		| "no-package";
	checkedAt: number;
	latest: { version: string; url: string } | null;
	downloads?: readonly { name: string; url: string }[];
}

export type DesktopMenuCommand =
	| { kind: "navigate"; path: string }
	| { kind: "checkForUpdates" }
	| { kind: "history"; direction: "back" | "forward" };

export type DesktopPowerEvent = "suspend" | "lock-screen" | "resume";

export interface DesktopBridge {
	offlineCache: OfflineCacheHost;
	checkForUpdates(): Promise<DesktopUpdateCheck>;
	setLanguage(language: string): Promise<void>;
	consumePendingMenuCommand(): Promise<DesktopMenuCommand | null>;
	onMenuCommand(listener: (command: DesktopMenuCommand) => void): () => void;
	getLaunchAtLogin(): Promise<DesktopLoginItemState>;
	setLaunchAtLogin(enabled: boolean): Promise<void>;
	getPreferences(): Promise<DesktopPreferences>;
	setPreference(key: keyof DesktopPreferences, enabled: boolean): Promise<void>;
	setVideoPlaying(playing: boolean): Promise<void>;
	onPowerEvent(listener: (event: DesktopPowerEvent) => void): () => void;
	setWindowControlsColors(color: string, symbolColor: string): Promise<void>;
	getServerConnection(): Promise<{
		kind: "local" | "external";
		origin: string;
	}>;
	useLocalBackend(): Promise<ServerSignInResult>;
	signIn(origin: string, password: string): Promise<ServerSignInResult>;
	clearDeviceToken(origin: string): Promise<void>;
	copyText(text: string): Promise<void>;
	chooseDirectory(): Promise<string | null>;
	cancelMal?(state: string): Promise<void>;
	authorizeMal?(url: string): Promise<string>;
	openExternal(url: string): Promise<void>;
	downloadFile(url: string, filename: string, id?: string): Promise<boolean>;
	onDownloadProgress(
		listener: (id: string, percent: number | null) => void,
	): () => void;
	revealDownload(id: string): Promise<void>;
	listExternalPlayers(): Promise<ExternalPlayerListResponse>;
	addExternalPlayer(draft: CommandPlayerDraft): Promise<void>;
	removeExternalPlayer(id: string): Promise<void>;
	choosePlayerExecutable(): Promise<string | null>;
	launchExternalPlayer(
		id: string,
		mediaUrl: string,
		mimeType: string,
	): Promise<void>;
}

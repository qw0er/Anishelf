import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { desktopOrigin } from "@anishelf/contracts/defaults";
import {
	app,
	BrowserWindow,
	clipboard,
	nativeTheme,
	net,
	powerMonitor,
	powerSaveBlocker,
	session,
	type WebContents,
} from "electron";
import type {
	DesktopMenuCommand,
	DesktopPowerEvent,
	DesktopPreferences,
} from "../ipc/desktop.js";
import {
	DesktopPreferenceStore,
	isDesktopPreference,
} from "./desktop-preferences.js";
import { registerDesktopIpc } from "./ipc.js";
import { DesktopDockMenu } from "./native/dock-menu.js";
import { downloadMedia, revealDownload } from "./native/download.js";
import { createExternalPlayerService } from "./native/external-players.js";
import { openExternal } from "./native/links.js";
import {
	createDesktopLoginItem,
	LAUNCH_AT_LOGIN_FLAG,
} from "./native/login-item.js";
import { DesktopMenu } from "./native/menu.js";
import { PlaybackPower } from "./native/playback-power.js";
import { chooseResourceDirectory } from "./native/resource-directory.js";
import {
	DesktopBadge,
	isReviewMutationPath,
	ReviewBadgeMonitor,
} from "./native/review-badge.js";
import { TaskbarProgress } from "./native/taskbar-progress.js";
import { DesktopTray } from "./native/tray.js";
import { DesktopUpdateChecker } from "./native/updates.js";
import { DesktopOfflineCache } from "./offline-cache/cache.js";
import { cacheFailure } from "./offline-cache/source.js";
import { OfflineCacheStore } from "./offline-cache/store.js";
import { registerRendererProtocol } from "./protocol.js";
import { ActiveServerConnection } from "./server/active-connection.js";
import {
	attachDeviceCredentials,
	signInDevice,
} from "./server/device-authentication.js";
import { openDeviceTokenStore } from "./server/device-tokens.js";
import {
	checkServerConnection,
	writeServerOrigin,
} from "./server-connection.js";
import { WindowStateStore } from "./window-state.js";

const rendererUrl = `${desktopOrigin}/`;
const titleBarHeight = 40;
const iconPath = () =>
	fileURLToPath(
		new URL(
			app.isPackaged ? "../icon.png" : "../../../web/public/icon-512.png",
			import.meta.url,
		),
	);
const preload = fileURLToPath(new URL("../preload/index.cjs", import.meta.url));

function createLoginItem() {
	return createDesktopLoginItem({
		platform: process.platform,
		packaged: app.isPackaged,
		appDataDir: app.getPath("appData"),
		executablePath: process.execPath,
		appImagePath: process.env.APPIMAGE,
		native:
			process.platform === "darwin"
				? {
						getOpenAtLogin: () => app.getLoginItemSettings().openAtLogin,
						setOpenAtLogin: (openAtLogin) =>
							app.setLoginItemSettings({ openAtLogin }),
					}
				: {
						getOpenAtLogin: () =>
							app.getLoginItemSettings({ args: [LAUNCH_AT_LOGIN_FLAG] })
								.openAtLogin,
						setOpenAtLogin: (openAtLogin) =>
							app.setLoginItemSettings({
								openAtLogin,
								args: [LAUNCH_AT_LOGIN_FLAG],
							}),
					},
	});
}

async function createUpdateChecker() {
	const version = app.getVersion();
	let stable = false;
	if (app.isPackaged) {
		try {
			const manifest: unknown = JSON.parse(
				await readFile(new URL("../build-info.json", import.meta.url), "utf8"),
			);
			stable =
				!!manifest &&
				typeof manifest === "object" &&
				"version" in manifest &&
				manifest.version === version &&
				"channel" in manifest &&
				manifest.channel === "stable";
		} catch (error) {
			console.warn("desktop.update_build_info_unavailable", { error });
		}
	}
	return new DesktopUpdateChecker(
		{ version, stable, platform: process.platform, arch: process.arch },
		(url, options) => net.fetch(url, options),
	);
}

function shouldShowTray(preferences: DesktopPreferences): boolean {
	return preferences.showTrayIcon || preferences.keepRunningInBackground;
}

export class DesktopApplication {
	private readonly windows = new Set<WebContents>();
	private readonly playbackPower = new Map<WebContents, PlaybackPower>();
	private readonly taskbarProgress = new TaskbarProgress();
	private readonly readyMenuWindows = new Set<WebContents>();
	private readonly cleanup: Array<() => void> = [];
	private readonly preferences = new DesktopPreferenceStore(
		app.getPath("userData"),
		process.platform,
	);
	private offlineCache: DesktopOfflineCache | undefined;
	private tray: DesktopTray | undefined;
	private menu: DesktopMenu | undefined;
	private dockMenu: DesktopDockMenu | undefined;
	private badge: DesktopBadge | undefined;
	private reviewBadgeMonitor: ReviewBadgeMonitor | undefined;
	private pendingMenuCommand: DesktopMenuCommand | undefined;
	private desktopLanguage = app.getLocale();
	private openingWindow = false;
	private disposed = false;
	private hiddenWindowMode:
		| { maximized: boolean; fullscreen: boolean }
		| undefined;
	private readonly connection: ActiveServerConnection;
	private detachReviewWatcher?: () => void;

	constructor(
		private readonly onFailure: (error: unknown) => void,
		startLocalBackend: () => Promise<{
			origin: string;
			deviceToken: string;
		}>,
		stopLocalBackend: () => Promise<void>,
	) {
		this.connection = new ActiveServerConnection({
			openTokens: (origin) =>
				openDeviceTokenStore(origin, app.getPath("userData")),
			attachCredentials: (origin, authorization) =>
				attachDeviceCredentials(
					session.defaultSession,
					origin,
					authorization,
					this.windows,
				),
			checkConnection: checkServerConnection,
			signIn: signInDevice,
			writeOrigin: (origin) =>
				writeServerOrigin(app.getPath("userData"), origin),
			startLocalBackend,
			stopLocalBackend,
			onChanged: (change) => {
				if (change === "connection")
					this.watchReviewMutations(this.connection.info().origin);
				this.reviewBadgeMonitor?.resetForServer();
			},
		});
	}

	get keepRunningInBackground(): boolean {
		return (
			this.preferences.values.keepRunningInBackground &&
			this.tray?.visible === true
		);
	}

	async start(
		connection: string | { origin: string; deviceToken: string },
		options: { launchedAtLogin: boolean },
	): Promise<void> {
		await this.connection.initialize(connection);
		if (this.disposed) return;
		this.cleanup.push(() => this.detachReviewWatcher?.());
		this.cleanup.push(() => this.taskbarProgress.dispose());
		await this.initializeCache();
		this.tray = new DesktopTray(
			{
				showWindow: () => this.showWindow(),
				navigate: (path) =>
					this.dispatchMenuCommand({ kind: "navigate", path }),
				quit: () => {
					console.info("desktop.quit_requested", { source: "tray" });
					app.quit();
				},
			},
			iconPath(),
			this.desktopLanguage,
		);
		this.cleanup.push(() => this.tray?.dispose());
		if (process.platform === "darwin") {
			this.menu = new DesktopMenu({
				appName: "Anishelf",
				packaged: app.isPackaged,
				locale: this.desktopLanguage,
				actions: {
					showWindow: () => this.showWindow(),
					navigate: (path) =>
						this.dispatchMenuCommand({ kind: "navigate", path }),
					checkForUpdates: () =>
						this.dispatchMenuCommand({ kind: "checkForUpdates" }),
					history: (direction) =>
						this.dispatchMenuCommand({ kind: "history", direction }),
					openExternal,
				},
			});
			this.cleanup.push(() => this.menu?.dispose());
			if (app.dock) {
				this.dockMenu = new DesktopDockMenu({
					dock: app.dock,
					locale: this.desktopLanguage,
					navigate: (path) =>
						this.dispatchMenuCommand({ kind: "navigate", path }),
				});
				this.cleanup.push(() => this.dockMenu?.dispose());
			}
		}
		this.badge = new DesktopBadge({
			platform: process.platform,
			setBadgeCount: (count) => app.setBadgeCount(count),
		});
		this.cleanup.push(() => this.badge?.dispose());
		this.reviewBadgeMonitor = new ReviewBadgeMonitor({
			server: () => this.connection.currentAuth(),
			fetch: (url, init) => net.fetch(url, init),
			onCountChange: (count) => {
				this.badge?.setCount(count);
				this.tray?.setPendingReviewCount(count);
				this.dockMenu?.setPendingReviewCount(count);
			},
		});
		this.cleanup.push(() => this.reviewBadgeMonitor?.dispose());
		this.reviewBadgeMonitor.start();
		const externalPlayers = createExternalPlayerService(
			app.getPath("userData"),
		);
		const updates = await createUpdateChecker();
		const loginItem = createLoginItem();
		try {
			console.info("desktop.login_item_loaded", loginItem.state());
		} catch (error) {
			console.warn("desktop.login_item_state_failed", { error });
		}
		this.cleanup.push(
			registerDesktopIpc(
				{
					offlineCache: {
						list: async () => this.cache().list(),
						start: async (target) => this.cache().start(target),
						cancel: async (id) => this.cache().cancel(id),
						retry: async (id) => this.cache().retry(id),
						remove: async (id) => this.cache().remove(id),
						open: async (sender, id) => this.cache().open(sender, id),
						position: async (sender, lease, value) =>
							this.cache().position(sender, lease, value),
						close: async (sender, lease) =>
							this.offlineCache?.close(sender, lease),
					},
					checkForUpdates: () => updates.check(),
					setLanguage: async (language) => this.setLanguage(language),
					consumePendingMenuCommand: async (sender) =>
						this.consumePendingMenuCommand(sender),
					getLaunchAtLogin: async () => {
						try {
							return loginItem.state();
						} catch (error) {
							console.warn("desktop.login_item_state_failed", { error });
							return { supported: false, enabled: false };
						}
					},
					setLaunchAtLogin: async (enabled) => {
						if (this.disposed)
							throw new Error("Desktop application is shutting down.");
						try {
							loginItem.setEnabled(enabled);
						} catch (error) {
							console.warn("desktop.login_item_save_failed", { error });
							throw error;
						}
					},
					getPreferences: async () => this.preferences.values,
					setPreference: async (key, enabled) =>
						this.setPreference(key, enabled),
					setVideoPlaying: async (sender, playing) => {
						if (typeof playing !== "boolean")
							throw new Error("Expected a video playback state.");
						this.playbackPower.get(sender)?.setPlaying(playing);
					},
					setWindowControlsColors: async (sender, color, symbolColor) => {
						if (process.platform === "darwin") return;
						const hexColor = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
						if (
							typeof color !== "string" ||
							typeof symbolColor !== "string" ||
							!hexColor.test(color) ||
							!hexColor.test(symbolColor)
						)
							throw new Error("Expected hex colors for the window controls.");
						BrowserWindow.fromWebContents(sender)?.setTitleBarOverlay({
							color,
							symbolColor,
						});
					},
					getServerConnection: async () => this.connection.info(),
					useLocalBackend: () => this.connection.useLocalBackend(),
					signIn: (origin, password) =>
						this.connection.signIn(origin, password),
					clearDeviceToken: (origin) =>
						this.connection.clearDeviceToken(origin),
					copyText: async (text) => {
						if (typeof text !== "string")
							throw new Error("Expected clipboard text.");
						clipboard.writeText(text);
					},
					chooseDirectory: (sender) => {
						if (this.connection.info().kind !== "local")
							throw new Error(
								"Directory selection requires the local backend.",
							);
						return chooseResourceDirectory(
							BrowserWindow.fromWebContents(sender),
						);
					},
					openExternal,
					downloadFile: async (sender, url, filename, id) => {
						const taskKey = `download:${randomUUID()}`;
						return downloadMedia(
							sender,
							this.connection.info().origin,
							url,
							filename,
							id,
							(percent) => {
								if (percent === undefined)
									this.taskbarProgress.clearTask(taskKey);
								else
									this.taskbarProgress.setTask(
										taskKey,
										percent === null ? null : percent / 100,
									);
							},
						);
					},
					revealDownload,
					listExternalPlayers: () => externalPlayers.list(),
					addExternalPlayer: (draft) => externalPlayers.add(draft),
					removeExternalPlayer: (id) => externalPlayers.remove(id),
					choosePlayerExecutable: (sender) =>
						externalPlayers.chooseExecutable(
							BrowserWindow.fromWebContents(sender),
						),
					launchExternalPlayer: (sender, id, mediaUrl, mimeType) =>
						externalPlayers.launch(
							BrowserWindow.fromWebContents(sender),
							id,
							mediaUrl,
							mimeType,
						),
				},
				this.windows,
			),
		);
		this.cleanup.push(
			registerRendererProtocol(
				() => this.connection.info().origin,
				() => this.offlineCache?.origin,
			),
		);
		this.listenForPowerEvents();
		const preferences = this.preferences.values;
		const hiddenLaunchRequested =
			options.launchedAtLogin && preferences.startHiddenAtLogin;
		if (shouldShowTray(preferences) || hiddenLaunchRequested) {
			try {
				this.tray.show();
			} catch {
				// Tray creation logs the failure. Keep the window available as an exit path.
			}
		}
		const startHidden = hiddenLaunchRequested && this.tray.visible;
		if (options.launchedAtLogin)
			console.info("desktop.launched_at_login", { hidden: startHidden });
		await this.createWindow({ startHidden });
		app.on("activate", this.onActivate);
		this.cleanup.push(() => app.off("activate", this.onActivate));
	}

	dispose(): void {
		this.disposed = true;
		this.connection.dispose();
		for (const power of this.playbackPower.values()) power.setPlaying(false);
		this.playbackPower.clear();
		for (const cleanup of this.cleanup.splice(0).reverse()) cleanup();
	}

	showWindow(): void {
		if (this.disposed) return;
		const contents = this.windows.values().next().value;
		const window = contents && BrowserWindow.fromWebContents(contents);
		if (window) {
			if (window.isMinimized()) window.restore();
			const mode = this.hiddenWindowMode;
			this.hiddenWindowMode = undefined;
			if (mode?.maximized) window.maximize();
			if (mode?.fullscreen) window.setFullScreen(true);
			window.show();
			window.focus();
			return;
		}
		if (this.openingWindow) return;
		this.openingWindow = true;
		void this.createWindow()
			.catch(this.onFailure)
			.finally(() => {
				this.openingWindow = false;
			});
	}

	private readonly onActivate = () => {
		this.showWindow();
	};

	private setPreference(key: unknown, enabled: unknown): void {
		const tray = this.tray;
		if (this.disposed || !tray)
			throw new Error("Desktop application is unavailable.");
		if (!isDesktopPreference(key) || typeof enabled !== "boolean")
			throw new Error("Invalid desktop preference.");

		if (key === "startHiddenAtLogin") {
			this.preferences.set(key, enabled);
			return;
		}

		const showTray = shouldShowTray({
			...this.preferences.values,
			[key]: enabled,
		});
		const wasVisible = tray.visible;
		if (enabled) tray.show();
		try {
			this.preferences.set(key, enabled);
		} catch (error) {
			if (!wasVisible) tray.dispose();
			throw error;
		}
		if (!showTray) tray.dispose();
	}

	private listenForPowerEvents(): void {
		const suspend = () => this.dispatchPowerEvent("suspend");
		const lock = () => this.dispatchPowerEvent("lock-screen");
		const resume = () => this.dispatchPowerEvent("resume");
		powerMonitor.on("suspend", suspend);
		powerMonitor.on("lock-screen", lock);
		powerMonitor.on("resume", resume);
		this.cleanup.push(() => {
			powerMonitor.off("suspend", suspend);
			powerMonitor.off("lock-screen", lock);
			powerMonitor.off("resume", resume);
		});
	}

	private dispatchPowerEvent(event: DesktopPowerEvent): void {
		console.debug("desktop.power_event", { event });
		if (event === "resume") this.reviewBadgeMonitor?.refresh();
		for (const contents of this.windows) {
			if (
				!contents.isDestroyed() &&
				contents.mainFrame?.origin === desktopOrigin
			)
				contents.send("desktop:power-event", event);
		}
	}

	private cache() {
		if (!this.offlineCache) throw new Error("Offline cache is unavailable.");
		return this.offlineCache;
	}

	private async initializeCache() {
		const directory = join(app.getPath("userData"), "offline-cache");
		let cache: DesktopOfflineCache | undefined;
		try {
			await mkdir(directory, { recursive: true, mode: 0o700 });
			cache = new DesktopOfflineCache(
				directory,
				new OfflineCacheStore(join(directory, "index.sqlite")),
				session.fromPartition("offline-cache-downloads"),
				() => this.connection.currentAuth(),
				(entry, id) => {
					this.taskbarProgress.setOfflineCacheEntry(id, entry);
					for (const window of this.windows)
						if (!window.isDestroyed())
							window.send("desktop:cache:changed", entry, id);
				},
			);
			await cache.initialize();
			this.offlineCache = cache;
			this.cleanup.push(() => cache?.dispose());
		} catch (error) {
			cache?.dispose();
			console.warn("desktop.cache_initialization_failed", {
				reason: cacheFailure(error),
			});
		}
	}

	private watchReviewMutations(origin: string) {
		this.detachReviewWatcher?.();
		session.defaultSession.webRequest.onCompleted(
			{ urls: [`${origin}/api/catalog/*`] },
			(details) => {
				if (
					details.method !== "POST" ||
					details.statusCode < 200 ||
					details.statusCode >= 300 ||
					!details.webContents ||
					!this.windows.has(details.webContents)
				)
					return;
				const parsed = URL.parse(details.url);
				if (parsed?.origin === origin && isReviewMutationPath(parsed.pathname))
					this.reviewBadgeMonitor?.refresh();
			},
		);
		this.detachReviewWatcher = () =>
			session.defaultSession.webRequest.onCompleted(null);
	}

	private async createWindow({ startHidden = false } = {}) {
		const windowState = new WindowStateStore(app.getPath("userData"));
		const savedState = windowState.read();
		const initialDark = nativeTheme.shouldUseDarkColors;
		const window = new BrowserWindow({
			...windowState.windowOptions(savedState),
			show: !startHidden,
			backgroundColor: initialDark ? "#0e0e10" : "#f5f5f7",
			titleBarStyle: "hidden",
			titleBarOverlay: {
				color: "#00000000",
				height: titleBarHeight,
			},
			...(process.platform === "linux"
				? {
						icon: iconPath(),
					}
				: {}),
			webPreferences: {
				preload,
				contextIsolation: true,
				nodeIntegration: false,
				sandbox: true,
			},
		});
		windowState.manage(window, savedState, { applyMode: !startHidden });
		if (process.platform === "win32")
			window.once("session-end", () => {
				console.info("desktop.session_end");
				app.quit();
			});
		if (startHidden && savedState)
			this.hiddenWindowMode = {
				maximized: savedState.maximized,
				fullscreen: savedState.fullscreen,
			};
		window.on("close", (event) => {
			if (this.disposed || !this.keepRunningInBackground) return;
			event.preventDefault();
			window.hide();
			console.debug("desktop.window_hidden_for_background");
		});
		if (process.platform !== "darwin") window.removeMenu();
		const contents = window.webContents;
		this.windows.add(contents);
		const power = new PlaybackPower(powerSaveBlocker, startHidden);
		this.playbackPower.set(contents, power);
		this.taskbarProgress.attach(window);
		window.on("hide", () => power.setHidden(true));
		// macOS can focus a reopened window without emitting another show event.
		window.on("focus", () => power.setHidden(false));
		if (startHidden) {
			window.once("show", () => {
				if (!shouldShowTray(this.preferences.values)) this.tray?.dispose();
			});
		}
		window.on("show", () => {
			power.setHidden(false);
			this.taskbarProgress.refresh(window);
			this.reviewBadgeMonitor?.refresh();
		});
		contents.on("did-navigate", () => power.setPlaying(false));
		contents.on("render-process-gone", () => power.setPlaying(false));
		contents.once("destroyed", () => {
			power.setPlaying(false);
			this.playbackPower.delete(contents);
			this.taskbarProgress.detach(window);
			this.offlineCache?.closeWindow(contents);
			this.readyMenuWindows.delete(contents);
			this.windows.delete(contents);
			this.hiddenWindowMode = undefined;
		});
		contents.on("did-start-navigation", ({ isSameDocument, isMainFrame }) => {
			if (isMainFrame && !isSameDocument) {
				this.offlineCache?.closeWindow(contents);
				this.readyMenuWindows.delete(contents);
			}
		});
		contents.on("will-navigate", (event, url) => {
			// Session changes reload the same local document with a new hash route.
			if (url.split("#", 1)[0] !== rendererUrl) event.preventDefault();
		});
		contents.setWindowOpenHandler(() => ({ action: "deny" }));
		try {
			await window.loadURL(rendererUrl);
		} catch (error) {
			if (!window.isDestroyed()) window.destroy();
			throw error;
		}
		console.info("desktop.window_opened", {
			hidden: startHidden,
			initialColorScheme: initialDark ? "dark" : "light",
			titleBar: "overlay",
			titleBarHeight,
		});
	}

	private setLanguage(language: unknown): void {
		if (
			typeof language !== "string" ||
			language.trim().length === 0 ||
			language.length > 32
		)
			throw new Error("Expected a language code.");
		this.desktopLanguage = language.trim();
		this.menu?.setLanguage(this.desktopLanguage);
		this.dockMenu?.setLanguage(this.desktopLanguage);
		this.tray?.setLanguage(this.desktopLanguage);
	}

	private dispatchMenuCommand(command: DesktopMenuCommand): void {
		if (this.disposed) return;
		if (command.kind === "history") {
			const contents = this.windows.values().next().value;
			if (
				!contents ||
				contents.isDestroyed() ||
				!this.readyMenuWindows.has(contents)
			)
				return;
			contents.send("desktop:menu:command", command);
			console.debug("desktop.menu_command_dispatched", {
				kind: command.kind,
				direction: command.direction,
			});
			return;
		}
		this.showWindow();
		const contents = this.windows.values().next().value;
		if (
			contents &&
			!contents.isDestroyed() &&
			this.readyMenuWindows.has(contents)
		) {
			contents.send("desktop:menu:command", command);
			console.debug("desktop.menu_command_dispatched", { kind: command.kind });
			return;
		}
		this.pendingMenuCommand = command;
		console.debug("desktop.menu_command_queued", { kind: command.kind });
	}

	private consumePendingMenuCommand(
		sender: WebContents,
	): DesktopMenuCommand | null {
		this.readyMenuWindows.add(sender);
		const command = this.pendingMenuCommand ?? null;
		this.pendingMenuCommand = undefined;
		if (command)
			console.debug("desktop.menu_command_consumed", { kind: command.kind });
		return command;
	}
}

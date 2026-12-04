import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { desktopOrigin } from "@anishelf/contracts/defaults";
import {
	app,
	BrowserWindow,
	clipboard,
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
	ServerSignInResult,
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
import {
	attachDeviceCredentials,
	signInDevice,
} from "./server/device-authentication.js";
import { isDeviceToken, openDeviceTokenStore } from "./server/device-tokens.js";
import { parseServerOrigin } from "./server-address.js";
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

type DeviceTokenStore = Awaited<ReturnType<typeof openDeviceTokenStore>>;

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

type ConnectedServer =
	| { kind: "external"; origin: string; tokens: DeviceTokenStore }
	| { kind: "local"; origin: string; deviceToken: string };

function connectLocalBackend(backend: { origin: string; deviceToken: string }) {
	const address = URL.parse(backend.origin);
	if (
		address?.protocol !== "http:" ||
		address.hostname !== "127.0.0.1" ||
		!address.port ||
		address.origin !== backend.origin ||
		!isDeviceToken(backend.deviceToken)
	)
		throw new Error("Invalid local backend connection.");
	return {
		kind: "local",
		origin: backend.origin,
		deviceToken: backend.deviceToken,
	} as const;
}

function logLocalShutdownFailure(error: unknown) {
	console.warn("desktop.backend_shutdown_failed", { error });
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
	private switching = false;
	private disposed = false;
	private hiddenWindowMode:
		| { maximized: boolean; fullscreen: boolean }
		| undefined;
	private server!: ConnectedServer;
	private readonly tokenStores = new Map<string, DeviceTokenStore>();
	private detachCredentials?: () => void;
	private detachReviewWatcher?: () => void;

	constructor(
		private readonly onFailure: (error: unknown) => void,
		private readonly startLocalBackend: () => Promise<{
			origin: string;
			deviceToken: string;
		}>,
		private readonly stopLocalBackend: () => Promise<void>,
	) {}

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
		const server =
			typeof connection === "string"
				? await this.openExternalServer(connection)
				: connectLocalBackend(connection);
		this.activateServer(server);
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
			server: () => this.currentServerAuth(),
			fetch: (url, init) => net.fetch(url, init),
			onCountChange: (count) => {
				this.badge?.setCount(count);
				this.tray?.setPendingReviewCount(count);
				this.dockMenu?.setPendingReviewCount(count);
			},
		});
		this.cleanup.push(() => this.reviewBadgeMonitor?.dispose());
		this.reviewBadgeMonitor.start();
		this.cleanup.push(() => this.detachCredentials?.());
		this.cleanup.push(() => this.detachReviewWatcher?.());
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
						const hexColor = /^#[0-9a-f]{6}$/i;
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
					getServerConnection: async () => ({
						kind: this.server.kind,
						origin: this.server.origin,
					}),
					useLocalBackend: () => this.useLocalBackend(),
					signIn: (origin, password) => this.signIn(origin, password),
					clearDeviceToken: async (origin) => {
						const server = this.server;
						if (server.kind === "external" && origin === server.origin) {
							await server.tokens.set(null);
							this.reviewBadgeMonitor?.resetForServer();
						}
					},
					copyText: async (text) => {
						if (typeof text !== "string")
							throw new Error("Expected clipboard text.");
						clipboard.writeText(text);
					},
					chooseDirectory: (sender) => {
						if (this.server.kind !== "local")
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
							this.server.origin,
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
				() => this.server.origin,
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

	private currentServerAuth() {
		const server = this.server;
		return {
			key: server.kind === "local" ? "local" : server.origin,
			origin: server.origin,
			authorization: () => {
				if (server !== this.server) return undefined;
				return server.kind === "local"
					? `Bearer ${server.deviceToken}`
					: server.tokens.authorization();
			},
		};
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
				() => this.currentServerAuth(),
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

	private async openExternalServer(origin: string) {
		let tokens = this.tokenStores.get(origin);
		if (!tokens) {
			tokens = await openDeviceTokenStore(origin, app.getPath("userData"));
			this.tokenStores.set(origin, tokens);
		}
		return { kind: "external", origin, tokens } as const;
	}

	private activateServer(server: ConnectedServer) {
		this.detachCredentials?.();
		this.detachCredentials = attachDeviceCredentials(
			session.defaultSession,
			server.origin,
			() =>
				server.kind === "local"
					? `Bearer ${server.deviceToken}`
					: server.tokens.authorization(),
			this.windows,
		);
		this.detachReviewWatcher?.();
		session.defaultSession.webRequest.onCompleted(
			{ urls: [`${server.origin}/api/catalog/*`] },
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
				if (
					parsed?.origin === server.origin &&
					isReviewMutationPath(parsed.pathname)
				)
					this.reviewBadgeMonitor?.refresh();
			},
		);
		this.detachReviewWatcher = () =>
			session.defaultSession.webRequest.onCompleted(null);
		this.server = server;
		this.reviewBadgeMonitor?.resetForServer();
		console.info("desktop.server_configured", { origin: server.origin });
	}

	private async signIn(
		target: unknown,
		password: unknown,
	): Promise<ServerSignInResult> {
		if (this.switching || this.disposed) return { status: "busy" };
		const origin = parseServerOrigin(target);
		if (!origin) return { status: "invalidAddress" };
		if (this.server.kind === "local" && origin === this.server.origin)
			return { status: "rejected", httpStatus: 403 };
		this.switching = true;
		try {
			const health = await checkServerConnection(origin);
			if (health !== "ok") return { status: health };

			const login = await signInDevice(origin, password);
			if ("status" in login) {
				if (login.status === 0) return { status: "unreachable" };
				return { status: "rejected", httpStatus: login.status };
			}

			const server =
				this.server.kind === "external" && origin === this.server.origin
					? this.server
					: await this.openExternalServer(origin);
			await server.tokens.set(login.token);
			if (this.disposed) return { status: "busy" };
			await writeServerOrigin(app.getPath("userData"), origin);
			if (this.disposed) return { status: "busy" };
			const leavingLocal = this.server.kind === "local";
			if (server !== this.server) this.activateServer(server);
			else this.reviewBadgeMonitor?.resetForServer();
			if (leavingLocal)
				await this.stopLocalBackend().catch(logLocalShutdownFailure);
			console.info("desktop.device_signed_in", { origin });
			return { status: "ok", origin };
		} catch {
			console.error("desktop.server_sign_in_failed");
			return { status: "saveFailed" };
		} finally {
			this.switching = false;
		}
	}

	private async useLocalBackend(): Promise<ServerSignInResult> {
		if (this.switching || this.disposed) return { status: "busy" };
		if (this.server.kind === "local")
			return { status: "ok", origin: this.server.origin };

		this.switching = true;
		try {
			let server: ReturnType<typeof connectLocalBackend>;
			try {
				server = connectLocalBackend(await this.startLocalBackend());
			} catch (error) {
				console.warn("desktop.local_backend_start_failed", { error });
				await this.stopLocalBackend().catch(logLocalShutdownFailure);
				return { status: "localStartFailed" };
			}
			try {
				if (this.disposed) return { status: "busy" };
				await writeServerOrigin(app.getPath("userData"), null);
			} catch (error) {
				console.warn("desktop.local_backend_save_failed", { error });
				await this.stopLocalBackend().catch(logLocalShutdownFailure);
				return { status: "saveFailed" };
			}
			if (this.disposed) return { status: "busy" };
			this.activateServer(server);
			return { status: "ok", origin: server.origin };
		} finally {
			this.switching = false;
		}
	}

	private async createWindow({ startHidden = false } = {}) {
		const windowState = new WindowStateStore(app.getPath("userData"));
		const savedState = windowState.read();
		const window = new BrowserWindow({
			...windowState.windowOptions(savedState),
			show: !startHidden,
			titleBarStyle: "hidden",
			titleBarOverlay: { height: titleBarHeight },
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

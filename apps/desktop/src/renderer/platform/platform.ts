import {
	browserPlatform,
	type ClientPlatform,
	createSystemMediaHost,
} from "@anishelf/client-ui/browser-platform";
import appIcon from "../../../assets/app-icon.png?inline";
import type { DesktopBridge } from "../../ipc/desktop.js";
import { createDesktopExternalPlayers } from "./external-players.js";
import { createVideoDownloads } from "./video-downloads.js";

export async function createDesktopPlatform(
	desktop: DesktopBridge,
	options: {
		canChooseDirectories?: boolean;
		cacheServer?: string;
		fetchResource(path: string, init: RequestInit): Promise<Response>;
	},
): Promise<ClientPlatform> {
	const externalPlayers = await createDesktopExternalPlayers(desktop);
	const media = navigator.mediaSession;
	const displayRequests = new Set<symbol>();
	function setVideoPlaying(playing: boolean) {
		void desktop.setVideoPlaying(playing).catch((error: unknown) => {
			console.warn("desktop.playback_power_update_failed", { playing, error });
		});
	}
	function requestDownload(url: string, filename: string) {
		return desktop.downloadFile(url, filename).catch(() => {
			console.warn("platform.download_failed");
		});
	}
	function onSystemResume(callback: () => void) {
		return desktop.onPowerEvent((event) => {
			if (event === "resume") callback();
		});
	}
	return {
		...browserPlatform,
		updates: { kind: "desktop", check: desktop.checkForUpdates },
		get device() {
			return browserPlatform.device;
		},
		externalPlayers,
		...(media &&
			typeof MediaMetadata === "function" && {
				systemMedia: createSystemMediaHost(media, {
					fetchResource: options.fetchResource,
					defaultArtwork: [
						{ src: appIcon, type: "image/png", sizes: "1024x1024" },
					],
				}),
			}),
		keepDisplayAwake() {
			const request = Symbol();
			displayRequests.add(request);
			if (displayRequests.size === 1) setVideoPlaying(true);
			return () => {
				if (displayRequests.delete(request) && displayRequests.size === 0)
					setVideoPlaying(false);
			};
		},
		onSystemPause(callback) {
			return desktop.onPowerEvent((event) => {
				if (event === "suspend" || event === "lock-screen") callback();
			});
		},
		onSystemResume,
		onPlaybackLifecycle(handlers) {
			const stopBrowser = browserPlatform.onPlaybackLifecycle(handlers);
			const stopPower = onSystemResume(handlers.onOnline);
			return () => {
				stopPower();
				stopBrowser();
			};
		},
		offlineCache: {
			host: desktop.offlineCache,
			server: options.cacheServer ?? "local",
		},
		videoDownloads: createVideoDownloads(desktop),
		copyText: (text) => desktop.copyText(text),
		...(options.canChooseDirectories
			? { chooseDirectory: () => desktop.chooseDirectory() }
			: {}),
		...(desktop.cancelMal ? { cancelMal: desktop.cancelMal } : {}),
		...(desktop.authorizeMal ? { authorizeMal: desktop.authorizeMal } : {}),
		openExternal(url) {
			void desktop.openExternal(url).catch(() => {
				console.warn("platform.external_link_failed");
			});
		},
		downloadFile(url, filename) {
			void requestDownload(url, filename);
		},
		downloadText(content, filename, mediaType) {
			const url = URL.createObjectURL(new Blob([content], { type: mediaType }));
			// Keep the blob available until Electron attaches it to the download item.
			void requestDownload(url, filename).finally(() =>
				URL.revokeObjectURL(url),
			);
		},
	};
}

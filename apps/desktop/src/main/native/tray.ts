import { join } from "node:path";
import {
	app,
	Menu,
	type MenuItemConstructorOptions,
	nativeImage,
	Tray,
} from "electron";
import { type DesktopLocale, resolveDesktopLocale } from "./locale.js";
import {
	buildQuickNavigationItems,
	normalizeBadgeCount,
} from "./quick-navigation.js";

export interface TrayMenuActions {
	showWindow(): void;
	navigate(path: string): void;
	quit(): void;
}

const trayCopyByLocale: Record<DesktopLocale, { open: string; quit: string }> =
	{
		en: {
			open: "Open Anishelf",
			quit: "Quit Anishelf",
		},
		"zh-CN": {
			open: "打开 Anishelf",
			quit: "退出 Anishelf",
		},
	};

/** Build the system tray context menu template for the current locale. */
export function buildTrayMenuTemplate(options: {
	locale: string;
	actions: TrayMenuActions;
	pendingReviewCount?: number;
}): MenuItemConstructorOptions[] {
	const locale = resolveDesktopLocale(options.locale);
	const copy = trayCopyByLocale[locale];
	const pendingReviewCount = options.pendingReviewCount ?? 0;

	return [
		{
			label: copy.open,
			click: () => options.actions.showWindow(),
		},
		{ type: "separator" },
		...buildQuickNavigationItems({
			locale,
			navigate: (path) => options.actions.navigate(path),
			pendingReviewCount,
		}),
		{ type: "separator" },
		{
			label: copy.quit,
			click: () => options.actions.quit(),
		},
	];
}

export class DesktopTray {
	private locale: DesktopLocale;
	private pendingReviewCount = 0;
	private tray: Tray | undefined;

	constructor(
		private readonly actions: TrayMenuActions,
		private readonly iconPath: string,
		initialLocale = app.getLocale(),
	) {
		this.locale = resolveDesktopLocale(initialLocale);
	}

	get visible(): boolean {
		return this.tray !== undefined;
	}

	setLanguage(language: string): void {
		const next = resolveDesktopLocale(language);
		if (next === this.locale) return;
		this.locale = next;
		if (!this.tray) return;
		this.tray.setContextMenu(this.buildContextMenu());
		console.debug("desktop.tray_language_updated", { locale: this.locale });
	}

	setPendingReviewCount(count: number): void {
		const next = normalizeBadgeCount(count);
		if (next === this.pendingReviewCount) return;
		this.pendingReviewCount = next;
		if (!this.tray) return;
		this.tray.setContextMenu(this.buildContextMenu());
		console.debug("desktop.tray_review_count_updated", { count: next });
	}

	show(): void {
		if (this.tray) return;
		try {
			this.tray = this.createTray();
		} catch (error) {
			console.warn("desktop.tray_show_failed", { error });
			throw error;
		}
	}

	dispose(): void {
		this.tray?.destroy();
		this.tray = undefined;
	}

	private createTray(): Tray {
		const appPath = app.getAppPath();
		let icon = nativeImage.createFromPath(this.iconPath);
		if (process.platform === "darwin")
			icon = nativeImage.createFromPath(
				join(appPath, "assets", "trayTemplate.png"),
			);
		if (process.platform === "win32")
			icon = nativeImage.createFromPath(join(appPath, "assets", "tray.ico"));
		if (icon.isEmpty())
			throw new Error("Desktop tray icon could not be loaded.");
		if (process.platform === "linux")
			icon = icon.resize({ width: 24, height: 24 });

		const tray = new Tray(icon);
		try {
			tray.setToolTip("Anishelf");
			tray.setContextMenu(this.buildContextMenu());
			tray.on("click", () => this.actions.showWindow());
			return tray;
		} catch (error) {
			tray.destroy();
			throw error;
		}
	}

	private buildContextMenu(): Menu {
		return Menu.buildFromTemplate(
			buildTrayMenuTemplate({
				locale: this.locale,
				actions: this.actions,
				pendingReviewCount: this.pendingReviewCount,
			}),
		);
	}
}

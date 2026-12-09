import { randomUUID } from "node:crypto";
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DesktopPreferences } from "../ipc/desktop.js";

export function isDesktopPreference(
	key: unknown,
): key is keyof DesktopPreferences {
	return (
		key === "showTrayIcon" ||
		key === "keepRunningInBackground" ||
		key === "startHiddenAtLogin"
	);
}

function isMissingFile(error: unknown): boolean {
	return error instanceof Error && "code" in error && error.code === "ENOENT";
}

function parsePreferences(value: unknown): DesktopPreferences {
	if (
		!value ||
		typeof value !== "object" ||
		!("showTrayIcon" in value) ||
		typeof value.showTrayIcon !== "boolean" ||
		!("keepRunningInBackground" in value) ||
		typeof value.keepRunningInBackground !== "boolean" ||
		!("startHiddenAtLogin" in value) ||
		typeof value.startHiddenAtLogin !== "boolean"
	)
		throw new Error("Invalid desktop preferences.");
	const { showTrayIcon, keepRunningInBackground, startHiddenAtLogin } = value;
	return { showTrayIcon, keepRunningInBackground, startHiddenAtLogin };
}

export class DesktopPreferenceStore {
	private readonly path: string;
	private preferences: DesktopPreferences;

	constructor(profile: string, platform: NodeJS.Platform) {
		this.path = join(profile, "desktop-preferences.json");
		this.preferences = this.restore(profile, platform);
	}

	get values(): Readonly<DesktopPreferences> {
		return this.preferences;
	}

	set(key: keyof DesktopPreferences, enabled: boolean): void {
		if (this.preferences[key] === enabled) return;
		const next = { ...this.preferences, [key]: enabled };
		try {
			this.write(next);
		} catch (error) {
			console.warn("desktop.preference_save_failed", { key, error });
			throw new Error("Could not save the desktop preference.");
		}
		this.preferences = next;
		console.info("desktop.preference_saved", { key, enabled });
	}

	private restore(
		profile: string,
		platform: NodeJS.Platform,
	): DesktopPreferences {
		const defaults = {
			showTrayIcon: false,
			keepRunningInBackground: platform === "darwin",
			startHiddenAtLogin: false,
		};
		try {
			return parsePreferences(JSON.parse(readFileSync(this.path, "utf8")));
		} catch (error) {
			if (!isMissingFile(error)) {
				console.warn("desktop.preferences_read_failed", { error });
				return defaults;
			}
		}

		// LEGACY_COMPAT(desktop-tray-json): Migrate legacy tray.json boolean file into preferences.json.
		let legacyTray: boolean;
		try {
			const value: unknown = JSON.parse(
				readFileSync(join(profile, "tray.json"), "utf8"),
			);
			if (typeof value !== "boolean")
				throw new Error("Invalid tray preference.");
			legacyTray = value;
		} catch (error) {
			if (!isMissingFile(error))
				console.warn("desktop.legacy_tray_read_failed", { error });
			return defaults;
		}

		const migrated = {
			showTrayIcon: legacyTray,
			keepRunningInBackground: legacyTray || defaults.keepRunningInBackground,
			startHiddenAtLogin: legacyTray,
		};
		try {
			this.write(migrated);
			console.info("desktop.preferences_migrated", migrated);
		} catch (error) {
			console.warn("desktop.preferences_migration_failed", { error });
		}
		return migrated;
	}

	private write(preferences: DesktopPreferences): void {
		const temporary = `${this.path}.${randomUUID()}.tmp`;
		try {
			writeFileSync(temporary, `${JSON.stringify(preferences)}\n`, {
				mode: 0o600,
				flag: "wx",
			});
			renameSync(temporary, this.path);
		} finally {
			try {
				rmSync(temporary, { force: true });
			} catch {
				console.warn("desktop.preferences_cleanup_failed");
			}
		}
	}
}

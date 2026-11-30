import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { DesktopPreferenceStore } from "../src/main/desktop-preferences.js";

let profile: string;

beforeEach(() => {
	profile = mkdtempSync(join(tmpdir(), "anishelf-desktop-preferences-"));
});

afterEach(() => {
	rmSync(profile, { recursive: true, force: true });
});

test.each([
	{ platform: "darwin", background: true },
	{ platform: "linux", background: false },
	{ platform: "win32", background: false },
] as const)(
	"preserves the default app lifecycle on $platform",
	({ platform, background }) => {
		const defaults = {
			showTrayIcon: false,
			keepRunningInBackground: background,
			startHiddenAtLogin: false,
		};
		expect(new DesktopPreferenceStore(profile, platform).values).toEqual(
			defaults,
		);

		writeFileSync(join(profile, "tray.json"), "false\n");
		expect(new DesktopPreferenceStore(profile, platform).values).toEqual(
			defaults,
		);
	},
);

test("migrates close-to-tray and preserves the manual tray preference", () => {
	const legacyPath = join(profile, "tray.json");
	writeFileSync(legacyPath, "true\n");
	const store = new DesktopPreferenceStore(profile, "linux");
	expect(store.values).toEqual({
		showTrayIcon: true,
		keepRunningInBackground: true,
		startHiddenAtLogin: true,
	});
	writeFileSync(legacyPath, "false\n");
	expect(new DesktopPreferenceStore(profile, "linux").values).toEqual(
		store.values,
	);

	store.set("showTrayIcon", false);
	store.set("startHiddenAtLogin", false);
	expect(new DesktopPreferenceStore(profile, "linux").values).toEqual({
		showTrayIcon: false,
		keepRunningInBackground: true,
		startHiddenAtLogin: false,
	});
});

test("a failed write preserves the current preference and removes the temporary file", () => {
	const store = new DesktopPreferenceStore(profile, "linux");
	mkdirSync(join(profile, "desktop-preferences.json"));

	expect(() => store.set("keepRunningInBackground", true)).toThrow(
		"Could not save the desktop preference.",
	);
	expect(store.values.keepRunningInBackground).toBe(false);
	expect(readdirSync(profile)).toEqual(["desktop-preferences.json"]);
});

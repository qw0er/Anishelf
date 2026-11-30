import { join } from "node:path";
import {
	_electron as electron,
	expect,
	type Page,
	test,
} from "@playwright/test";
import type { DesktopBridge } from "../apps/desktop/src/ipc/desktop.js";
import { repository } from "./fixtures.mts";

async function launchDesktop(profile: string) {
	const desktop = await electron.launch({
		args: [
			join(repository, "apps/desktop"),
			`--user-data-dir=${profile}`,
			"--lang=en-US",
		],
		env: { ...process.env, ANISHELF_DESKTOP_DEV: "0" },
	});
	let closed = false;
	desktop.once("close", () => {
		closed = true;
	});
	return {
		desktop,
		async close() {
			if (!closed) await desktop.close();
		},
	};
}

async function openDesktopSettings(page: Page) {
	await page.getByRole("link", { name: "Settings", exact: true }).click();
	await page.getByRole("link", { name: "Desktop", exact: true }).click();
}

function windowPreferences(page: Page) {
	return {
		tray: page.getByRole("checkbox", { name: "Show the tray icon" }),
		background: page.getByRole("checkbox", {
			name: "Keep running after closing the window",
		}),
	};
}

test("keeps the tray visible in background mode and can reopen or quit from it", async () => {
	const { desktop, close } = await launchDesktop(
		test.info().outputPath("profile"),
	);
	try {
		const page = await desktop.firstWindow();
		await openDesktopSettings(page);
		const { tray, background } = windowPreferences(page);
		if (await background.isChecked()) await background.click();
		await expect(background).not.toBeChecked();
		await expect(tray).not.toBeChecked();
		const trayMenu = await desktop.evaluateHandle(({ Tray }) => {
			const setContextMenu = Tray.prototype.setContextMenu;
			let currentTray: Electron.Tray;
			let currentMenu: Electron.Menu | null;
			Tray.prototype.setContextMenu = function (menu) {
				currentTray = this;
				currentMenu = menu;
				setContextMenu.call(this, menu);
			};
			return () => ({ tray: currentTray, menu: currentMenu });
		});
		const clickTrayItem = (label: string) =>
			trayMenu.evaluate((getCurrentTray, label) => {
				const { tray, menu } = getCurrentTray();
				const item = menu?.items.find((item) => item.label === label);
				if (!item || tray.isDestroyed())
					throw new Error(`Missing tray action: ${label}`);
				item.click();
			}, label);
		await background.click();
		await expect(background).toBeChecked();
		await expect(tray).toBeChecked();
		await expect(tray).toBeDisabled();

		await page
			.getByRole("link", { name: "Library", exact: true })
			.first()
			.click();
		await openDesktopSettings(page);
		await expect(background).toBeChecked();
		await expect(tray).toBeChecked();
		await expect(tray).toBeDisabled();
		await expect(
			page.getByRole("button", { name: "Quit Anishelf" }),
		).toHaveCount(0);
		const health = await page.evaluate(async () => {
			const { origin } = await (
				window as Window & { desktop: DesktopBridge }
			).desktop.getServerConnection();
			return `${origin}/api/health`;
		});
		const window = await desktop.browserWindow(page);
		await window.evaluate((nativeWindow) => nativeWindow.close());
		await expect
			.poll(() => window.evaluate((nativeWindow) => nativeWindow.isVisible()))
			.toBe(false);
		expect((await fetch(health)).ok).toBe(true);

		await clickTrayItem("Open Anishelf");
		await expect
			.poll(() => window.evaluate((nativeWindow) => nativeWindow.isVisible()))
			.toBe(true);

		await Promise.all([
			desktop.waitForEvent("close"),
			clickTrayItem("Quit Anishelf"),
		]);
		await expect
			.poll(() =>
				fetch(health).then(
					() => true,
					() => false,
				),
			)
			.toBe(false);
	} finally {
		await close();
	}
});

test("quits when closing the window with the tray enabled and background operation disabled", async () => {
	const { desktop, close } = await launchDesktop(
		test.info().outputPath("profile"),
	);
	try {
		const page = await desktop.firstWindow();
		await openDesktopSettings(page);
		const { tray, background } = windowPreferences(page);
		if (await background.isChecked()) await background.click();
		await tray.click();
		await expect(tray).toBeChecked();
		await background.click();
		await expect(background).toBeChecked();
		await expect(tray).toBeDisabled();
		await background.click();
		await expect(tray).toBeEnabled();
		await expect(tray).toBeChecked();
		await expect(background).not.toBeChecked();
		const window = await desktop.browserWindow(page);
		await Promise.all([
			desktop.waitForEvent("close"),
			window.evaluate((nativeWindow) => nativeWindow.close()),
		]);
	} finally {
		await close();
	}
});

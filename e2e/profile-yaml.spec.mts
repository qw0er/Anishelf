import { expect } from "@playwright/test";
import { test } from "./fixtures.mts";
import { signIn } from "./playback-helpers.mts";

test("completes YAML fields for both profile catalogs and applies an edited profile", async ({
	page,
	backend,
}) => {
	await signIn(page, "/settings", backend.password);
	await page.getByRole("link", { name: "Playback", exact: true }).click();
	const trigger = page.getByRole("button", { name: "Edit custom profiles" });
	await trigger.click();
	const editor = page.getByRole("textbox", { name: "YAML content" });
	const dialog = page.getByRole("dialog", { name: "transcode-profiles.yaml" });
	await expect(dialog.locator(".cm-lineNumbers")).toBeVisible();
	await expect(editor.locator(".cm-line span").first()).toHaveText("version");

	await editor.fill("version: 2\nprofiles:\n  - name: Copy\n    cont");
	await editor.press("Control+Space");
	await expect(dialog.getByRole("option", { name: /container/ })).toBeVisible();
	await editor.fill("version: 2\nprofiles:\n  - name: Copy\n    container: m");
	await editor.press("Control+Space");
	await expect(dialog.getByRole("option", { name: /matroska/ })).toBeVisible();
	await expect(
		editor.locator(".cm-lintRange-error").filter({ hasText: /^m$/ }),
	).toBeVisible();

	await editor.fill(
		[
			"# Retain this comment",
			"version: 2",
			"profiles:",
			"  - id: custom:copy",
			"    name: Custom Copy",
			"    description: Copy both streams.",
			"    container: matroska",
			"    video: { encoder: copy }",
			"    audio: { encoder: copy }",
		].join("\n"),
	);
	await dialog.getByRole("button", { name: "Save and apply" }).click();
	await expect(dialog).toBeHidden();
	await expect(page.getByRole("radio", { name: /Custom Copy/ })).toBeVisible();

	await page.getByRole("link", { name: "Downloads", exact: true }).click();
	await page.getByRole("heading", { name: "Subscription defaults" }).waitFor();
	await trigger.click({ timeout: 5_000 });
	const acquisition = page.getByRole("dialog", {
		name: "acquisition-profiles.yaml",
	});
	await editor.fill(
		[
			"version: 1",
			"profiles:",
			"  - name: HD",
			"    levels:",
			"      - name: 1080p",
			"        acce",
		].join("\n"),
	);
	await editor.press("Control+Space");
	await expect(
		acquisition.getByRole("option", { name: /acceptAfterMinutes/ }),
	).toBeVisible();
});

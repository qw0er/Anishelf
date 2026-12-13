import { expect } from "@playwright/test";
import { sampleName, test } from "./fixtures.mts";
import { signIn, startPlayback } from "./playback-helpers.mts";

test.use({ configured: false });

test("adds the first resource directory and plays a file after the automatic scan", async ({
	page,
	backend,
}) => {
	await signIn(page, "/settings", backend.password);
	await page
		.getByLabel("New resource directory path")
		.fill(backend.mediaDirectory);
	await page
		.getByRole("button", { name: "Add directory", exact: true })
		.click();
	await page
		.getByRole("button", { name: "Save directories", exact: true })
		.click();
	await expect(page).toHaveURL(/\/directories\/root$/);
	const original = page.getByRole("link", { name: sampleName, exact: true });
	await original.click({ button: "right" });
	await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
	const confirmation = page.getByRole("dialog", { name: "Delete" });
	await expect(confirmation.getByText(sampleName)).toBeVisible();
	await confirmation.getByRole("button", { name: "Cancel" }).click();
	await original.press("Shift+F10");
	await expect(page.getByRole("menuitem", { name: "Move" })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("menu")).toBeHidden();
	await expect(original).toBeFocused();
	await original.click();
	await startPlayback(page);
});

import type { DesktopBridge } from "../ipc/desktop.js";

// Keep the overlay transparent so window buttons blend with whichever surface sits beneath them.
const transparentWindowControlsBackground = "#00000000";

export function syncWindowControlsTheme(
	desktop: Pick<DesktopBridge, "setWindowControlsColors">,
): void {
	const root = document.documentElement;

	function applyTheme() {
		const style = getComputedStyle(root);
		const symbolColor = style.getPropertyValue("--foreground").trim();
		void desktop
			.setWindowControlsColors(transparentWindowControlsBackground, symbolColor)
			.then(() => {
				console.debug("desktop.window_controls_theme_synced", {
					color: transparentWindowControlsBackground,
					symbolColor,
				});
			})
			.catch((error: unknown) => {
				console.warn("desktop.window_controls_theme_failed", { error });
			});
	}

	// The shared theme toggle updates the root class.
	const observer = new MutationObserver(applyTheme);
	observer.observe(root, { attributes: true, attributeFilter: ["class"] });
	applyTheme();
}

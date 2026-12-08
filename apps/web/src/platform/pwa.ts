export interface PwaOptions {
	production?: boolean;
	serviceWorker?: ServiceWorkerContainer;
	reload?: () => void;
}

export function registerPwa({
	production = import.meta.env.PROD,
	serviceWorker = "serviceWorker" in navigator
		? navigator.serviceWorker
		: undefined,
	reload = () => window.location.reload(),
}: PwaOptions = {}): () => void {
	if (!production || !serviceWorker) return () => {};
	const container = serviceWorker;
	let disposed = false;
	let hadController = Boolean(container.controller);
	let reloading = false;
	let checkForUpdate: (() => void) | undefined;

	const onControllerChange = () => {
		if (!hadController) {
			hadController = true;
			console.info("Initial service worker activated.");
			return;
		}
		if (reloading) return;
		reloading = true;
		console.info("Updated service worker activated; reloading the page.");
		reload();
	};

	const onLoad = () => {
		container.register("/sw.js", { updateViaCache: "none" }).then(
			(registration) => {
				if (disposed) return;
				console.info("Service worker registered.");
				checkForUpdate = () => {
					if (disposed || document.visibilityState === "hidden") return;
					registration
						.update()
						.catch((error) =>
							console.warn("Service worker update check failed:", error),
						);
				};
				checkForUpdate();
				document.addEventListener("visibilitychange", checkForUpdate);
				window.addEventListener("pageshow", checkForUpdate);
				window.addEventListener("online", checkForUpdate);
			},
			(error) => console.error("Service worker registration failed:", error),
		);
	};

	container.addEventListener("controllerchange", onControllerChange);
	if (document.readyState === "complete") {
		onLoad();
	} else {
		window.addEventListener("load", onLoad, { once: true });
	}

	return () => {
		disposed = true;
		container.removeEventListener("controllerchange", onControllerChange);
		window.removeEventListener("load", onLoad);
		if (checkForUpdate) {
			document.removeEventListener("visibilitychange", checkForUpdate);
			window.removeEventListener("pageshow", checkForUpdate);
			window.removeEventListener("online", checkForUpdate);
		}
	};
}

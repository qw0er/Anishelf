// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from "vitest";
import { registerPwa } from "../src/platform/pwa.js";

function serviceWorkerFixture(controlled: boolean) {
	const listeners = new Map<string, () => void>();
	const registration = { update: vi.fn(async () => {}) };
	const container = {
		controller: controlled ? {} : null,
		addEventListener: vi.fn((type: string, listener: () => void) => {
			listeners.set(type, listener);
		}),
		removeEventListener: vi.fn(),
		register: vi.fn(async () => registration),
	};
	return {
		container: container as unknown as ServiceWorkerContainer,
		registration,
		listeners,
	};
}

let cleanup: (() => void) | undefined;

afterEach(() => {
	cleanup?.();
	cleanup = undefined;
	vi.restoreAllMocks();
	document.body.innerHTML = "";
});

function setReadyState(state: DocumentReadyState) {
	Object.defineProperty(document, "readyState", {
		configurable: true,
		value: state,
	});
}

test("does nothing outside production", () => {
	const { container } = serviceWorkerFixture(false);
	cleanup = registerPwa({ production: false, serviceWorker: container });
	window.dispatchEvent(new Event("load"));
	expect(container.register).not.toHaveBeenCalled();
});

test("reloads once when an updated service worker takes control", () => {
	const { container, listeners } = serviceWorkerFixture(true);
	const reload = vi.fn();
	cleanup = registerPwa({ production: true, serviceWorker: container, reload });
	listeners.get("controllerchange")?.();
	listeners.get("controllerchange")?.();
	expect(reload).toHaveBeenCalledOnce();
});

test("skips reload on initial activation and reloads on subsequent update", () => {
	const { container, listeners } = serviceWorkerFixture(false);
	const reload = vi.fn();
	cleanup = registerPwa({ production: true, serviceWorker: container, reload });
	listeners.get("controllerchange")?.();
	expect(reload).not.toHaveBeenCalled();
	listeners.get("controllerchange")?.();
	expect(reload).toHaveBeenCalledOnce();
});

test("registers immediately when document is already complete and checks updates on resume events", async () => {
	setReadyState("complete");
	const { container, registration } = serviceWorkerFixture(false);
	cleanup = registerPwa({ production: true, serviceWorker: container });
	await vi.waitFor(() =>
		expect(container.register).toHaveBeenCalledWith("/sw.js", {
			updateViaCache: "none",
		}),
	);
	await vi.waitFor(() => expect(registration.update).toHaveBeenCalledTimes(1));

	document.dispatchEvent(new Event("visibilitychange"));
	await vi.waitFor(() => expect(registration.update).toHaveBeenCalledTimes(2));

	window.dispatchEvent(new Event("pageshow"));
	await vi.waitFor(() => expect(registration.update).toHaveBeenCalledTimes(3));

	window.dispatchEvent(new Event("online"));
	await vi.waitFor(() => expect(registration.update).toHaveBeenCalledTimes(4));
});

test("waits for load event when document is still loading", async () => {
	setReadyState("loading");
	const { container } = serviceWorkerFixture(false);
	cleanup = registerPwa({ production: true, serviceWorker: container });
	expect(container.register).not.toHaveBeenCalled();
	window.dispatchEvent(new Event("load"));
	await vi.waitFor(() =>
		expect(container.register).toHaveBeenCalledWith("/sw.js", {
			updateViaCache: "none",
		}),
	);
	setReadyState("complete");
});

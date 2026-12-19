import { EventEmitter } from "node:events";
import type { WebContents } from "electron";
import { expect, test, vi } from "vitest";
import { authorizeMal } from "../src/main/native/mal.js";

const { opened } = vi.hoisted(() => ({ opened: vi.fn() }));
vi.mock("electron", () => ({ shell: { openExternal: opened } }));
test("MAL loopback accepts one matching callback and releases the listener", async () => {
	const sender = new EventEmitter() as WebContents;
	const callback = "http://127.0.0.1:38471/mal-callback.html";
	const url = new URL("https://myanimelist.net/v1/oauth2/authorize");
	url.search = new URLSearchParams({
		state: "expected",
		redirect_uri: callback,
	}).toString();
	const pending = authorizeMal(sender, url.href);
	try {
		await vi.waitFor(() => expect(opened).toHaveBeenCalledWith(url.href));
		expect((await fetch(`${callback}?state=wrong&code=test`)).status).toBe(400);
		const result = await fetch(`${callback}?state=expected&code=test`);
		expect(result.status).toBe(200);
		expect(await result.text()).not.toContain("code=test");
		expect(await pending).toBe("?state=expected&code=test");
		await expect(fetch(callback)).rejects.toThrow();
	} finally {
		sender.emit("destroyed");
		await pending.catch(() => undefined);
	}
});

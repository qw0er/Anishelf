import { createServer } from "node:http";
import type { WebContents } from "electron";
import { openExternal } from "./links.js";

const callback = "http://127.0.0.1:38471/mal-callback.html";
let active:
	| { sender: WebContents; state: string; stop: () => void }
	| undefined;
export async function cancelMal(sender: WebContents, state: string) {
	if (active?.sender === sender && active.state === state) active.stop();
}
export function authorizeMal(
	sender: WebContents,
	value: string,
): Promise<string> {
	const url = new URL(value);
	const state = url.searchParams.get("state");
	if (
		url.origin !== "https://myanimelist.net" ||
		url.pathname !== "/v1/oauth2/authorize" ||
		!state ||
		url.searchParams.get("redirect_uri") !== callback
	)
		throw new Error("Invalid authorization request.");
	active?.stop();
	return new Promise((resolve, reject) => {
		const server = createServer((request, response) => {
			const received = URL.parse(request.url ?? "/", callback);
			if (
				!received ||
				request.method !== "GET" ||
				request.headers.host !== "127.0.0.1:38471" ||
				received.origin !== new URL(callback).origin ||
				received.pathname !== "/mal-callback.html" ||
				received.searchParams.get("state") !== state
			) {
				response.writeHead(400).end();
				return;
			}
			response
				.writeHead(200, {
					"Content-Type": "text/plain",
					"Cache-Control": "no-store",
					"Referrer-Policy": "no-referrer",
					Connection: "close",
				})
				.end("Return to Anishelf. You can close this tab.");
			cleanup();
			resolve(received.search);
		});
		function cleanup() {
			clearTimeout(timer);
			sender.off("destroyed", stop);
			server.close();
			if (active?.stop === stop) active = undefined;
		}
		function stop() {
			cleanup();
			reject(new Error("MyAnimeList authorization stopped."));
		}
		active = { sender, state, stop };
		const timer = setTimeout(stop, 300000);
		sender.once("destroyed", stop);
		server.once("error", stop);
		server.listen(38471, "127.0.0.1", () => {
			void openExternal(value).catch(stop);
		});
	});
}

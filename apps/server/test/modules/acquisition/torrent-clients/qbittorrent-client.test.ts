import {
	createServer,
	type IncomingMessage,
	type ServerResponse,
} from "node:http";
import parseTorrent, { toTorrentFile } from "parse-torrent";
import pino from "pino";
import { getGlobalDispatcher, MockAgent, setGlobalDispatcher } from "undici";
import { afterEach, expect, test } from "vitest";
import { createQbittorrentClient } from "../../../../src/integrations/qbittorrent/create.js";
import type { QbittorrentOptions } from "../../../../src/integrations/qbittorrent/public.js";
import type { TorrentClient } from "../../../../src/modules/acquisition/public.js";

const hash = "0123456789abcdef0123456789abcdef01234567";
const addInput = {
	source: { magnet: `magnet:?xt=urn:btih:${hash}` },
	savePath: "/downloads",
	ownerKey: "1",
};
const torrent = {
	hash,
	name: "episode.mkv",
	state: "stalledDL",
	progress: 0.5,
	amount_left: 50,
	size: 100,
	dlspeed: 12,
	upspeed: 3,
	save_path: "/downloads",
	content_path: "/downloads/episode.mkv",
	category: "anishelf",
	tags: "anishelf-1, managed",
};
function defaultResponse(path: string): string {
	const bodies: Record<string, string> = {
		"/qbt/api/v2/auth/login": "Ok.",
		"/qbt/api/v2/app/version": "v5.0.5",
		"/qbt/api/v2/app/webapiVersion": "2.11.4",
		"/qbt/api/v2/app/defaultSavePath": "/downloads/",
		"/qbt/api/v2/app/preferences": JSON.stringify({
			temp_path_enabled: true,
			temp_path: "/incomplete",
		}),
		"/qbt/api/v2/torrents/info": JSON.stringify([torrent]),
		"/qbt/api/v2/torrents/files": JSON.stringify([
			{
				index: 0,
				name: "episode.mkv",
				size: 100,
				progress: 1,
				priority: 1,
			},
		]),
		"/qbt/api/v2/torrents/add": "Ok.",
	};
	const body = bodies[path.split("?")[0] ?? ""];
	if (body === undefined) throw new Error(`Unexpected SDK request: ${path}`);
	return body;
}

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
	for (const close of cleanup.splice(0).reverse()) await close();
});
type Request = {
	path: string;
	body: string;
	headers: IncomingMessage["headers"];
	form?: FormData;
};
type Handler = (
	request: Request,
	response: ServerResponse,
) => boolean | undefined;
async function networkFixture(
	handler: Handler = () => false,
	options: Partial<QbittorrentOptions> = {},
) {
	const requests: Request[] = [];
	const logs: string[] = [];
	const server = createServer(async (req, res) => {
		let body = "";
		for await (const chunk of req) body += chunk;
		const request = { path: req.url ?? "", body, headers: req.headers };
		requests.push(request);
		if (handler(request, res) !== false) return;
		if (request.path.endsWith("/auth/login"))
			res.setHeader("set-cookie", "SID=session-secret; HttpOnly; Path=/");
		res.end(defaultResponse(request.path));
	});
	await new Promise<void>((resolve, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", () => resolve());
	});
	cleanup.push(async () => {
		server.closeAllConnections();
		await new Promise<void>((resolve) => server.close(() => resolve()));
	});
	const address = server.address();
	if (!address || typeof address === "string")
		throw new Error("Missing fixture address.");
	const url = `http://127.0.0.1:${address.port}/qbt/`;
	const client: TorrentClient = createQbittorrentClient({
		url,
		username: "user-secret",
		password: "password-secret",
		logger: pino({ level: "debug" }, { write: (line) => logs.push(line) }),
		...options,
	});
	cleanup.push(() => client.close());
	return { client, requests, logs, url };
}

// Response mapping and request serialization do not require a listening server.
// The real SDK still builds requests, including cookies and multipart fields.
async function fixture(
	handler: (
		request: Request,
	) => false | { body: string; statusCode?: number } = () => false,
	options: Partial<QbittorrentOptions> = {},
) {
	const requests: Request[] = [];
	const logs: string[] = [];
	const previous = getGlobalDispatcher();
	const agent = new MockAgent();
	agent.disableNetConnect();
	setGlobalDispatcher(agent);
	cleanup.push(async () => {
		setGlobalDispatcher(previous);
		await agent.close();
	});
	const url = "http://qbittorrent.test/qbt/";
	agent
		.get("http://qbittorrent.test")
		.intercept({
			path: /./,
			method: /./,
		})
		.reply((options) => {
			const request: Request = {
				path: options.path,
				body: String(options.body ?? ""),
				...(options.body instanceof FormData ? { form: options.body } : {}),
				headers: Object.fromEntries(new Headers(options.headers)),
			};
			requests.push(request);
			const custom = handler(request);
			if (custom !== false)
				return {
					statusCode: custom.statusCode ?? 200,
					data: custom.body,
				};

			return {
				statusCode: 200,
				data: defaultResponse(request.path),
				responseOptions: request.path.endsWith("/auth/login")
					? {
							headers: { "set-cookie": "SID=session-secret; HttpOnly; Path=/" },
						}
					: {},
			};
		})
		.persist();
	const client = createQbittorrentClient({
		url,
		username: "user-secret",
		password: "password-secret",
		logger: pino({ level: "debug" }, { write: (line) => logs.push(line) }),
		...options,
	});
	cleanup.push(() => client.close());
	return { client, requests, logs, url };
}

test.each(["2.11.9", "2.13.0"])(
	"SDK metadata endpoints return matching manifests and wait for a magnet (%s)",
	async (version) => {
		const response = {
			hash,
			infohash_v1: hash,
			infohash_v2: "",
			info: {
				length: 109,
				files: [
					{ path: "Season 1/03.mkv", length: 100 },
					{ path: "Season 1/03.zh.ass", length: 9 },
				],
			},
			trackers: [{ url: "https://tracker.test/private-passkey", tier: 0 }],
		};
		let polls = 0;
		const { client, requests, logs } = await fixture(({ path }) => {
			if (path.endsWith("/app/webapiVersion")) return { body: version };
			if (path.endsWith("/torrents/parseMetadata"))
				return {
					body: JSON.stringify(
						version === "2.11.9"
							? { "metadata.torrent": response }
							: [response],
					),
				};
			if (path.endsWith("/torrents/fetchMetadata"))
				return ++polls === 1
					? {
							body: JSON.stringify({ hash, infohash_v1: hash }),
							statusCode: 202,
						}
					: { body: JSON.stringify(response) };
			return false;
		});
		const [upload, magnet] = await Promise.all([
			client.inspectMetadata?.({
				source: { torrent: Uint8Array.of(1, 2, 3) },
				expectedHash: hash,
			}),
			client.inspectMetadata?.({ source: addInput.source, expectedHash: hash }),
		]);
		expect(upload).toEqual(magnet);
		expect(upload).toEqual({
			hash,
			indexSource: "client",
			files: [
				{ index: 0, path: "Season 1/03.mkv", sizeBytes: 100 },
				{ index: 1, path: "Season 1/03.zh.ass", sizeBytes: 9 },
			],
		});
		expect(polls).toBe(2);
		expect(
			requests.filter(({ path }) => path.endsWith("/app/webapiVersion")),
		).toHaveLength(1);
		expect(
			requests
				.find(({ path }) => path.endsWith("/torrents/parseMetadata"))
				?.form?.get("file"),
		).toMatchObject({ name: "metadata.torrent", size: 3 });
		expect(requests.some(({ path }) => path.endsWith("/torrents/add"))).toBe(
			false,
		);
		expect(logs.join("")).not.toMatch(/private-passkey|magnet:/);
	},
);

test("older qBittorrent versions return unsupported without sending a metadata request", async () => {
	const { client, requests } = await fixture();
	const input = { source: addInput.source, expectedHash: hash };
	expect(await client.inspectMetadata?.(input)).toBeNull();
	expect(await client.inspectMetadata?.(input)).toBeNull();
	expect(
		requests.filter(({ path }) => path.endsWith("/app/webapiVersion")),
	).toHaveLength(1);
	expect(requests.some(({ path }) => path.endsWith("Metadata"))).toBe(false);
});

test("a mismatched hash cannot complete or keep polling a magnet metadata request", async () => {
	const { client, requests } = await fixture(({ path }) => {
		if (path.endsWith("/app/webapiVersion")) return { body: "2.11.9" };
		if (path.endsWith("/torrents/fetchMetadata"))
			return {
				body: JSON.stringify({ infohash_v1: "a".repeat(40) }),
				statusCode: 202,
			};
		return false;
	});
	await expect(
		client.inspectMetadata?.({ source: addInput.source, expectedHash: hash }),
	).rejects.toMatchObject({ code: "invalid-response", outcome: "read" });
	expect(
		requests.filter(({ path }) => path.endsWith("/torrents/fetchMetadata")),
	).toHaveLength(1);
});

test("SDK cookie login is shared by concurrent operations and preserves proxy prefix", async () => {
	const { client, requests } = await networkFixture();
	const [probe, tasks] = await Promise.all([client.probe(), client.tasks()]);
	expect(probe).toEqual({
		version: "v5.0.5",
		incompleteDirectory: "/incomplete",
	});
	expect(tasks[0]).toMatchObject({
		hash,
		remainingBytes: 50,
		downloadBytesPerSecond: 12,
		state: "stalled",
		ownerKey: "1",
	});
	expect(
		requests.filter((request) => request.path.endsWith("/auth/login")),
	).toHaveLength(1);
	expect(requests[0]?.body).toBe(
		"username=user-secret&password=password-secret",
	);
	for (const request of requests.slice(1)) {
		expect(request.headers.cookie).toBe("SID=session-secret");
	}
	// One real connection also verifies multipart wire encoding by the SDK.
	await client.add(addInput);
	const write = requests.find((request) =>
		request.path.endsWith("/torrents/add"),
	);
	expect(write?.body).toContain(`magnet:?xt=urn:btih:${hash}`);
	expect(write?.body).toContain('name="useAutoTMM"\r\n\r\nfalse');
});
test("lookup distinguishes absent task from a failed or invalid snapshot", async () => {
	const { client } = await fixture((request) => {
		if (!request.path.includes("/torrents/info")) return false;
		return { body: "[]" };
	});
	expect(await client.task(hash)).toBeNull();
	expect(await client.files(hash)).toEqual([
		{
			index: 0,
			path: "episode.mkv",
			sizeBytes: 100,
			progress: 1,
			priority: 1,
			selected: true,
		},
	]);
});
test("single lookup checks returned identity", async () => {
	const body = JSON.stringify([{ ...torrent, hash: "a".repeat(40) }]);
	const { client } = await fixture((request) => {
		if (!request.path.includes("/torrents/info")) return false;
		return { body };
	});
	await expect(client.task(hash)).rejects.toMatchObject({
		code: "invalid-response",
	});
});
test("magnet and torrent multipart fields preserve explicit placement and tags", async () => {
	const { client, requests } = await fixture();
	const common = {
		savePath: "/downloads/anime",
		ownerKey: "42",
		paused: true,
	};
	await client.add({
		...common,
		source: { magnet: `magnet:?xt=urn:btih:${hash}` },
	});
	await client.add({
		...common,
		source: { torrent: new TextEncoder().encode("torrent-fixture") },
	});
	const writes = requests.filter((request) =>
		request.path.endsWith("/torrents/add"),
	);
	expect(writes).toHaveLength(2);
	for (const request of writes) {
		expect(request.form?.get("savepath")).toBe("/downloads/anime");
		expect(request.form?.get("tags")).toBe("anishelf-42");
		expect(request.form?.get("category")).toBe("anishelf");
		expect(request.form?.get("stopped")).toBe("true");
		expect(request.form?.get("useAutoTMM")).toBe("false");
	}
	expect(writes[0]?.form?.get("urls")).toBe(`magnet:?xt=urn:btih:${hash}`);
	const upload = writes[1]?.form?.get("file");
	expect(upload).toBeInstanceOf(Blob);
	if (!(upload instanceof Blob)) throw new Error("Missing torrent upload.");
	expect(await upload.text()).toBe("torrent-fixture");
});
test("selective add references cached metadata and expansion sends only the new indices", async () => {
	const { client, requests } = await fixture((request) => {
		if (request.path.endsWith("/app/webapiVersion")) return { body: "2.11.9" };
		if (request.path.endsWith("/torrents/filePrio")) return { body: "" };
		return false;
	});
	expect(await client.probe()).toMatchObject({ selectiveFiles: true });
	const fileSelection = { hash, priorities: [0, 1, 1, 0, 0] } as const;
	const magnet = `magnet:?xt=urn:btih:${hash}&tr=https%3A%2F%2Ftracker.example`;
	await client.add({ ...addInput, source: { magnet }, fileSelection });
	const tracker = "https://tracker.example/announce";
	const torrent = new Uint8Array(
		toTorrentFile({
			infoHash: "",
			announce: [tracker],
			info: {
				name: Buffer.from("Video.mkv"),
				length: 100,
				"piece length": 16384,
				pieces: Buffer.alloc(20),
			},
		}),
	);
	const { infoHash: torrentHash } = await parseTorrent(torrent);
	await client.add({
		...addInput,
		source: { torrent },
		fileSelection: { ...fileSelection, hash: torrentHash },
	});
	const v2Hash = "f".repeat(64);
	await client.add({
		...addInput,
		source: { torrent },
		fileSelection: { ...fileSelection, hash: torrentHash, v2Hash },
	});
	await client.enableFiles?.(hash, [3, 4]);
	const writes = requests.filter(({ path }) => path.endsWith("/torrents/add"));
	expect(writes[0]?.form?.get("urls")).toBe(magnet);
	for (const [index, write] of writes.slice(1).entries()) {
		const params = new URL(String(write.form?.get("urls"))).searchParams;
		expect(params.get("tr")).toBe(tracker);
		expect(params.getAll("xt")).toEqual([
			`urn:btih:${torrentHash}`,
			...(index ? [`urn:btmh:1220${v2Hash}`] : []),
		]);
	}
	for (const { form } of writes) {
		expect(form?.get("file")).toBeNull();
		expect(form?.get("filePriorities")).toBe("0,1,1,0,0");
		expect(form?.get("contentLayout")).toBe("Original");
		expect(form?.get("tags")).toBe("anishelf-1");
	}
	const expansion = requests.find(({ path }) =>
		path.endsWith("/torrents/filePrio"),
	);
	expect(Object.fromEntries(new URLSearchParams(expansion?.body))).toEqual({
		hash,
		id: "3|4",
		priority: "1",
	});
});

test("server-rejected adds are distinct from unknown delivery and are never retried", async () => {
	const { client, requests } = await fixture((request) => {
		if (!request.path.endsWith("/torrents/add")) return false;
		return { body: "Fails." };
	});
	await expect(
		client.add({
			source: { magnet: `magnet:?xt=urn:btih:${hash}` },
			savePath: "/downloads",
			ownerKey: "1",
		}),
	).rejects.toMatchObject({ code: "rejected", outcome: "rejected" });
	expect(
		requests.filter((request) => request.path.endsWith("/torrents/add")),
	).toHaveLength(1);
});
test("lost mutation response is unknown and never automatically resent", async () => {
	const { client, requests } = await networkFixture((request, response) => {
		if (!request.path.endsWith("/torrents/add")) return false;
		response.destroy();
	});
	await expect(client.add(addInput)).rejects.toMatchObject({
		code: "unavailable",
		outcome: "unknown",
	});
	expect(
		requests.filter((request) => request.path.endsWith("/torrents/add")),
	).toHaveLength(1);
});
test("login refusal is sanitized and commands remain unsent", async () => {
	const { client, logs, requests } = await fixture((request) => {
		if (!request.path.endsWith("/auth/login")) return false;
		return { body: "Fails. password-secret" };
	});
	await expect(client.add(addInput)).rejects.toMatchObject({
		code: "unauthorized",
		outcome: "not-sent",
	});
	expect(requests).toHaveLength(1);
	expect(logs.join("")).not.toMatch(/user-secret|password-secret|SID|http:/);
});
test("expired session reauthenticates once after an explicit authentication rejection", async () => {
	let rejected = false;
	const { client, requests } = await fixture((request) => {
		if (request.path.includes("/torrents/info") && !rejected) {
			rejected = true;
			return { statusCode: 403, body: "" };
		}
		return false;
	});
	expect(await client.tasks()).toHaveLength(1);
	expect(
		requests.filter((request) => request.path.endsWith("/auth/login")),
	).toHaveLength(2);
});
test("older qBittorrent versions use the SDK compatibility handling", async () => {
	const { client, requests } = await fixture((request) => {
		if (!request.path.endsWith("/app/version")) return false;
		return { body: "v4.6.7" };
	});
	await expect(client.add(addInput)).resolves.toBeUndefined();
	expect(
		requests.some((request) => request.path.endsWith("/torrents/add")),
	).toBe(true);
});
test("SDK request timeout retains unknown mutation outcome", async () => {
	const { client } = await networkFixture(
		(request) => (request.path.endsWith("/torrents/add") ? undefined : false),
		{ timeoutMs: 150 },
	);
	await expect(client.add(addInput)).rejects.toMatchObject({
		code: "timeout",
		outcome: "unknown",
	});
});
test("cancellation waits for the SDK request; close drains it and blocks reuse", async () => {
	let seen = () => {};
	let respond = () => {};
	const { client, requests } = await networkFixture((request, response) => {
		if (!request.path.includes("/torrents/info")) return false;
		respond = () => response.end(JSON.stringify([torrent]));
		seen();
	});
	await client.probe();
	const controller = new AbortController();
	const received = new Promise<void>((resolve) => {
		seen = resolve;
	});
	const request = client.tasks(controller.signal);
	const assertion = expect(request).rejects.toMatchObject({
		code: "cancelled",
	});
	await received;
	controller.abort();
	const closing = client.close();
	await expect(client.tasks()).rejects.toMatchObject({ code: "cancelled" });
	respond();
	await assertion;
	await closing;
	expect(
		requests.filter((request) => request.path.includes("/torrents/info")),
	).toHaveLength(1);
});
test("cancelling an in-flight mutation keeps its result unknown without resending", async () => {
	let seen = () => {};
	let respond = () => {};
	const { client, requests } = await networkFixture((request, response) => {
		if (!request.path.endsWith("/torrents/add")) return false;
		respond = () => response.end();
		seen();
	});
	const controller = new AbortController();
	const received = new Promise<void>((resolve) => {
		seen = resolve;
	});
	const mutation = client.add(addInput, controller.signal);
	const assertion = expect(mutation).rejects.toMatchObject({
		code: "cancelled",
		outcome: "unknown",
	});
	await received;
	controller.abort();
	respond();
	await assertion;
	expect(
		requests.filter((request) => request.path.endsWith("/torrents/add")),
	).toHaveLength(1);
});
test("cancelling one login waiter does not cancel another operation or send its mutation", async () => {
	let seen = () => {};
	let respond = () => {};
	const { client, requests } = await networkFixture((request, response) => {
		if (!request.path.endsWith("/auth/login")) return false;
		respond = () => {
			response.setHeader("set-cookie", "SID=session-secret; Path=/");
			response.end("Ok.");
		};
		seen();
	});
	const controller = new AbortController();
	const received = new Promise<void>((resolve) => {
		seen = resolve;
	});
	const mutation = client.add(addInput, controller.signal);
	const assertion = expect(mutation).rejects.toMatchObject({
		code: "cancelled",
		outcome: "not-sent",
	});
	await received;
	const tasks = client.tasks();
	controller.abort();
	respond();
	await assertion;
	expect(await tasks).toHaveLength(1);
	expect(
		requests.filter((request) => request.path.endsWith("/auth/login")),
	).toHaveLength(1);
	expect(
		requests.some((request) => request.path.endsWith("/torrents/add")),
	).toBe(false);
});

test("SDK add completion leaves task acceptance to hash reconciliation", async () => {
	const { client, requests } = await fixture((request) => {
		if (!request.path.endsWith("/torrents/add")) return false;
		return { body: "<html>login page</html>" };
	});
	await expect(
		client.add({
			source: { torrent: new TextEncoder().encode("fixture") },
			savePath: "/downloads",
			ownerKey: "1",
		}),
	).resolves.toBeUndefined();
	expect(
		requests.filter((request) => request.path.endsWith("/torrents/add")),
	).toHaveLength(1);
});
test("server errors do not retry writes or become authoritative empty snapshots", async () => {
	const { client, requests } = await fixture((request) => {
		if (!request.path.includes("/torrents/")) return false;
		return { statusCode: 503, body: "password-secret" };
	});
	await expect(client.add(addInput)).rejects.toMatchObject({
		code: "unavailable",
		outcome: "unknown",
	});
	await expect(client.tasks()).rejects.toMatchObject({
		code: "unavailable",
		outcome: "read",
	});
	expect(
		requests.filter((request) => request.path.includes("/torrents/")),
	).toHaveLength(2);
});
test("pre-cancelled mutations never send even authentication requests", async () => {
	const { client, requests } = await fixture();
	await expect(client.add(addInput, AbortSignal.abort())).rejects.toMatchObject(
		{
			code: "cancelled",
			outcome: "not-sent",
		},
	);
	expect(requests).toHaveLength(0);
});

test.each([
	["forcedDL", "downloading"],
	["uploading", "seeding"],
	["stoppedDL", "paused"],
	["pausedUP", "paused"],
	["queuedUP", "queued"],
	["stalledUP", "stalled"],
	["checkingUP", "checking"],
	["checkingResumeData", "checking"],
	["allocating", "checking"],
	["moving", "moving"],
	["forcedMetaDL", "metadata"],
	["error", "error"],
	["missingFiles", "missing"],
])(
	"normalizes %s into the torrent contract state %s",
	async (state, expected) => {
		const { client } = await fixture((request) =>
			request.path.includes("/torrents/info")
				? { body: JSON.stringify([{ ...torrent, state }]) }
				: false,
		);
		expect((await client.task(hash))?.state).toBe(expected);
	},
);

test("unknown protocol states block import and log once without raw payloads", async () => {
	const { client, logs } = await fixture((request) =>
		request.path.includes("/torrents/info")
			? {
					body: JSON.stringify([
						{ ...torrent, state: "future-state-private-value" },
					]),
				}
			: false,
	);
	expect((await client.task(hash))?.state).toBe("unknown");
	expect((await client.task(hash))?.state).toBe("unknown");
	expect(
		logs.filter((line) => line.includes("qbittorrent.unknown_state")),
	).toHaveLength(1);
	expect(logs.join("")).not.toContain("future-state-private-value");
});

test.each([
	["anishelf", "anishelf-42, unrelated", "42"],
	["anishelf", "anishelf-42, anishelf-42", "42"],
	["other", "anishelf-42", null],
	["anishelf", "unrelated", null],
	["anishelf", "anishelf-", null],
	["anishelf", "anishelf-42, anishelf-43", null],
])(
	"verifies durable ownership for category %s and tags %s",
	async (category, tags, expected) => {
		const { client } = await fixture((request) =>
			request.path.includes("/torrents/info")
				? { body: JSON.stringify([{ ...torrent, category, tags }]) }
				: false,
		);
		expect((await client.task(hash))?.ownerKey).toBe(expected);
	},
);

test("disabled staging directories are reported as unavailable isolation", async () => {
	const { client } = await fixture((request) =>
		request.path.endsWith("/app/preferences")
			? {
					body: JSON.stringify({
						temp_path_enabled: false,
						temp_path: "/incomplete",
					}),
				}
			: false,
	);
	expect((await client.probe()).incompleteDirectory).toBeNull();
});

test("file priorities become selection flags at the adapter boundary", async () => {
	const { client } = await fixture((request) =>
		request.path.includes("/torrents/files")
			? {
					body: JSON.stringify(
						[0, 1, 6, 7].map((priority, index) => ({
							index,
							name: `file-${index}.mkv`,
							size: 100,
							progress: 1,
							priority,
						})),
					),
				}
			: false,
	);
	expect((await client.files(hash)).map((file) => file.selected)).toEqual([
		false,
		true,
		true,
		true,
	]);
});

test("consecutive identical read failures are throttled to a single warn until a read succeeds", async () => {
	let failReads = true;
	const { client, logs } = await fixture((request) => {
		if (failReads && request.path.includes("/torrents/info")) {
			return { statusCode: 500, body: "boom" };
		}
		return false;
	});
	const failedLevels = () =>
		logs
			.map((line) => JSON.parse(line) as { level: number; event?: string })
			.filter((record) => record.event === "qbittorrent.failed")
			.map((record) => record.level);

	await expect(client.tasks()).rejects.toThrow();
	await expect(client.tasks()).rejects.toThrow();
	expect(failedLevels()).toEqual([40, 20]);

	failReads = false;
	await client.tasks();

	failReads = true;
	await expect(client.tasks()).rejects.toThrow();
	expect(failedLevels()).toEqual([40, 20, 40]);
});

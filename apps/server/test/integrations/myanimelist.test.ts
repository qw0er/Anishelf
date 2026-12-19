import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { workKey } from "@anishelf/contracts/references";
import pino from "pino";
import { afterEach, expect, test, vi } from "vitest";
import { JikanProvider } from "../../src/integrations/myanimelist/metadata.js";
import {
	MalTracking,
	malTracking,
} from "../../src/integrations/myanimelist/tracking.js";
import { createTrackingAccounts } from "../../src/modules/tracking/create.js";
import type { TrackingConnection } from "../../src/modules/tracking/domain/model.js";
import { TrackingCredentialFiles } from "../../src/modules/tracking/infrastructure/credentials.js";

const signal = new AbortController().signal;
const ref = { provider: "mal", mediaType: "anime", id: "52991" } as const;
const grant = JSON.stringify({
	clientId: "test-app",
	verifier: "v".repeat(64),
	code: "one-use",
	redirectUri: "https://example.org/mal-callback.html",
});
const token = {
	access_token: "access",
	refresh_token: "refresh",
	expires_in: 1,
};
const status = {
	status: "watching",
	is_rewatching: false,
	num_episodes_watched: 2,
	updated_at: "2025-01-01T00:00:00Z",
};
function responses(...values: unknown[]) {
	const stub = vi.fn<typeof fetch>();
	for (const data of values)
		stub.mockResolvedValueOnce(
			data instanceof Response ? data : Response.json(data),
		);
	vi.stubGlobal("fetch", stub);
	return stub;
}
afterEach(() => {
	vi.unstubAllGlobals();
});
test("Jikan maps search hits into MAL identities without a credential", async () => {
	const fetcher = responses({
		data: [
			{
				mal_id: 52991,
				title: "Frieren",
				title_japanese: "葬送のフリーレン",
				episodes: 28,
				status: "Finished Airing",
			},
		],
		pagination: { has_next_page: false },
	});
	const provider = new JikanProvider(pino({ level: "silent" }));
	expect(
		provider.resolveReference("https://myanimelist.net/anime/52991/Frieren"),
	).toEqual(ref);
	const result = await provider.search("Frieren", 1, 20, signal);
	expect(result.data.items[0]).toMatchObject({
		reference: ref,
		episodeCount: 28,
		status: "FINISHED",
	});
	expect(fetcher.mock.calls[0]?.[1]?.headers).toBeUndefined();
	await provider.close();
});
test("Jikan rejects ambiguous episode numbering", async () => {
	responses({
		data: [{ mal_id: 1 }, { mal_id: 3 }],
		pagination: { has_next_page: false },
	});
	const provider = new JikanProvider(pino({ level: "silent" }));
	await expect(provider.episodes(ref, signal)).rejects.toMatchObject({
		failure: { code: "invalid-response" },
	});
	await provider.close();
});
test("OAuth preview, confirmation and concurrent renewal rotate the stored credential once", async () => {
	const dir = await mkdtemp(join(tmpdir(), "mal-account-"));
	const files = new TrackingCredentialFiles(dir);
	await files.initialize(null);
	let saved: TrackingConnection | undefined;
	const account = createTrackingAccounts({
		providers: [
			{ descriptor: malTracking, accountProvider: new MalTracking() },
		],
		credentials: files,
		store: {
			get: () => saved,
			save: (next) => {
				saved = next;
			},
		},
	});
	try {
		const fetcher = responses(
			token,
			{ id: 23, name: "Test" },
			{ access_token: "second", refresh_token: "rotated", expires_in: 3600 },
		);
		const preview = await account.preview("session", grant, "mal");
		expect(JSON.stringify(preview)).not.toContain("access");
		expect(String(fetcher.mock.calls[0]?.[1]?.body)).toContain(
			"grant_type=authorization_code",
		);
		await account.confirm("session", preview.candidateId, preview.generation);
		const [one, two] = await Promise.all([
			account.acquire(),
			account.acquire(),
		]);
		expect(one.credential).toEqual(two.credential);
		expect(JSON.parse(one.credential)).toMatchObject({
			access: "second",
			refresh: "rotated",
		});
		expect(fetcher).toHaveBeenCalledTimes(3);
		expect(String(fetcher.mock.calls[2]?.[1]?.body)).toContain(
			"refresh_token=refresh",
		);
		expect(await readdir(join(dir, "tracking-credentials"))).toHaveLength(1);
		expect((await account.acquire()).credential).toEqual(one.credential);
	} finally {
		await account.close();
		await rm(dir, { recursive: true, force: true });
	}
});
test("MAL invalid grant requires reconnect and does not expose token errors", async () => {
	responses(new Response("private", { status: 400 }));
	await expect(new MalTracking().exchange(grant, signal)).rejects.toMatchObject(
		{
			code: "TRACKING_AUTHORIZATION_REQUIRED",
			message: "Reconnect MyAnimeList.",
		},
	);
});
test("MAL reads cumulative progress, checks conflicts and only patches requested fields", async () => {
	const provider = new MalTracking();
	const fetcher = responses(
		token,
		{
			data: [{ node: { id: 52991, title: "Frieren" }, list_status: status }],
			paging: {},
		},
		{ id: 52991, my_list_status: status },
		{ ...status, num_episodes_watched: 3 },
		{ id: 52991, my_list_status: { ...status, num_episodes_watched: 5 } },
	);
	const lease = {
		credential: await provider.exchange(grant, signal),
		accountId: "mal:23",
		generation: "1",
		signal,
	};
	const [entry] = await provider.read(lease, signal);
	if (!entry) throw new Error("Missing entry");
	expect(entry).toMatchObject({
		mediaId: workKey(ref),
		status: "watching",
		progress: 2,
	});
	const update = () =>
		provider.save(lease, entry.mediaId, entry.id, { progress: 3 }, signal, {
			remote: entry,
		});
	expect(await update()).toMatchObject({ progress: 3 });
	expect(String(fetcher.mock.calls[3]?.[1]?.body)).toBe(
		"num_watched_episodes=3",
	);
	await expect(update()).rejects.toMatchObject({ code: "remote-changed" });
	expect(fetcher).toHaveBeenCalledTimes(5);
});

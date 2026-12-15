import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { workKey, workReference } from "@anishelf/contracts/references";
import { cloudTrackingCapabilities } from "@anishelf/contracts/tracking";
import pino from "pino";
import { afterEach, expect, test, vi } from "vitest";
import { ApplicationDatabase } from "../../../src/app/bootstrap/database.js";
import { createHttpApp } from "../../../src/app/bootstrap/http.js";
import { createTrackingImport } from "../../../src/app/workflows/tracking-import.js";
import type { ReviewItem } from "../../../src/modules/anime/anime-catalog/public.js";
import { AnimeLibraryQueries } from "../../../src/modules/anime/anime-library/application/library.js";
import { TrackingViewingCommands } from "../../../src/modules/tracking/application/viewing.js";
import { createTrackingModule } from "../../../src/modules/tracking/create.js";
import type { TrackingProviderDescriptor } from "../../../src/modules/tracking/domain/model.js";
import type { TrackingDesiredState } from "../../../src/modules/tracking/domain/operation.js";
import { viewingStatuses } from "../../../src/modules/tracking/domain/viewing.js";
import { registerTrackingListRoutes } from "../../../src/modules/tracking/http/lists.js";
import { registerTrackingRoutes } from "../../../src/modules/tracking/http/tracking.js";
import { registerTrackingUpdateRoutes } from "../../../src/modules/tracking/http/updates.js";
import type {
	TrackingListProvider,
	TrackingUpdateProvider,
} from "../../../src/modules/tracking/ports.js";
import {
	externalId,
	externalIdParts,
} from "../../../src/shared/external-reference.js";
import { fixtureIdentities } from "../../support/metadata-identities.js";

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
	for (const dispose of cleanup.splice(0).reverse()) await dispose();
});
const descriptor: TrackingProviderDescriptor = {
	key: "fixture",
	name: "Fixture Tracker",
	authorization: {
		kind: "credential",
		label: "Personal credential",
		url: null,
	},
	capabilities: {
		progress: "cumulative-episodes",
		...cloudTrackingCapabilities,
		maximumProgress: 1000,
		statuses: ["watching", "planned", "completed"],
	},
};
const reference = {
	provider: "fixture",
	mediaType: "anime" as const,
	id: "show/alpha:β",
};
const accountId = externalId("fixture", "user/alpha");
const mediaId = workKey(reference);

async function fixture(persistent = false, connect = true) {
	const directory = await mkdtemp(join(tmpdir(), "anishelf-provider-"));
	cleanup.push(() => rm(directory, { recursive: true, force: true }));
	const cacheDir = join(directory, "cache");
	await mkdir(cacheDir);
	let database = persistent
		? ApplicationDatabase.open(directory, undefined, undefined, cacheDir)
		: ApplicationDatabase.openMemory();
	cleanup.push(() => database.close());
	// Deliberately different wire codes, opaque IDs, no remote modification timestamp.
	let remote = {
		id: "entry/alpha",
		episodes: 3,
		state: "IN_PROGRESS" as "IN_PROGRESS" | "QUEUED" | "DONE",
	};
	const decode = () => ({
		id: externalId("fixture", remote.id),
		progress: remote.episodes,
		status:
			remote.state === "DONE"
				? ("completed" as const)
				: remote.state === "QUEUED"
					? ("planned" as const)
					: ("watching" as const),
		updatedAt: null,
	});
	const get = vi.fn<TrackingUpdateProvider["get"]>(async (lease) => {
		expect(lease.accountId).toBe(accountId);
		expect(lease.credential).toBe("opaque credential with spaces");
		return decode();
	});
	const save = vi.fn<TrackingUpdateProvider["save"]>(
		async (_lease, key, _entry, desired) => {
			expect(key).toBe(mediaId);
			remote = {
				...remote,
				episodes: desired.progress ?? remote.episodes,
				state:
					desired.status === "completed"
						? "DONE"
						: desired.status === "planned"
							? "QUEUED"
							: desired.status === "watching"
								? "IN_PROGRESS"
								: remote.state,
			};
			return decode();
		},
	);
	const read = vi.fn<TrackingListProvider["read"]>(async () => [
		{
			...decode(),
			mediaId,
			titles: ["Fixture work"],
			format: "TV",
			year: 2026,
			episodeCount: 12,
			coverUrl: null,
		},
	]);
	const viewer = vi.fn(async (providerKey: string) => ({
		id: externalId(providerKey, "user/alpha"),
		name: "Fixture",
	}));
	const construct = (provider = descriptor) =>
		createTrackingModule({
			dataDir: directory,
			store: database.tracking,
			listStore: database.trackingLists,
			descriptions: createTrackingImport(
				database.metadata.summaries,
				pino({ enabled: false }),
			),
			operationStore: database.trackingOperations,
			localStore: database.localTracking,
			providers: [
				{
					descriptor: provider,
					accountProvider: {
						viewer: async () => viewer(provider.key),
					},
					listProvider: { read },
					updateProvider: { get, save },
				},
			],
		});
	let module = await construct();
	cleanup.push(() => module.close());
	if (connect) {
		const preview = await module.preview(
			"session",
			"opaque credential with spaces",
		);
		await module.confirm("session", preview.candidateId, preview.generation);
		await module.refreshList();
	}
	return {
		directory,
		get module() {
			return module;
		},
		get database() {
			return database;
		},
		get,
		save,
		read,
		viewer,
		async restart(provider = descriptor, clearCache = false) {
			if (!persistent)
				throw new Error("Restart requires a persistent fixture.");
			await module.close();
			database.close();
			if (clearCache) await rm(cacheDir, { recursive: true, force: true });
			database = ApplicationDatabase.open(
				directory,
				undefined,
				undefined,
				cacheDir,
			);
			module = await construct(provider);
		},
		setRemote(progress: number) {
			remote.episodes = progress;
		},
	};
}

test("opaque identities survive HTTP commands, null timestamps, restart and Library projections", async () => {
	const f = await fixture(true);
	const http = createHttpApp({
		config: { host: "127.0.0.1", port: 3000 },
		logger: pino({ enabled: false }),
		registrations: [
			(app) => {
				registerTrackingListRoutes(app, f.module);
				registerTrackingUpdateRoutes(app, f.module);
			},
		],
		closeDependencies: async () => {},
	});
	cleanup.push(() => http.close());
	const snapshot = f.module.readSnapshot();
	const entry = snapshot.entries[0];
	expect(entry?.updatedAt).toBeNull();
	const generation = snapshot.generation;
	const response = await http.inject({
		method: "POST",
		url: `/api/tracking/entries/${encodeURIComponent(mediaId)}/updates`,
		headers: { host: "127.0.0.1:3000" },
		payload: {
			commandId: randomUUID(),
			generation,
			revision: null,
			baseline: entry
				? {
						id: entry.id,
						progress: entry.progress,
						status: entry.status,
						updatedAt: entry.updatedAt,
					}
				: null,
			desired: { progress: 4, status: "completed" },
		},
	});
	expect(response.statusCode, response.body).toBe(200);
	await vi.waitFor(() =>
		expect(f.module.operations(generation)[0]?.state).toBe("succeeded"),
	);
	expect(f.save).toHaveBeenCalledTimes(1);
	await f.restart();
	expect(f.module.status().account?.id).toBe(accountId);
	expect(f.module.operations(generation)[0]?.remote).toMatchObject({
		progress: 4,
		status: "completed",
		updatedAt: null,
	});
	await f.module.refreshList();
	const library = new AnimeLibraryQueries({
		catalog: undefined,
		lists: f.module,
		logger: pino({ enabled: false }),
	});
	const cards = (await library.list({ scope: "all" })).items;
	expect(cards[0]).toMatchObject({
		id: mediaId,
		reference,
		localWorkId: null,
		viewingAvailability: "tracked",
		viewing: { progress: 4, status: "completed" },
	});
});

test("capabilities and namespaces reject unsupported writes before any provider dispatch", async () => {
	const f = await fixture();
	const snapshot = f.module.readSnapshot();
	const command = (desired: TrackingDesiredState) => ({
		generation: snapshot.generation,
		revision: null,
		baseline: null,
		desired,
	});
	expect(() =>
		f.module.update(mediaId, command({ status: "paused" })),
	).toThrow();
	expect(() => f.module.update(mediaId, command({ progress: 1001 }))).toThrow();
	expect(() =>
		f.module.update(
			workKey({ ...reference, provider: "other" }),
			command({ status: "watching" }),
		),
	).toThrow();
	expect(f.module.operations(snapshot.generation)).toEqual([]);
	expect(f.save).not.toHaveBeenCalled();
});

test("provider changes fence saved accounts and isolate colliding account and work IDs", async () => {
	const f = await fixture(true);
	const previousGeneration = f.module.status().generation;
	f.get.mockRejectedValueOnce(new Error("offline"));
	const operation = f.module.update(mediaId, {
		commandId: randomUUID(),
		generation: previousGeneration,
		revision: null,
		baseline: null,
		desired: { status: "watching", progress: 4 },
	});
	await vi.waitFor(() =>
		expect(f.module.operations(previousGeneration)[0]?.state).toBe("failed"),
	);
	await f.restart({ ...descriptor, key: "other" });
	expect(f.module.status()).toMatchObject({
		state: "disconnected",
		account: null,
		provider: { key: "other" },
	});
	expect(f.module.status().generation).not.toBe(previousGeneration);
	expect(f.module.readSnapshot().entries).toEqual([]);
	expect(f.database.trackingOperations.list(accountId)[0]?.id).toBe(
		operation.id,
	);
	expect(
		f.database.trackingOperations.list(externalId("other", "user/alpha")),
	).toEqual([]);
	expect(f.save).not.toHaveBeenCalled();
});

test("Local needs no credentials and persists all viewing states independently of the cache", async () => {
	const f = await fixture(true, false);
	const http = createHttpApp({
		config: { host: "127.0.0.1", port: 3000 },
		logger: pino({ enabled: false }),
		registrations: [(app) => registerTrackingRoutes(app, f.module)],
		closeDependencies: async () => {},
	});
	cleanup.push(() => http.close());
	const before = f.module.status();
	const selected = await http.inject({
		method: "POST",
		url: "/api/tracking/backend",
		payload: { providerKey: "local", generation: before.generation },
	});
	expect(selected.statusCode, selected.body).toBe(200);
	const { generation } = f.module.status();
	expect(generation).not.toBe(before.generation);
	expect(selected.json()).toMatchObject({
		provider: {
			key: "local",
			authorization: { kind: "none" },
			capabilities: {
				supportsRefresh: false,
				supportsBinding: false,
				supportsWatchingAutomation: false,
				delivery: "immediate",
				targetIdentity: "work",
			},
		},
		account: null,
		scopeId: "local:library",
		state: "connected",
		generation,
	});
	expect(await readdir(join(f.directory, "tracking-credentials"))).toEqual([]);
	expect(f.module.readSnapshot(generation)).toMatchObject({
		stale: false,
		entries: [],
	});
	f.database.metadata.summaries.ingest(
		[
			{
				reference,
				titles: [{ value: "Saved title", kind: "native", language: null }],
				format: null,
				year: null,
				episodeCount: null,
				coverUrl: null,
				status: null,
				nextAiringEpisode: null,
			},
		],
		1000,
	);
	const otherKey = workKey({ ...reference, provider: "bangumi" });
	const library = new AnimeLibraryQueries({
		catalog: undefined,
		lists: f.module,
		logger: pino({ enabled: false }),
	});
	f.module.update(otherKey, {
		generation,
		revision: null,
		baseline: null,
		desired: { status: "planned", progress: 2 },
	});
	let previous = f.module.update(mediaId, {
		generation,
		revision: null,
		baseline: null,
		desired: { status: "watching", progress: 7 },
	});
	for (const status of viewingStatuses) {
		previous = f.module.update(mediaId, {
			generation,
			revision: previous.revision,
			baseline: previous.remote,
			desired: { status },
		});
		expect(previous).toMatchObject({
			state: "succeeded",
			remote: { progress: 7, status },
		});
		expect(
			(await library.list({ scope: "all", viewingStatus: status })).items,
		).toContainEqual(
			expect.objectContaining({
				id: mediaId,
				localWorkId: null,
				viewing: expect.objectContaining({ status, progress: 7 }),
			}),
		);
	}
	await f.restart(descriptor, true);
	expect(f.module.status()).toMatchObject({
		provider: { key: "local" },
		generation,
	});
	expect((await f.module.refreshList(generation)).entries).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				mediaId,
				progress: 7,
				status: "rewatching",
				titles: ["Saved title"],
			}),
			expect.objectContaining({
				mediaId: otherKey,
				progress: 2,
				status: "planned",
			}),
		]),
	);
	expect(f.viewer).not.toHaveBeenCalled();
	expect(f.read).not.toHaveBeenCalled();
	expect(f.get).not.toHaveBeenCalled();
	expect(f.save).not.toHaveBeenCalled();
});

test("switching to Local aborts cloud refresh, pauses Watching and preserves the cloud account", async () => {
	const f = await fixture(true);
	const cloud = f.module.status();
	const saved = f.database.tracking.get();
	let refreshSignal: AbortSignal | undefined;
	f.read.mockImplementationOnce(async (_lease, signal) => {
		refreshSignal = signal;
		await new Promise<void>((resolve) =>
			signal.addEventListener("abort", () => resolve(), { once: true }),
		);
		signal.throwIfAborted();
		return [];
	});
	const inFlight = f.module
		.refreshList(cloud.generation)
		.catch((error: unknown) => error);
	await vi.waitFor(() => expect(refreshSignal).toBeDefined());
	const local = await f.module.selectBackend("local", cloud.generation);
	expect(refreshSignal?.aborted).toBe(true);
	expect(await inFlight).toMatchObject({ code: "TRACKING_CONFLICT" });
	expect(local.savedCloudProviderKey).toBe(descriptor.key);
	expect(f.module.acquisitionSnapshot()).toMatchObject({
		accountId: null,
		fresh: false,
		refreshAllowed: false,
		entries: [],
	});
	expect(() =>
		f.module.update(mediaId, {
			generation: cloud.generation,
			revision: null,
			baseline: null,
			desired: { status: "completed" },
		}),
	).toThrow();
	const command = {
		commandId: randomUUID(),
		generation: local.generation,
		revision: null,
		baseline: null,
		desired: { status: "completed" as const, progress: 10 },
	};
	const written = f.module.update(mediaId, command);
	expect(f.module.update(mediaId, command)).toEqual(written);
	expect(f.module.manualVersion(mediaId, local.generation)).toBe(1);
	expect(() =>
		f.module.update(mediaId, {
			...command,
			commandId: randomUUID(),
			revision: written.revision,
			desired: { status: "paused" },
		}),
	).toThrow();
	await f.module.check();
	await f.module.refreshList();
	expect(f.read).toHaveBeenCalledTimes(2);
	expect(f.viewer).toHaveBeenCalledTimes(1);
	expect(f.get).not.toHaveBeenCalled();
	expect(f.save).not.toHaveBeenCalled();

	await f.restart();
	expect(f.database.tracking.get()).toMatchObject({
		account: saved?.account,
		credentialId: saved?.credentialId,
		generation: saved?.generation,
	});
	const restored = await f.module.selectBackend(
		cloud.provider.key,
		local.generation,
	);
	expect(restored).toMatchObject({
		account: cloud.account,
		state: "connected",
	});
	expect(restored.generation).not.toBe(cloud.generation);
	expect(restored.generation).not.toBe(local.generation);
	expect((await f.module.refreshList()).entries[0]).toMatchObject({
		progress: 3,
		status: "watching",
	});
	expect(f.module.acquisitionSnapshot()).toMatchObject({
		accountId,
		generation: restored.generation,
		fresh: true,
	});
	expect(f.viewer).toHaveBeenCalledTimes(1);
	expect(f.module.operations(restored.generation)).toEqual([]);
	await f.module.selectBackend("local", restored.generation);
	expect(f.module.readSnapshot().entries[0]).toMatchObject({
		progress: 10,
		status: "completed",
	});
});

test("Local playback asks before first tracking, confirms skipped episodes and fences manual corrections", async () => {
	const f = await fixture(false, false);
	const { generation } = await f.module.selectBackend(
		"local",
		f.module.status().generation,
	);
	const otherKey = workKey({ ...reference, provider: "bangumi" });
	const association = {
		reference: { id: reference.id },
		kind: "regular",
		number: "1",
		episodeId: "episode",
	};
	const review = {
		id: "review",
		available: true,
		decision: "confirmed",
		sourceVersion: "v1",
		revision: 1,
		associations: [association],
	} as ReviewItem;
	const viewing = new TrackingViewingCommands(
		{ fileReviews: async () => [review] },
		f.module,
		undefined,
		undefined,
		fixtureIdentities("bangumi"),
	);
	const capture = async () => {
		const context = await viewing.capture("file", "v1");
		if (!context) throw new Error("Missing observation context.");
		return context;
	};
	const confirmCompletion = (episode: number, firstStatus?: "paused") =>
		viewing.mark({
			generation,
			commandId: randomUUID(),
			revision: f.module.operations(generation)[0]?.revision ?? null,
			fileId: "file",
			sourceVersion: "v1",
			mappingRevision: 1,
			expectedTarget: { mediaId: otherKey, episode },
			action: "mark",
			...(firstStatus ? { initialStatus: firstStatus } : {}),
			confirmSkipped: true,
		});
	expect(await viewing.submit(await capture(), randomUUID())).toMatchObject({
		state: "accepted",
	});
	const [decision] = f.module.operations(generation);
	expect(decision).toMatchObject({ decisionReason: "initial-status-required" });
	expect(f.module.readSnapshot().entries).toEqual([]);
	expect(await confirmCompletion(1, "paused")).toMatchObject({
		state: "succeeded",
		remote: { status: "paused", progress: 1 },
	});
	expect(await viewing.submit(await capture(), randomUUID())).toMatchObject({
		reason: "already-tracked",
	});
	association.number = "2";
	expect(await viewing.submit(await capture(), randomUUID())).toMatchObject({
		state: "accepted",
	});
	expect(f.module.readSnapshot().entries[0]).toMatchObject({
		status: "paused",
		progress: 2,
	});
	association.number = "4";
	expect(await viewing.submit(await capture(), randomUUID())).toMatchObject({
		state: "accepted",
	});
	expect(f.module.operations(generation)[0]).toMatchObject({
		decisionReason: "skipped-episodes",
	});
	expect(f.module.readSnapshot().entries[0]?.progress).toBe(2);
	expect(await confirmCompletion(4)).toMatchObject({
		state: "succeeded",
		remote: { status: "paused", progress: 4 },
	});
	association.number = "5";
	const captured = await capture();
	const operation = f.module.operations(generation)[0];
	f.module.update(otherKey, {
		generation,
		revision: operation?.revision ?? null,
		baseline: operation?.remote ?? null,
		desired: { progress: 0 },
	});
	expect(await viewing.submit(captured, randomUUID())).toMatchObject({
		reason: "manual-change",
	});
	expect(f.module.readSnapshot().entries[0]).toMatchObject({
		status: "paused",
		progress: 0,
	});
});

test("episode resolution reports unmapped, ambiguous and unsupported independently of Provider spelling", async () => {
	const f = await fixture();
	const review = {
		id: "review",
		available: true,
		decision: "confirmed",
		sourceVersion: "v1",
		revision: 1,
		associations: [
			{
				reference: { id: reference.id },
				kind: "regular",
				number: "4",
				episodeId: "episode",
			},
		],
	} as ReviewItem;
	const viewing = new TrackingViewingCommands(
		{ fileReviews: async () => [review] },
		f.module,
		undefined,
		undefined,
		{
			...fixtureIdentities("fixture"),
			externalReference: (ref) =>
				ref.id === "unmapped" ? null : { ...reference, id: ref.id },
		},
	);
	expect(await viewing.resolveTarget("file", "v1")).toMatchObject({
		state: "resolved",
		target: { mediaId, episode: 4 },
	});
	const context = await viewing.capture("file", "v1");
	if (!context) throw new Error("Missing observation context.");
	f.module.update(mediaId, {
		generation: f.module.status().generation,
		revision: null,
		baseline: f.module.readSnapshot().entries[0] ?? null,
		desired: { progress: 2 },
	});
	expect(await viewing.submit(context, randomUUID())).toMatchObject({
		state: "ignored",
		reason: "manual-change",
	});
	const association = review.associations[0];
	if (!association?.reference) throw new Error("Missing association.");
	association.reference = { id: "unmapped" };
	expect(await viewing.resolveTarget("file", "v1")).toEqual({
		state: "unmapped",
		target: null,
	});
	review.associations.push({ ...association });
	expect(await viewing.resolveTarget("file", "v1")).toEqual({
		state: "ambiguous",
		target: null,
	});
	review.associations.pop();
	association.reference = reference;
	association.number = "4.5";
	expect(await viewing.resolveTarget("file", "v1")).toEqual({
		state: "unsupported",
		target: null,
	});
});

test("canonical references round-trip delimiter and unicode IDs without collisions", () => {
	expect(workReference(mediaId)).toEqual(reference);
	expect(externalIdParts(accountId)).toEqual({
		provider: "fixture",
		id: "user/alpha",
	});
	expect(workKey({ ...reference, provider: "other" })).not.toBe(mediaId);
	expect(() => workReference("fixture:anime:show%2falpha")).toThrow();
});

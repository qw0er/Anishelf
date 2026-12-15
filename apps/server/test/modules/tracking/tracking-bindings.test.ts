import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cloudTrackingCapabilities } from "@anishelf/contracts/tracking";
import pino from "pino";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ApplicationDatabase } from "../../../src/app/bootstrap/database.js";
import { createHttpApp } from "../../../src/app/bootstrap/http.js";
import { AniListProvider } from "../../../src/integrations/anilist/metadata.js";
import { createIdentityModule } from "../../../src/modules/identity/create.js";
import { createMetadataModule } from "../../../src/modules/metadata/create.js";
import { TrackingBindingService } from "../../../src/modules/tracking/application/bindings.js";
import { TrackingViewingCommands } from "../../../src/modules/tracking/application/viewing.js";
import type { TrackingStatus } from "../../../src/modules/tracking/domain/model.js";
import { registerTrackingBindingRoutes } from "../../../src/modules/tracking/http/bindings.js";
import { registerTrackingListRoutes } from "../../../src/modules/tracking/http/lists.js";
import type {
	TrackingApi,
	TrackingListSnapshot,
} from "../../../src/modules/tracking/public.js";
import { openMigrationDatabase } from "../../support/migration-database.js";

const logger = pino({ level: "silent" });
const cleanupDirs: string[] = [];
const databases: ApplicationDatabase[] = [];

function openMemoryDb(): ApplicationDatabase {
	const db = ApplicationDatabase.openMemory();
	databases.push(db);
	return db;
}

afterEach(() => {
	while (databases.length > 0) databases.pop()?.close();
	while (cleanupDirs.length > 0) {
		const dir = cleanupDirs.pop();
		if (dir) rmSync(dir, { recursive: true, force: true });
	}
});

function anilistStatus(): TrackingStatus {
	return {
		provider: {
			key: "anilist",
			name: "AniList",
			authorization: { kind: "credential", label: "Token", url: null },
			capabilities: {
				progress: "cumulative-episodes",
				...cloudTrackingCapabilities,
				maximumProgress: 2147483647,
				statuses: ["watching", "planned", "completed", "paused", "dropped"],
			},
		},
		generation: randomUUID(),
		account: { id: "anilist:1", name: "User" },
		state: "connected",
		connectivity: "available",
		checkedAt: 1000,
	};
}

describe("TrackingBindingService", () => {
	test("migrates from 0037 to 0038 and preserves durable tracking_bindings", () => {
		const dir = mkdtempSync(join(tmpdir(), "anishelf-w13-migration-"));
		cleanupDirs.push(dir);
		const legacy = openMigrationDatabase(dir, 36);
		legacy.close();

		const db = ApplicationDatabase.open(dir);
		databases.push(db);
		db.trackingBindings.save({
			sourceKey: "bangumi:anime:400602",
			targetProvider: "anilist",
			targetMediaId: "anilist:anime:154587",
			episodeOffset: 12,
			createdAt: 100,
			updatedAt: 100,
		});
		expect(
			db.trackingBindings.get("bangumi:anime:400602", "anilist"),
		).toMatchObject({
			targetMediaId: "anilist:anime:154587",
			episodeOffset: 12,
		});
	});

	test("resolves in layered priority: same-provider > manual > automatic > unmapped", async () => {
		const db = openMemoryDb();
		const cachedPeerRef = {
			provider: "anilist",
			mediaType: "anime" as const,
			id: "154587",
		};
		const service = new TrackingBindingService({
			store: db.trackingBindings,
			status: anilistStatus,
			correspondence: {
				cachedPeer: () => cachedPeerRef,
				verifyPeer: vi.fn(async () => cachedPeerRef),
			},
			offlineCandidates: {
				lookup: () => ({
					candidates: [
						{
							id: "154587",
							season: null,
							episodeOffset: 0,
							datasets: ["bangumi-ext-linker"],
							hopCount: 1,
						},
					],
					conflicted: false,
				}),
			},
			targetMetadata: {
				resolveExternalReference: (value) => ({
					provider: "anilist",
					mediaType: "anime",
					id: value.replace(/^.*:/, ""),
				}),
				summary: async (ref) => ({
					title: `Title ${ref.id}`,
					year: 2023,
					format: "TV",
					episodeCount: 28,
					coverUrl: null,
				}),
			},
			logger,
		});

		expect(service.resolveSync("anilist:anime:154587")).toMatchObject({
			mode: "same-provider",
			targetMediaId: "anilist:anime:154587",
			episodeOffset: 0,
		});

		expect(await service.resolve("bangumi:anime:400602")).toMatchObject({
			mode: "automatic",
			targetMediaId: "anilist:anime:154587",
			episodeOffset: 0,
		});

		// Manual binding overrides automatic mapping and applies episodeOffset.
		const saved = await service.save("bangumi:anime:400602", {
			target: "99999",
			episodeOffset: 24,
		});
		expect(saved.binding).toMatchObject({
			mode: "manual",
			targetMediaId: "anilist:anime:99999",
			targetTitle: "Title 99999",
			episodeOffset: 24,
		});
		expect(
			service
				.resolveMany(
					["bangumi:anime:400602", "anilist:anime:154587"],
					"anilist",
				)
				.get("bangumi:anime:400602"),
		).toMatchObject({
			mode: "manual",
			episodeOffset: 24,
			targetMediaId: "anilist:anime:99999",
		});
		expect(saved.recommendations).toHaveLength(1);
		expect(saved.recommendations[0]?.mediaId).toBe("anilist:anime:154587");

		// Removing manual binding falls back to automatic mapping.
		const afterRemove = await service.remove("bangumi:anime:400602");
		expect(afterRemove.binding.mode).toBe("automatic");

		// When correspondence cannot verify, falls back to unmapped.
		const unmappedService = new TrackingBindingService({
			store: db.trackingBindings,
			status: anilistStatus,
			correspondence: {
				cachedPeer: () => null,
				verifyPeer: async () => null,
			},
			logger,
		});
		expect(await unmappedService.resolve("bangumi:anime:400602")).toMatchObject(
			{
				mode: "unmapped",
				targetMediaId: null,
			},
		);
	});

	test("TrackingViewingCommands resolves cross-provider episode targets with episodeOffset", async () => {
		const db = openMemoryDb();
		const status = anilistStatus();
		const bindings = new TrackingBindingService({
			store: db.trackingBindings,
			status: () => status,
			targetMetadata: {
				resolveExternalReference: (value) => ({
					provider: "anilist",
					mediaType: "anime",
					id: value,
				}),
				summary: async () => null,
			},
			logger,
		});
		await bindings.save("bangumi:anime:400602", {
			target: "154587",
			episodeOffset: 12,
		});

		const trackingStub: Pick<
			TrackingApi,
			| "status"
			| "readSnapshot"
			| "operations"
			| "update"
			| "manualVersion"
			| "replayCommand"
		> = {
			status: () => status,
			readSnapshot: () => ({
				...status,
				accountId: status.account?.id ?? null,
				fetchedAt: 1,
				stale: false,
				refreshing: false,
				error: null,
				entries: [],
			}),
			operations: () => [],
			manualVersion: () => 0,
			replayCommand: () => undefined,
			update: vi.fn() as unknown as TrackingApi["update"],
		};
		const catalogStub = {
			fileReviews: async () => [
				{
					available: true as const,
					id: "review-1",
					decision: "confirmed" as const,
					sourceVersion: "v1",
					revision: 1,
					associations: [
						{
							episodeId: "ep-3",
							kind: "regular" as const,
							number: "3",
							reference: {
								provider: "bangumi",
								mediaType: "anime" as const,
								id: "400602",
							},
						},
					],
				},
			],
		};

		const viewing = new TrackingViewingCommands(
			catalogStub as unknown as ConstructorParameters<
				typeof TrackingViewingCommands
			>[0],
			trackingStub,
			undefined,
			logger,
			{
				referenceForExternal: (ref) => ({ id: `${ref.provider}:${ref.id}` }),
				externalReference: () => ({
					provider: "bangumi",
					mediaType: "anime",
					id: "400602",
				}),
			},
			undefined,
			bindings,
		);

		const resolved = await viewing.resolveTarget("file-1", "v1");
		expect(resolved).toEqual({
			state: "resolved",
			target: {
				fileId: "file-1",
				sourceVersion: "v1",
				reviewId: "review-1",
				mappingRevision: 1,
				episodeId: "ep-3",
				mediaId: "anilist:anime:154587",
				episode: 15,
			},
		});
		if (!resolved.target) throw new Error("Expected an episode target");
		const command = {
			commandId: randomUUID(),
			generation: status.generation,
			revision: null,
			fileId: "file-1",
			sourceVersion: "v1",
			mappingRevision: resolved.target.mappingRevision,
			action: "mark" as const,
		};
		await expect(viewing.mark(command)).rejects.toMatchObject({
			code: "TRACKING_CONFLICT",
		});
		const expectedTarget = {
			mediaId: resolved.target.mediaId,
			episode: resolved.target.episode,
		};
		await bindings.save("bangumi:anime:400602", {
			target: "154588",
			episodeOffset: 12,
		});
		await expect(
			viewing.mark({ ...command, expectedTarget }),
		).rejects.toMatchObject({ code: "TRACKING_CONFLICT" });
		await bindings.save("bangumi:anime:400602", {
			target: "154587",
			episodeOffset: 2,
		});
		await expect(
			viewing.mark({ ...command, expectedTarget }),
		).rejects.toMatchObject({ code: "TRACKING_CONFLICT" });
		expect(trackingStub.update).not.toHaveBeenCalled();
		await viewing.mark({
			...command,
			expectedTarget: { ...expectedTarget, episode: 5 },
		});
		expect(trackingStub.update).toHaveBeenCalledWith(
			expectedTarget.mediaId,
			expect.objectContaining({
				target: expect.objectContaining({ episode: 5 }),
			}),
		);

		// Unmapped work returns state: "unmapped".
		await bindings.remove("bangumi:anime:400602");
		expect(await viewing.resolveTarget("file-1", "v1")).toEqual({
			state: "unmapped",
			target: null,
		});
	});

	test("library warming moves past misses with a shared concurrency limit", async () => {
		const db = openMemoryDb();
		const keys = Array.from(
			{ length: 8 },
			(_, index) => `bangumi:anime:${index + 1}`,
		);
		const verifyPeer = vi.fn(async () => null);
		const bindings = new TrackingBindingService({
			store: db.trackingBindings,
			status: anilistStatus,
			correspondence: { cachedPeer: () => null, verifyPeer },
		});

		bindings.warm(keys);
		bindings.warm(keys);
		expect(verifyPeer).toHaveBeenCalledTimes(6);
		await new Promise<void>((resolve) => setImmediate(resolve));
		bindings.warm(keys);
		expect(verifyPeer).toHaveBeenCalledTimes(8);
		expect(verifyPeer).toHaveBeenLastCalledWith(
			{ provider: "bangumi", id: "8", mediaType: "anime" },
			"anilist",
			expect.objectContaining({ timeoutMs: 4000 }),
		);
	});

	test("HTTP binding and entry routes expose inspection, save, remove, and cross-provider entry lookup", async () => {
		const db = openMemoryDb();
		const status = anilistStatus();
		const dir = mkdtempSync(join(tmpdir(), "anishelf-w13-metadata-"));
		cleanupDirs.push(dir);
		const metadata = await createMetadataModule({
			dataDir: dir,
			artworkDisabled: true,
			artworkHosts: [],
			defaultProvider: "anilist",
			logger,
			providers: [
				new AniListProvider({
					search: vi.fn(),
					get: vi.fn(async () => {
						throw new Error("Metadata lookup unavailable");
					}),
					relations: vi.fn(),
					airing: vi.fn(),
				}),
			],
			store: db.metadata,
			bindIdentity: createIdentityModule(db.identity),
		});
		const bindings = new TrackingBindingService({
			store: db.trackingBindings,
			status: () => status,
			targetMetadata: metadata.targetMetadata,
			logger,
		});
		const snapshot: TrackingListSnapshot = {
			provider: status.provider,
			accountId: status.account?.id ?? null,
			generation: status.generation,
			state: status.state,
			fetchedAt: 1000,
			stale: false,
			refreshing: false,
			error: null,
			entries: [
				{
					id: "entry-1",
					mediaId: "anilist:anime:154587",
					progress: 5,
					status: "watching",
					updatedAt: 1000,
					titles: ["Work 154587"],
					format: "TV",
					year: 2023,
					episodeCount: 12,
					coverUrl: null,
				},
			],
		};

		const app = createHttpApp({
			config: { host: "127.0.0.1", port: 80 },
			closeDependencies: () => metadata.close(),
			logger,
			registrations: [
				(instance) => {
					registerTrackingBindingRoutes(instance, bindings);
					registerTrackingListRoutes(
						instance,
						{
							assertCurrent: vi.fn(),
							requestRefreshIfStale: (snapshot) => snapshot.refreshing,
							readList: () => snapshot,
							refreshList: async () => snapshot,
						},
						bindings,
					);
				},
			],
		});

		try {
			const searchResultId = db.identity.identify({
				provider: "anilist",
				id: "154587",
				mediaType: "anime",
			});
			for (const target of [
				"154587",
				"https://anilist.co/anime/154587",
				"anilist:anime:154587",
				searchResultId,
			]) {
				const putRes = await app.inject({
					method: "PUT",
					url: `/api/tracking/bindings/${encodeURIComponent("bangumi:anime:400602")}`,
					payload: { target, episodeOffset: 2 },
				});
				expect(putRes.statusCode, putRes.body).toBe(200);
				expect(putRes.json().binding).toMatchObject({
					mode: "manual",
					targetMediaId: "anilist:anime:154587",
					episodeOffset: 2,
				});
			}

			const entryRes = await app.inject({
				method: "GET",
				url: `/api/tracking/entries/${encodeURIComponent("bangumi:anime:400602")}?generation=${status.generation}`,
			});
			expect(entryRes.statusCode).toBe(200);
			expect(entryRes.json().entry?.mediaId).toBe("anilist:anime:154587");
			expect(entryRes.json().binding).toMatchObject({
				mode: "manual",
				episodeOffset: 2,
			});

			const delRes = await app.inject({
				method: "DELETE",
				url: `/api/tracking/bindings/${encodeURIComponent("bangumi:anime:400602")}`,
			});
			expect(delRes.statusCode).toBe(200);
			expect(delRes.json().binding.mode).toBe("unmapped");
		} finally {
			await app.close();
		}
	});
});

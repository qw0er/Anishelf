import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MediaTools } from "@anishelf/media-tools";
import pino from "pino";
import { expect, test, vi } from "vitest";
import { ApplicationDatabase } from "../../src/app/bootstrap/database.js";
import { createWorkRuntime } from "../../src/app/composition/work-runtime.js";
import { IdMappingSyncService } from "../../src/integrations/id-mapping/application/sync.js";
import { AnimeCatalogApplication } from "../../src/modules/catalog/application/catalog.js";
import { createMediaModule } from "../../src/modules/media/create.js";
import { mediaProcessingPolicy } from "../../src/modules/media/preparation/execution/policy.js";
import { createPlaybackModule } from "../../src/modules/playback/create.js";
import { createResourcesModule } from "../../src/modules/resources/create.js";
import { libraryPolicy } from "../../src/modules/resources/library/policy.js";
import { resourceRootId } from "../../src/modules/resources/resource-access/domain/identity.js";
import { createSystemModule } from "../../src/modules/system/create.js";
import { TrackingModule } from "../../src/modules/tracking/application/tracking.js";

test("large modules expose capability objects and quiesce without destroying shared sources", async () => {
	const directory = await mkdtemp(join(tmpdir(), "anishelf-module-runtime-"));
	const root = join(directory, "media");
	await mkdir(root);
	const logger = pino({ enabled: false });
	const system = await createSystemModule({
		ANISHELF_DATA_DIR: join(directory, "data"),
		ANISHELF_INITIAL_RESOURCE_ROOTS: root,
	});
	const database = ApplicationDatabase.open(system.api.deployment.dataDir);
	const tools = MediaTools.create(
		system.api.deployment.mediaTools,
		undefined,
		system.api.environment.executableSearch,
		logger,
	);
	const detect = vi.spyOn(tools, "toolStatus");
	await expect(
		createResourcesModule({
			system: system.api,
			logger,
			policy: {
				library: {
					...libraryPolicy,
					monitorRetryMs: libraryPolicy.monitorMaximumRetryMs + 1,
				},
			},
		}),
	).rejects.toMatchObject({ code: "CONFIG_INVALID" });
	const resources = await createResourcesModule({ system: system.api, logger });
	await expect(
		createMediaModule({
			system: system.api,
			resources: resources.api,
			database,
			tools,
			logger,
			policy: { mediaProcessing: { ...mediaProcessingPolicy, concurrency: 2 } },
		}),
	).rejects.toMatchObject({ code: "CONFIG_INVALID" });
	const media = await createMediaModule({
		system: system.api,
		resources: resources.api,
		database,
		tools,
		logger,
	});
	const playback = createPlaybackModule({
		resources: resources.api,
		media: media.api,
		database,
		logger,
	});
	const works = await createWorkRuntime({
		system: system.api,
		resources: resources.api,
		database,
		logger,
	});
	try {
		expect(detect).not.toHaveBeenCalled();
		expect(Object.getPrototypeOf(system.api)).toBe(Object.prototype);
		expect(system.api.snapshot).not.toHaveProperty("policy");
		expect(Object.getPrototypeOf(resources.api.sources)).toBe(Object.prototype);
		expect(resources.api.sources).not.toHaveProperty("invalidateRoot");
		expect(works.fileReviews).toBeDefined();
		expect(works).not.toHaveProperty("api");
		const subscribe = vi.spyOn(resources.api, "onSnapshotChanged");
		works.start();
		works.start();
		expect(subscribe).toHaveBeenCalledTimes(1);
		subscribe.mockRestore();
		// Public capabilities remain usable when passed directly to another owner.
		const { getStatus } = resources.api;
		const { getScope, assertAccessRevision } = resources.api.sources;
		const { history } = playback.api;
		const { fileReviews } = works;
		await getStatus();
		assertAccessRevision(resources.api.sources.accessRevision);
		expect((await getScope()).ids).toEqual([
			resourceRootId(await realpath(root)),
		]);
		expect((await history()).items).toEqual([]);
		expect(await fileReviews?.([])).toEqual([]);
		await works.quiesce();
		await Promise.all([media.quiesce(), media.quiesce()]);
		await resources.quiesce();
		expect((await resources.api.sources.getScope()).ids).toEqual([
			resourceRootId(await realpath(root)),
		]);
	} finally {
		playback.close();
		await Promise.all([works.close(), works.close()]);
		await Promise.all([media.close(), media.close()]);
		await resources.close();
		database.close();
		await rm(directory, { recursive: true, force: true });
	}
});

test("app waits for producers and releases every owner even if one shutdown fails", async () => {
	const { closeModules } = await import("../../src/app/lifecycle.js");
	const events: string[] = [];
	let release: () => void = () => {};
	const pending = new Promise<void>((resolve) => {
		release = resolve;
	});
	const stopping = closeModules({
		works: {
			quiesce: async () => {
				events.push("recognition stopping");
				await pending;
				events.push("recognition stopped");
			},
			close: async () => {
				events.push("works closed");
			},
		},
		media: {
			quiesce: async () => {
				events.push("media stopped");
			},
			close: async () => {
				events.push("media closed");
				throw new Error("cleanup failed");
			},
		},
		resources: {
			quiesce: async () => {
				events.push("scans stopped");
			},
			close: async () => {
				events.push("resources closed");
			},
		},
		playback: {
			close: () => {
				events.push("playback closed");
			},
		},
		database: {
			close: () => {
				events.push("database closed");
			},
		},
	});
	await Promise.resolve();
	expect(events).toEqual(["playback closed", "recognition stopping"]);
	release();
	await expect(stopping).rejects.toBeInstanceOf(AggregateError);
	expect(events.indexOf("media closed")).toBeGreaterThan(
		events.indexOf("scans stopped"),
	);
	expect(events.at(-1)).toBe("database closed");
});

test("failed work assembly unwinds tracking, mapping and catalog before activation", async () => {
	const directory = await mkdtemp(join(tmpdir(), "anishelf-assembly-"));
	const logger = pino({ enabled: false });
	const system = await createSystemModule({ ANISHELF_DATA_DIR: directory });
	const database = ApplicationDatabase.openMemory();
	const resources = await createResourcesModule({ system: system.api, logger });
	const tracking = vi.spyOn(TrackingModule.prototype, "close");
	const mapping = vi.spyOn(IdMappingSyncService.prototype, "close");
	const start = vi.spyOn(IdMappingSyncService.prototype, "start");
	const catalog = vi.spyOn(AnimeCatalogApplication.prototype, "close");
	try {
		await expect(
			createWorkRuntime({
				system: system.api,
				logger,
				database,
				resources: {
					...resources.api,
					onResourcesDeleted() {
						throw new Error("subscription failed");
					},
				},
			}),
		).rejects.toThrow("subscription failed");
		expect(start).not.toHaveBeenCalled();
		expect(tracking).toHaveBeenCalledTimes(1);
		expect(mapping).toHaveBeenCalledTimes(1);
		expect(catalog).toHaveBeenCalledTimes(1);
	} finally {
		vi.restoreAllMocks();
		await resources.close();
		database.close();
		await rm(directory, { recursive: true, force: true });
	}
});

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { workKey, workReference } from "@anishelf/contracts/references";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import type { Logger } from "pino";
import {
	type AcquisitionStore,
	createAcquisitionPersistence,
	createDownloadPersistence,
	type DownloadStore,
} from "../../modules/acquisition/persistence.js";
import {
	type AnimePersistence,
	createAnimePersistence,
} from "../../modules/anime/persistence.js";
import { createReferenceStore } from "../../modules/identity/persistence.js";
import {
	createMediaPersistence,
	type MediaPersistence,
} from "../../modules/media/persistence.js";
import { createMetadataPersistence } from "../../modules/metadata/persistence.js";
import type { PlaybackPolicy } from "../../modules/playback/create.js";
import {
	createPlaybackPersistence,
	type PlaybackPersistence,
} from "../../modules/playback/persistence.js";
import { createResourcesPersistence } from "../../modules/resources/persistence.js";
import { createAuthenticationPersistence } from "../../modules/system/persistence.js";
import type { AuthenticationStore } from "../../modules/system/public.js";
import {
	createTrackingPersistence,
	type TrackingPersistence,
} from "../../modules/tracking/persistence.js";
import type { Store } from "../../platform/database/store.js";
import { storageRules } from "../../platform/storage.js";
import type { DeepReadonly } from "../../shared/policy.js";
import { createMappingStore } from "../composition/id-mapping.js";

import * as schema from "../schema.js";
import {
	copyLegacyInspections,
	createStagedLegacyCache,
	openCacheDatabase,
	stageLegacyCacheRow,
	writeStagedLegacyCache,
} from "./cache-database.js";
import { startRetention } from "./retention.js";

const databaseBusyTimeoutMs = 5000;

/** Owns the connection; repositories must not outlive this object. */
export class ApplicationDatabase {
	readonly acquisition: AcquisitionStore;
	readonly acquisitionDownloads: DownloadStore;
	readonly authentication: AuthenticationStore;
	readonly trackingOperations: TrackingPersistence["trackingOperations"];
	readonly localTracking: TrackingPersistence["localTracking"];
	readonly trackingLists: TrackingPersistence["trackingLists"];
	readonly tracking: TrackingPersistence["tracking"];
	readonly trackingBindings: TrackingPersistence["trackingBindings"];
	readonly metadata: ReturnType<typeof createMetadataPersistence>;
	readonly identity: ReturnType<typeof createReferenceStore>;
	readonly idMappings: ReturnType<typeof createMappingStore>;
	readonly catalog: AnimePersistence["catalog"];
	readonly playback: PlaybackPersistence["playback"];
	readonly inspections: MediaPersistence["inspections"];
	readonly preparation: MediaPersistence["preparation"];
	private readonly flushMetadataAccess: () => void;
	private readonly flushPlaybackProgress: () => void;
	private retention?: NodeJS.Timeout;
	private constructor(
		private readonly connection: Database.Database,
		private readonly cacheConnection: Database.Database,
		store: Store,
		playbackPolicy?: DeepReadonly<PlaybackPolicy>,
		logger?: Logger,
	) {
		const cache = drizzle(cacheConnection);
		this.authentication = createAuthenticationPersistence(store);
		this.acquisition = createAcquisitionPersistence(store, cache);
		this.acquisitionDownloads = createDownloadPersistence(store);
		const { sources } = createResourcesPersistence(store);
		this.identity = createReferenceStore(store);
		this.metadata = createMetadataPersistence(this.identity, cache, logger);
		this.flushMetadataAccess = this.metadata.flushAccess.bind(this.metadata);
		const tracking = createTrackingPersistence(store, cache);
		const anime = createAnimePersistence(store, sources, cache, this.metadata);
		const media = createMediaPersistence(store, sources, cache);
		const playback = createPlaybackPersistence(
			store,
			sources,
			playbackPolicy,
			logger,
		);
		this.flushPlaybackProgress = () => playback.playback.flush?.();
		this.catalog = anime.catalog;
		this.tracking = tracking.tracking;
		this.localTracking = tracking.localTracking;
		this.trackingBindings = tracking.trackingBindings;
		this.trackingLists = tracking.trackingLists;
		this.trackingOperations = tracking.trackingOperations;

		this.idMappings = createMappingStore(cache);
		this.playback = playback.playback;
		this.preparation = media.preparation;
		this.inspections = media.inspections;
	}

	static open(
		dataDir: string,
		playbackPolicy?: DeepReadonly<PlaybackPolicy>,
		logger?: Logger,
		cacheDir: string | null = dataDir,
	): ApplicationDatabase {
		mkdirSync(dataDir, { recursive: true, mode: storageRules.directoryMode });
		return ApplicationDatabase.initialize(
			new Database(join(dataDir, storageRules.databaseFile)),
			playbackPolicy,
			logger,
			cacheDir ?? undefined,
		);
	}

	/** Isolated SQLite connection for consumers that do not need disk persistence. */
	static openMemory(
		playbackPolicy?: DeepReadonly<PlaybackPolicy>,
	): ApplicationDatabase {
		return ApplicationDatabase.initialize(
			new Database(":memory:"),
			playbackPolicy,
		);
	}

	private static initialize(
		connection: Database.Database,
		playbackPolicy?: DeepReadonly<PlaybackPolicy>,
		logger?: Logger,
		cacheDir?: string,
	): ApplicationDatabase {
		let cache: Database.Database | undefined;
		try {
			const schemaVersion = connection.pragma("user_version", { simple: true });
			const existingTables = connection
				.prepare(
					"SELECT count(*) AS count FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
				)
				.get() as { count: number };
			if (
				(schemaVersion !== 0 && schemaVersion !== 1) ||
				(existingTables.count > 0 && schemaVersion !== 1)
			)
				throw new Error(
					"Unsupported database format. This application requires a new relational database; existing files were preserved.",
				);
			if (existingTables.count === 0)
				connection.pragma("auto_vacuum = INCREMENTAL");
			connection.pragma("foreign_keys = ON");
			connection.pragma(`busy_timeout = ${databaseBusyTimeoutMs}`);
			connection.pragma("journal_mode = WAL");
			connection.pragma("synchronous = FULL");
			const store = drizzle(connection, { schema });
			// LEGACY_COMPAT(sqlite-migration-udfs): Migration-only identity and backfill functions for SQL migrations 0002, 0019, and 0027.
			connection.function("anishelf_work_key", (provider: string, id: string) =>
				workKey({ provider, mediaType: "anime", id }),
			);
			connection.function(
				"anishelf_provider",
				(key: string) => workReference(key).provider,
			);
			connection.function(
				"anishelf_provider_id",
				(key: string) => workReference(key).id,
			);
			const splits: { workId: string; entries: number }[] = [];
			connection.function(
				"anishelf_identity_split",
				(workId: string, entries: number) => {
					splits.push({ workId, entries });
					return 1;
				},
			);
			let acquisitionBackfill:
				| { claims: number; transfers: number; files: number }
				| undefined;
			connection.function(
				"anishelf_acquisition_backfilled",
				(claims: number, transfers: number, files: number) => {
					acquisitionBackfill = { claims, transfers, files };
					return 1;
				},
			);
			cache = openCacheDatabase(cacheDir, logger);
			// LEGACY_COMPAT(cache-legacy-inspections): Copy legacy inspections out of the main DB before migration 0033 drops the table.
			try {
				copyLegacyInspections(cache, connection, logger);
			} catch (error) {
				cache.close();
				cache = openCacheDatabase(undefined, logger);
				logger?.warn(
					{ event: "database.inspections_copy_deferred", err: error },
					"The disk cache could not import its legacy inspections.",
				);
				copyLegacyInspections(cache, connection, logger);
			}
			const stagedLegacyCache = createStagedLegacyCache();
			connection.function(
				"anishelf_stage_legacy_cache",
				(bucket: string, payload: string) =>
					stageLegacyCacheRow(stagedLegacyCache, bucket, payload),
			);
			connection.pragma("foreign_keys = OFF");
			migrate(store, {
				migrationsFolder: fileURLToPath(
					new URL("../../../migrations/", import.meta.url),
				),
			});
			try {
				writeStagedLegacyCache(cache, stagedLegacyCache, logger);
			} catch (error) {
				cache.close();
				cache = openCacheDatabase(undefined, logger);
				logger?.warn(
					{ event: "database.legacy_cache_copy_deferred", err: error },
					"The disk cache could not import its legacy cache data.",
				);
				writeStagedLegacyCache(cache, stagedLegacyCache, logger);
			}
			if (splits.length)
				logger?.info(
					{
						event: "external_works.identities_split",
						works: splits,
						count: splits.length,
					},
					"Historical cross-source identities split.",
				);
			connection.pragma("foreign_keys = ON");
			if ((connection.pragma("foreign_key_check") as unknown[]).length)
				throw new Error("Database schema contains invalid foreign keys.");
			if (acquisitionBackfill)
				logger?.info(
					{ event: "acquisition.claims_migrated", ...acquisitionBackfill },
					"Historical downloads migrated to episode claims and managed transfers.",
				);
			return new ApplicationDatabase(
				connection,
				cache,
				store,
				playbackPolicy,
				logger,
			);
		} catch (error) {
			cache?.close();
			connection.close();
			throw error;
		}
	}

	startMaintenance(logger: Logger): void {
		this.retention ??= startRetention(this.connection, logger);
	}
	close(): void {
		if (!this.connection.open) return;
		clearInterval(this.retention);
		try {
			this.flushMetadataAccess();
			this.flushPlaybackProgress();
			if (!this.connection.memory) {
				this.connection.pragma("optimize");
				this.connection.pragma("wal_checkpoint(TRUNCATE)");
			}
		} finally {
			try {
				this.connection.close();
			} finally {
				this.cacheConnection.close();
			}
		}
	}
}

export function openDatabase(
	dataDir: string,
	logger: Logger,
	playbackPolicy?: DeepReadonly<PlaybackPolicy>,
	cacheDir?: string | null,
): ApplicationDatabase {
	try {
		const database = ApplicationDatabase.open(
			dataDir,
			playbackPolicy,
			logger,
			cacheDir,
		);
		logger.info(
			{
				event: "database.ready",
				schemaVersion: 1,
				busyTimeoutMs: databaseBusyTimeoutMs,
			},
			"Relational database is ready.",
		);
		database.startMaintenance(logger);
		return database;
	} catch (err) {
		logger.error(
			{ event: "database.unavailable", err },
			"Database unavailable; startup is blocked.",
		);
		throw err;
	}
}

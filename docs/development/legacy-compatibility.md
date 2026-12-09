# Legacy Compatibility Registry

This document tracks backwards-compatibility shims, one-off migrations, and persistent legacy states across the repository so transitional code can be located quickly and retired cleanly.

## Classification

- **Transitional compatibility shims (`LEGACY_COMPAT`)**: Code that exists only to migrate or read older on-disk formats, storage keys, or persisted snapshots. Every shim must carry a `// LEGACY_COMPAT(<id>): ...` comment in code (and in any dedicated compatibility test) and be listed in the table below.
- **Persistent legacy domain states**: Values stored in long-lived relational records (such as `decisionOrigin: "legacy"`) or historical Drizzle SQL migrations. These are not removed casually; they stay until a major data cleanup or migration baseline squash.

## Rules for adding new compatibility code

1. **Isolate at I/O boundaries**: Normalize old formats when reading from disk, SQLite, or browser storage so core domain logic only handles the current schema.
2. **Read legacy, write current**: When a legacy file or storage key is read, persist it in the current format and remove the old key when safe.
3. **Tag and register**: Add a `// LEGACY_COMPAT(<id>): <reason>` comment at the compatibility entry point and record it in the table below with an explicit removal condition.
4. **Keep compatibility tests separate**: Put legacy-format tests in dedicated test cases so they can be removed cleanly alongside the shim.

## Retirement checklist (minor/major releases)

1. Review the **Removal condition** column below against the minimum supported upgrade version.
2. Run `git grep "LEGACY_COMPAT(<id>)"` to locate every implementation site and test for each retired ID.
3. Remove the shim, its dedicated tests, and its row in this table in a dedicated cleanup commit.

## Transitional compatibility shims

| ID | Area | Locations | Legacy behavior supported | Removal condition |
| --- | --- | --- | --- | --- |
| `sqlite-migration-udfs` | Server DB | `apps/server/src/app/bootstrap/database.ts` | Registers SQLite functions (`anishelf_work_key`, `anishelf_provider`, `anishelf_provider_id`, `anishelf_identity_split`, `anishelf_acquisition_backfilled`) required by migrations `0002`, `0019`, and `0027`. | Remove when early SQLite migrations (`0000`–`0027`) are squashed into a new baseline. |
| `cache-legacy-inspections` | Server cache | `apps/server/src/app/bootstrap/cache-database.ts`, `apps/server/src/app/bootstrap/database.ts` | Copies `media_inspections` from the main DB into the disposable cache DB before migration `0033` drops the old table. | Remove when upgrades from versions prior to `v3.0.0` (before migration `0033`) are no longer supported. |
| `storage-legacy-caches` | Server storage | `apps/server/src/platform/legacy-cache.ts` | Deletes retired cache directories/files under `dataDir` (`subtitle-fonts/`, `cache/subtitles/`, `cache/metadata-artwork/`, `cache/media-processing/`, `cache/prepared-media/`). | Remove when upgrades from versions prior to `v3.0.0` are no longer supported. |
| `transcode-v1-snapshot` | Media / Preparation | `packages/media-tools/src/encoding-policy.ts`, `apps/server/src/modules/media/preparation/infrastructure/records.ts` | Normalizes persisted v1 preparation snapshots (`legacyVideo`, `legacyAudio`) into v2 encoding parameters at the SQLite read boundary. | Remove after existing v1 preparation records are no longer retained or migrated to v2 snapshots. |
| `auth-session-generation` | Server auth | `apps/server/src/modules/system/authentication/infrastructure/repository.ts` | Falls back to session store `id` via `existing.generation ?? id` when session metadata lacks a generation. | Remove once all sessions are guaranteed to carry a generation in metadata. |
| `download-legacy-review` | Acquisition | `apps/server/src/modules/acquisition/downloads/application/import.ts` | Preserves handling for older download records in `ingestion === "review"` state without an `acceptedTarget`. | Remove when historical pre-manifest review records are no longer supported. |
| `jackett-waiting-phase` | Acquisition | `apps/server/src/modules/acquisition/sources/jackett/configuration.ts` | Treats legacy `phase === "waiting"` in `jackett-bootstrap.json` as absent (`null`) instead of failing schema validation. | Remove when upgrades from versions that wrote `phase: "waiting"` are no longer supported. |
| `metadata-artwork-key` | Metadata | `apps/server/src/modules/anime/external-works/metadata/infrastructure/artwork.ts` | Falls back to unscoped `legacyKey` lookup when reading cached `"banner"` artwork. | Remove after artwork cache keys have naturally refreshed under the scoped key format. |
| `desktop-tray-json` | Desktop | `apps/desktop/src/main/desktop-preferences.ts` | Migrates legacy `tray.json` boolean file into `preferences.json` on startup. | Remove when upgrades from desktop versions prior to `preferences.json` are no longer supported. |
| `desktop-cache-index` | Desktop | `apps/desktop/src/main/offline-cache/store.ts` | Retains `STRICT` table definition and `rowid` ordering when opening older offline cache SQLite indexes. | Review on next major offline cache index format change. |
| `web-external-players-key` | Client UI | `packages/client-ui/src/shared/storage-keys.ts`, `packages/client-ui/src/features/settings/web-external-players.ts` | Reads custom external players from `anishelf.external-players.v1`, writes them to `anishelf:external-players:v1`, and removes the old key. | Remove after sufficient releases for browser clients to have migrated local storage. |

## Persistent legacy domain states & schema history

These items represent historical data semantics or schema history rather than removable transition shims:

- **Drizzle SQL migrations** (`apps/server/migrations/0000_*.sql` – `0036_*.sql`): Incremental relational schema and data backfills. Only compact/squash at a major baseline reset.
- **Catalog `decisionOrigin: "legacy"`** (`packages/contracts/src/schemas/anime-catalog.ts`, `apps/server/src/modules/anime/anime-catalog/`): Marks historical review decisions recorded before `decision_origin` was tracked.
- **Release assessment `candidateId: "legacy"`** (`apps/server/src/modules/anime/release-assessment/ingestion.ts`): Fallback provenance receipt when associating acquisitions that lack provenance metadata.

## Explicitly rejected legacy formats

These paths intentionally fail fast instead of silently migrating:

- **Pre-relational SQLite databases** (`apps/server/src/app/bootstrap/database.ts`): Rejects existing databases whose `user_version` is not `1` while preserving existing files.
- **v1 transcode profile YAML** (`apps/server/src/modules/system/configuration/infrastructure/transcode-profiles.ts`): Rejects `transcode-profiles.yaml` files with `version !== 2` and instructs the user to migrate manually.

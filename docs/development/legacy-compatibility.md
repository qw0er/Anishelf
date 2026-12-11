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
| `metadata-artwork-key` | Metadata | `apps/server/src/modules/anime/external-works/metadata/infrastructure/artwork.ts` | Falls back to unscoped `baseKey` lookup when reading cached `"banner"` artwork. | Remove after artwork cache keys have naturally refreshed under the scoped key format. |
| `metadata-name-evidence` | Metadata | `apps/server/src/modules/anime/external-works/metadata/domain/project-document.ts`, `apps/server/src/modules/anime/external-works/metadata/infrastructure/repository.ts` | Normalizes legacy single-peer `ProjectDocument.nameEvidence` cache entries into `CollaborationEvidence[]` when reading cached snapshots from `cache.sqlite`, while writing only `evidences`. | Remove after existing `cache.sqlite` project detail snapshots have naturally expired or been rewritten under `evidences`. |
| `desktop-cache-index` | Desktop | `apps/desktop/src/main/offline-cache/store.ts` | Retains `STRICT` table definition and `rowid` ordering when opening older offline cache SQLite indexes. | Review on next major offline cache index format change. |
| `web-external-players-key` | Client UI | `packages/client-ui/src/shared/storage-keys.ts`, `packages/client-ui/src/features/settings/web-external-players.ts` | Reads custom external players from `anishelf.external-players.v1`, writes them to `anishelf:external-players:v1`, and removes the old key. | Remove after sufficient releases for browser clients to have migrated local storage. |
| `tracking-episode-target` | Tracking API | `apps/server/src/modules/anime/external-works/tracking/application/viewing.ts` | Accepts same-provider episode commands without an explicit target from older clients. Cross-provider commands require the expected work and episode. | Require the expected target once supported Web and Desktop clients always send it. |

## Persistent legacy domain states & schema history

These items represent historical data semantics or schema history rather than removable transition shims:

- **Drizzle SQL migrations** (`apps/server/migrations/0000_*.sql` – `0036_*.sql`): Incremental relational schema and data backfills. Only compact/squash at a major baseline reset.
- **Catalog `decisionOrigin: "legacy"`** (`packages/contracts/src/schemas/anime-catalog.ts`, `apps/server/src/modules/anime/anime-catalog/`): Marks historical review decisions recorded before `decision_origin` was tracked.
- **Release assessment `candidateId: "legacy"`** (`apps/server/src/modules/anime/release-assessment/ingestion.ts`): Fallback provenance receipt when associating acquisitions that lack provenance metadata.

## Explicitly rejected legacy formats

These paths intentionally fail fast instead of silently migrating:

- **Pre-relational SQLite databases** (`apps/server/src/app/bootstrap/database.ts`): Rejects existing databases whose `user_version` is not `1` while preserving existing files.
- **v1 transcode profile YAML** (`apps/server/src/modules/system/configuration/infrastructure/transcode-profiles.ts`): Rejects `transcode-profiles.yaml` files with `version !== 2` and instructs the user to migrate manually.

# Persistent Data and Cache Architecture (O24 Specification)

This document catalogs all data that persists to disk across Anishelf—covering the server filesystem, the SQLite database, the Electron desktop client, and browser storage—and specifies the decided target architecture, retention policies, caching strategies, and migration plan for [O24 (Separate disposable cache from persistent application data)](../implemented-requirements.md#disposable-cache-and-persistent-data-o24).

## 1. Current Server Local Filesystem

Server data currently lives under `ANISHELF_DATA_DIR`:

- Default: platform user data directory (`platformdirs` `userDataDir("anishelf")`)
- Linux systemd system service / root: `/var/lib/anishelf`
- Container deployment: `/var/lib/anishelf` (volume `anishelf-app`)
- Desktop bundled backend: `<desktopProfileDir>/backend`
- Local development (`npm run dev`): `.temp/backend/` (or `.temp/desktop/backend/` for desktop dev)

### 1.1 Persistent Configuration, Credentials, and Core State

These files cannot be regenerated and must survive cache clearing and upgrades.

| Path (relative to `dataDir`) | Purpose | Owner |
| --- | --- | --- |
| `settings.json` | Persistent application settings (including `resourceRoots`) | `apps/server/src/modules/system/configuration/infrastructure/persistent.ts` |
| `transcode-profiles.yaml` | Optional user-defined transcode profiles | `apps/server/src/modules/system/configuration/infrastructure/transcode-profiles.ts` |
| `acquisition-profiles.yaml` | Optional user-defined acquisition/release-selection profiles | `apps/server/src/modules/acquisition/subscriptions/infrastructure/profiles.ts` |
| `auth.json` | Administrator password hash | `apps/server/src/modules/system/authentication/infrastructure/credentials.ts` |
| `auth-session.key` | Web session signing key | `apps/server/src/modules/system/authentication/infrastructure/credentials.ts` |
| `tracking-credentials/<uuid>.json` | AniList / Bangumi tracking credentials referenced by SQLite `tracking_connection` | `apps/server/src/modules/anime/external-works/tracking/infrastructure/credentials.ts` |
| `acquisition/jackett.json` | Jackett connection settings and API key | `apps/server/src/modules/acquisition/sources/jackett/configuration.ts` |
| `acquisition/jackett-bootstrap.json` | Bundled container Jackett bootstrap state | `apps/server/src/modules/acquisition/sources/jackett/bootstrap-state.ts` |
| `acquisition/qbittorrent.json` | qBittorrent connection settings and credentials | `apps/server/src/modules/acquisition/torrent-clients/qbittorrent/configuration.ts` |
| `anishelf.sqlite` (`-wal`, `-shm`) | Primary SQLite database in WAL mode (see [Section 2](#2-current-server-sqlite-database)) | `apps/server/src/app/bootstrap/database.ts` |

### 1.2 Current Caches, Workspaces, and Runtime State Under `dataDir`

| Current Path (relative to `dataDir`) | Purpose | Target Disposition | Owner |
| --- | --- | --- | --- |
| `cache/metadata-artwork/<sha256>` | Cached provider covers and banners | Move to `<cacheDir>/metadata-artwork/` (WebP, 600px covers, 1,440px banners, shared 256 MiB LRU) | `apps/server/src/modules/anime/external-works/metadata/infrastructure/artwork.ts` |
| `cache/prepared-media/<sha256>.media` | Completed prepared/transcoded media copies | Move to `<dataDir>/prepared-media/`; excluded from disposable cache | `apps/server/src/modules/media/artifacts/files.ts` |
| `cache/media-processing/job-*/` | Active transcode staging workspaces; cleared on startup | Move to `<cacheDir>/media-processing/` | `apps/server/src/modules/media/preparation/execution/infrastructure/files.ts` |
| `acquisition/source-cooldowns.json` | Upstream rate-limit cooldown deadlines | Keep unexpired deadlines in durable state and restore them before polling | `apps/server/src/modules/acquisition/sources/infrastructure/cooldown-file.ts` |
| `cache/subtitles/`, `subtitle-fonts/` | Retired on-disk subtitle and font caches | Actively removed on startup | `apps/server/src/modules/media/create.ts` |

> Note: `JackettQueryCache` (`apps/server/src/modules/acquisition/sources/jackett/query-cache.ts`) is already strictly in-memory.

### 1.3 Logs and Container Companion Volumes

- **Server logs**: When `ANISHELF_LOG_DESTINATION` is `file` or `both`, rotating logs are written to `ANISHELF_LOG_PATH` (defaults: `userLogDir("anishelf")/anishelf.log`, `/var/log/anishelf/anishelf.log` for systemd system services, or `<desktopProfileDir>/backend/logs/anishelf.log` for the desktop bundled backend). Default rotation: **10 MiB** max size, **7** files, `1d` interval.
- **Compose companion volumes** (`compose.yaml`): Alongside `anishelf-app` (`/var/lib/anishelf`) and `anishelf-media` (`/data/media`), bundled profiles persist `qbittorrent-config`, `qbittorrent-connection`, `qbittorrent-incomplete`, and `jackett-config`.

---

## 2. Current Server SQLite Database

The primary database (`anishelf.sqlite`, WAL mode) stores the following table groups (see [Database Design](database-design.md)).

### 2.1 Remain in Main Database (`anishelf.sqlite`)

| Domain | Tables | Retention / Growth Policy |
| --- | --- | --- |
| **Authentication** | `auth_sessions`, `auth_device_sessions` | Startup + daily scheduled expiration sweeps; lazy cleanup on write; 60s in-memory read-through LRU cache |
| **External playback links** | `media_access_links` | Preserve issued links across restarts until expiry or revocation. A bounded read-through cache serves repeated Range requests. Limit each hit to the stored expiry and invalidate it on revocation or credential reset. |
| **Resource identities** | `resource_roots`, `media_sources` | Permanent (scales with library) |
| **Catalog & review** | `catalog_works`, `catalog_provider_links`, `catalog_episodes`, `catalog_associations`, `catalog_associations_raw_numbers` | Permanent (scales with library) |
| **Catalog reviews & operations** | `catalog_reviews` (+ 20 child tables), `catalog_operations`, `catalog_operations_result_review_ids` | Pending reviews kept indefinitely; resolved/dismissed reviews older than **30 days** prune `proposals_*` child tables; `catalog_operations*` retain latest **90 days** (cap **2,000 rows**) |
| **Playback history** | `playback_progress`, `playback_completions` | Retain the 10,000 most recently viewed sources across all roots. Prune older viewed progress when opening the database and when adding a newly viewed source. Commit completion observations with progress updates and retain them for tracking delivery. |
| **Tracking state & intents** | `tracking_connection`, `tracking_intent_versions`, `tracking_operations`, `tracking_commands` | `tracking_operations` capped at **1,000 rows** (max 100 pending); `tracking_commands` retains latest **90 days** (cap **2,000 rows**); connection and intent versions permanent |
| **Metadata identities & pinned/detail snapshots** | `metadata_references`, `metadata_works`, `metadata_pins`, `metadata_snapshots` (`detail` and `relations` kinds only) | `metadata_references` and pinned/referenced snapshots are permanent; unpinned `detail`/`relations` snapshots capped at **2,000 rows** LRU; `accessed_at` flushed every **5 min** + shutdown |
| **Acquisition & downloads** | `acquisition_sources`, `acquisition_source_downloads`, `acquisition_feeds`, `acquisition_feeds_entries`, `acquisition_subscriptions`, `acquisition_authorizations`, `acquisition_watching_policy`, `acquisition_watching_members`, `acquisition_destination`, `acquisition_directories`, `acquisition_manual_episode_sources` | Retain feed entries with their validators across restarts, including entries that have rolled off the upstream feed. Preserve download inputs referenced by pending work. Active entities permanent; `acquisition_manual_episode_sources` pruned after **90 days** once unreferenced |
| **Acquisition history & candidates** | `acquisition_candidates`, `acquisition_candidates_reasons`, `acquisition_requests`, `acquisition_request_commands`, `acquisition_episode_claims`, `acquisition_transfers`, `acquisition_transfer_files`, `acquisition_transfer_file_targets` | Retire replaced candidates and exclude them from active selection. Keep skipped or retired candidates and their reasons for up to **90 days**, capped at **500 rows** per subscription, and preserve candidates referenced by download requests. Prune completed (`available`/`missing`) requests older than **90 days** once their claims and transfers are inactive. Retain command receipts for **30 days** after creation and preserve receipts for active requests. |
| **Preparation** | `prepared_artifacts`, `preparation_tasks` (+ 3 snapshot child tables) | `prepared_artifacts` reconciled with disk and missing sources every 2h; `preparation_tasks` retains active tasks, tasks linked to existing artifacts, and latest **30 days or 200** terminal tasks; live progress kept strictly in memory |

RSS polling sends conditional headers only when the matching local snapshot is available. A cache miss loads the durable snapshot or triggers an unconditional fetch. If a conditional response has no body and the snapshot is unavailable, retry without validators before marking the feed checked. Merge a fresh response with retained entries under the existing retention policy.

### 2.2 Move to Disposable Cache Database (`cache.sqlite`)

| Tables | Retention & Notes |
| --- | --- |
| `media_inspections` | Snapshot-based orphan cleanup + safety-net LRU cap of **50,000 rows**. One-time `ATTACH DATABASE` copy from `anishelf.sqlite` during upgrade before dropping the old table. When the disk cache is unavailable, import into the temporary cache for that process. |
| `metadata_artwork` | Paired with `<cacheDir>/metadata-artwork/` (WebP, up to 600px for covers and 1,440px for banners, shared **256 MiB** LRU budget). LRU order maintained purely in memory (seeded from file `mtime` on startup); `accessed_at` is no longer written on reads. |
| `tracking_list_snapshots` | One snapshot per provider account, retained across normal restarts. Reads can trigger a background refresh after **15 minutes** and continue serving the last snapshot while refreshing. If the cache is cleared, the next successful sync rebuilds the snapshot. |

### 2.3 Move to Pure In-Memory Storage (Drop Tables)

| Tables | Runtime Strategy |
| --- | --- |
| `metadata_snapshots` (`search` and `airing` kinds) | In-memory LRU caches retain **250** search entries up to **16 MiB** for seven days and **100** airing entries up to **8 MiB** for one hour. Each entry is limited to **1 MiB**. Existing provider freshness rules still determine refresh timing. |

### 2.4 Drop Retired Legacy Tables

- `subtitle_assets`, `subtitle_font_sets`, `subtitle_font_sets_warnings`, `subtitle_font_assets`: Unused in runtime code; drop via Drizzle migration.

---

## 3. Desktop Client Local Data (Electron)

The Electron profile directory (`profileDir`) is resolved from `--user-data-dir` or defaults to `userDataDir("anishelf")/desktop`.

| Path | Kind | Purpose | Target Disposition |
| --- | --- | --- | --- |
| `<profileDir>/server-origin` | File | Configured remote server origin | Keep in `userData` |
| `<profileDir>/desktop-preferences.json` | File | Tray, background, and startup preferences | Keep in `userData` |
| `<profileDir>/window-state.json` | File | Window bounds, maximized, and fullscreen state | Keep in `userData` |
| `<profileDir>/external-players.json` | File | Custom local external player commands | Keep in `userData` |
| `<profileDir>/device-sessions/<sha256(origin)>` | File | Device Bearer token encrypted with Electron `safeStorage` | Keep in `userData` |
| `<appData>/autostart/app.anishelf.desktop.desktop` | File | Linux XDG autostart entry | Keep (OS integration) |
| `<profileDir>/backend/` | Directory | Bundled local server `ANISHELF_DATA_DIR` | Keep in `userData`; bundled backend's `cacheDir` resolves to `<desktopCacheDir>/backend/` |
| `<profileDir>/offline-cache/` (`index.sqlite`, `media/`, `staging/`) | Directory + SQLite | User-managed offline videos, sidecar subtitles, and `positionMs` | **Keep in `userData/offline-cache/`**; enable SQLite `WAL` + `busy_timeout` on `index.sqlite` |
| `<profileDir>/logs/desktop-failure.log` | File | Overwritten crash diagnostic dump | Keep in `userData/logs/` |
| **Chromium disk cache** | Chromium cache | HTTP/media/code disk caches | **Redirect only Chromium's disk cache directory** to the `chromium/` subdirectory below `userCacheDir("anishelf-desktop", false)`, keeping `Local Storage` inside `userData` so renderer preferences remain intact |

---

## 4. Browser Persistent Storage (Web & Desktop Renderer)

### 4.1 `localStorage` (Persistent Across Restarts)

Normalize all keys to the `anishelf:` prefix (migrating `anishelf.external-players.v1` → `anishelf:external-players:v1`) and maintain an explicit client key registry for cleanup:

| Key | Scope | Purpose | Limit |
| --- | --- | --- | --- |
| `anishelf:theme` | Web + Desktop | Theme preference (`light`, `dark`, `system`) | Fixed |
| `anishelf:language` | Web + Desktop | Interface language preference | Fixed |
| `anishelf:playback-rate` | Web + Desktop | Player playback rate (`0.5`–`2`) | Fixed |
| `anishelf:playback-subtitles` | Web + Desktop | Subtitle toggle, language, and per-asset track | Fixed |
| `anishelf:playback-seek-step-ms` | Web + Desktop | Seek skip interval in milliseconds | Fixed |
| `anishelf:external-players:v1` (migrated from `anishelf.external-players.v1`) | Web only | Custom Web external player URL schemes | Max **30** entries |

### 4.2 `sessionStorage` (Tab-Session Only)

- `anishelf:anime-library:filters`: Preserves anime library filter query parameters within the current tab session.

### 4.3 Cookies

- `anishelf_session`: Web authentication session cookie (`HttpOnly`, `SameSite=Lax`, `Path=/`, `maxAge` = 30 days).

### 4.4 Service Worker & Cache Storage (Web Production PWA)

Configured via `vite-plugin-pwa` / Workbox in `apps/web/vite.config.ts`:

- **Workbox Precache**: Static assets matching `**/*.{js,css,html,svg,png,woff2}`, excluding `**/libmedia-player-*.js`.
- **Runtime Cache (`anishelf-pages`)**: `NetworkFirst` for non-`/api` navigation requests with `/index.html` fallback, bounded by `ExpirationPlugin` (`maxEntries: 50`, `maxAgeSeconds: 7 * 24 * 60 * 60`).
- **Runtime Cache (`anishelf-player`)**: `CacheFirst` for `**/libmedia-player-*.js` with `ExpirationPlugin` (bounded to keep only recent hashed bundles) so repeat player launches load immediately from local cache.

### 4.5 Browser HTTP Disk Cache & Response Optimization

- **Content-addressed artwork**: Serve via `sendCachedAsset` with `Cache-Control: private, max-age=31536000, immutable` and strong `ETag`.
- **Hashed static web assets**: Served by Caddy with `Cache-Control: public, max-age=31536000, immutable`.
- **Large read-only JSON endpoints (`anime-library`, `anime-detail`)**: Serve with Brotli/Gzip compression and revision-based `ETag` + `Cache-Control: private, no-cache` (`304 Not Modified` when unchanged).
- **All other API and media endpoints**: `Cache-Control: no-store`.

---

## 5. Target Storage Layout and Architecture

### 5.1 Directory Layout (`StorageLayout`)

Centralize all path resolution in `platform/` (`StorageLayout`) and inject exact resolved directories into modules rather than passing a raw `dataDir` string:

| Directory | Environment Variable | Default Resolution | Contents |
| --- | --- | --- | --- |
| **`dataDir`** | `ANISHELF_DATA_DIR` | System service or `root` (`uid === 0`): `/var/lib/anishelf`; user-level: `userDataDir("anishelf")` | Configs (`settings.json`, `*.yaml`), credentials (`auth.json`, `auth-session.key`, `tracking-credentials/`, `acquisition/*.json`), and main database `anishelf.sqlite` |
| **`cacheDir`** | `ANISHELF_CACHE_DIR` | System service or `root` (`uid === 0`): `/var/cache/anishelf`; user-level: `userCacheDir("anishelf")` | Safe-to-delete disposable caches: `cache.sqlite`, `metadata-artwork/`, `media-processing/` |
| **`preparedMediaDir`** | Derived from `dataDir` | `<dataDir>/prepared-media` | High-cost prepared/transcoded `.media` copies (excluded from disposable cache) |
| **`logDir`** | `ANISHELF_LOG_PATH` | System service or `root`: `/var/log/anishelf/anishelf.log`; user-level: `userLogDir("anishelf")/anishelf.log` | Rotating server logs |

> Note: O24 is an operator/infrastructure layout separation only; no user-facing cache-size dashboard or in-app cache-clear UI is included.

Reserve a dedicated directory for disposable server cache. Windows uses the platform cache location for `anishelf-cache` so the cache root sits outside the default data directory. A custom data directory without a cache override gets a separate cache keyed by its resolved path. A custom Desktop profile gets a per-profile subdirectory in the Desktop cache root. Before migration or cleanup, resolve physical paths (including existing ancestors) and reject a cache root that overlaps durable application storage, configured media roots, or desktop offline storage. Refuse to adopt a nonempty cache root of unknown ownership. Treat the fixed prepared-media directory as application-owned and reject a symlink at that path. Automatic cleanup acts only on recognized Anishelf files and job directories, preserves unknown entries, and never follows symlinks during traversal.

Operators can clear the entire server cache after stopping the backend and waiting for workers and SQLite connections to close. On restart, recreate the cache database and rebuild artwork and inspections on demand. Live media-processing workspaces belong to active jobs until shutdown or recovery.

### 5.2 Architectural Boundaries (Unify vs. Keep Modular)

| Concern | Decision | Implementation |
| --- | --- | --- |
| **Directory layout** | **Unify** | Single `StorageLayout` in `platform/`; modules receive only their assigned path(s). |
| **SQLite instances & lifecycle** | **Unify** | `app/bootstrap/database.ts` owns both `anishelf.sqlite` (durable) and `cache.sqlite` (disposable, auto-recreated if corrupted). |
| **File & cache primitives** | **Unify** | Reuse `platform/state-file.ts` for atomic private writes (`0o700`/`0o600`, temp + `fsync` + `rename` + cleanup) and add shared `platform/` helpers for bounded in-memory LRU and write-behind batch flushing. |
| **Schemas & repositories** | **Keep modular** | Each module keeps its own `schema.ts`, `repository.ts`, and `persistence.ts` ports per [Architecture](architecture.md#source-organization-and-dependency-boundaries). |
| **Database engine** | **Keep SQLite** | SQLite WAL fits embedded desktop and zero-ops self-hosted deployments. Revisit PostgreSQL only if multi-instance horizontal scaling or public multi-tenant SaaS becomes a requirement. |

---

## 6. SQLite Tuning, Write-Amplification Controls, and Artwork Compression

### 6.1 SQLite Pragmas and Maintenance

| Database | Pragmas & Maintenance |
| --- | --- |
| **Main DB (`anishelf.sqlite`)** | Keep `foreign_keys = ON`, `busy_timeout`, WAL and `synchronous = FULL` as the baseline. Benchmark `cache_size = -32000` and `temp_store = MEMORY` against peak memory and latency. On graceful shutdown, drain writers before `PRAGMA optimize` and `wal_checkpoint(TRUNCATE)`. |
| **Cache DB (`cache.sqlite`)** | WAL with `synchronous = OFF` for rebuildable data. Recreate a missing database. On confirmed corruption, close connections before replacing the database and its WAL sidecars. For lock contention, permission errors, I/O failures or a full disk, preserve the files, log the cause and bypass the cache where possible. |
| **Desktop offline DB (`offline-cache/index.sqlite`)** | Enable `journal_mode = WAL` and `busy_timeout`. |

Set `auto_vacuum = INCREMENTAL` before creating tables in a new main database. Read the existing mode on upgrade. Converting an existing database from `NONE` requires a full `VACUUM` after setting the mode. Schedule this separately from startup, with an exclusive maintenance window, a recoverable backup and space for the rebuild. Defer if these conditions are unavailable. Verify the resulting mode before scheduling bounded `incremental_vacuum` runs. [SQLite auto-vacuum](https://www.sqlite.org/pragma.html#pragma_auto_vacuum)

Moving the main database to `synchronous = NORMAL` under WAL can lose recently acknowledged transactions after power loss. Evaluate measured write savings and explicitly accept that durability change before adopting it. [SQLite synchronous modes](https://www.sqlite.org/pragma.html#pragma_synchronous)

### 6.2 Write-Amplification and Hot-Path Optimizations

- **Artwork LRU (`metadata_artwork`)**: Maintain LRU recency purely in memory, seeded from file `mtime` on startup; stop writing `accessed_at` to SQLite on artwork reads.
- **Metadata snapshot `accessed_at`**: Buffer updates in an in-memory `Map<id, number>` and flush in batches every **5 minutes**, before `prune()`, and on graceful shutdown.
- **Preparation live progress (`preparation_tasks`)**: Keep live progress/speed/ETA strictly in memory for polling; write to SQLite only on lifecycle state transitions (`queued` → `running` → `completed`/`failed`/`cancelled`).
- **Playback progress heartbeats (`playback_progress`)**: The client already saves every **15 seconds**. Keep direct server writes and measure transactions per playback hour and WAL bytes written. Consider batching only if measurements show a material reduction. Any later design must define the crash-loss window, preserve generation and sequence ordering across session replacement, expose the latest acknowledged position to history readers, and commit progress with its completion observation. Specify immediate flushes on pause, seek-end, episode switch, completion and orderly shutdown.
- **Authentication read-through cache**: Cache `auth_sessions` and `auth_device_sessions` lookups in a bounded in-memory LRU with **60-second** TTL; invalidate immediately on sign-out, password change, or device revocation.

### 6.3 Artwork Compression Policy

- On download (max input **5 MiB**), encode provider artwork as **WebP** before writing to `<cacheDir>/metadata-artwork/`. Cap cover width at **600px** and banner width at **1,440px**. Preserve the dimensions of smaller images.
- Include the banner variant in cache keys and browser URLs. Rebuild old banners from the provider on demand. A failed rebuild can serve the previous image with immediate browser revalidation. Old content-addressed links remain readable until LRU eviction.
- Check dimensions and decoded pixel count before allocating the image buffer. Bound concurrent decodes and the waiting queue. Limit inputs to **16 megapixels** and use the existing four download slots to bound concurrent decoding and encoding.
- Enforce a **256 MiB** total LRU disk budget.

---

## 7. Migration and Rollout Plan

All changes upgrade forward-compatibly without breaking existing installations. Downgrades to older executables require restoring a pre-upgrade `anishelf.sqlite` backup (per [Database Design](database-design.md#initialization-and-failure-handling)).

### 7.1 Concrete Migration Rules

| Item | Upgrade Behavior |
| --- | --- |
| `dataDir/cache/metadata-artwork/`, `dataDir/cache/media-processing/` | Rebuild in `cacheDir`. After prepared-media migration, remove only recognized artwork files and abandoned job workspaces within these named legacy directories. Remove directories only when empty. |
| `dataDir/cache/prepared-media/` | Migrate registered artifacts into the fixed `<dataDir>/prepared-media/` directory before orphan reconciliation or worker startup. Use the publication and recovery rules below. |
| `acquisition/source-cooldowns.json` | Keep the file. Restore future deadlines before issuing upstream requests and discard expired entries. |
| `media_inspections` | Perform a one-time `ATTACH DATABASE` copy from `anishelf.sqlite` into `cache.sqlite` during upgrade before dropping the table from `anishelf.sqlite`. |
| `metadata_artwork`, `tracking_list_cache*`, retired `subtitle_*` | Earlier migrations dropped these tables. Artwork is rebuilt in `cache.sqlite`. |
| `tracking_list_snapshots` | Add the account snapshot table. The next successful sync populates it. |
| `metadata_snapshots` | Delete unpinned, unreferenced `search` and `airing` rows in Drizzle migration; retain all pinned/referenced rows and `detail`/`relations` snapshots. |
| Deployment templates (`compose.yaml`, Quadlet) | Default container `ANISHELF_CACHE_DIR` to `/var/cache/anishelf`. Existing unedited Compose files keep working seamlessly; updated templates add an optional `anishelf-cache:/var/cache/anishelf` volume. |

### 7.2 Prepared Media Publication and Recovery

For new jobs, keep scratch files in the processing workspace and write the final temporary output on the prepared-media filesystem. Check free space and preserve the configured reserve on every filesystem that receives output. Validate and sync the output, atomically rename it to the artifact filename, sync the destination directory, then expose the artifact to readers.

Use the same publication rules during migration. For a cross-device move, keep the source while copying into a private temporary file on the destination filesystem. Verify the registered size and copied contents, sync the file, rename it and sync its directory before removing the source. On restart, recognize an already published, verified destination and finish the interrupted move. Preserve the source on a conflicting destination, insufficient space or verification failure. Log the artifact ID, stage and outcome so a retry can resume before reconciliation.

### 7.3 Phased Implementation Order

1. **Phase 0 — Measure the baseline.** Use the same library, machine and workload for cold startup, completed scan, single-file update and concurrent cover requests. Record elapsed time and peak and settled server RSS, JavaScript heap and external buffer usage. Include a large-library run to capture the transient allocation when the resource index copies its maps for a small update. Record library size, concurrency, transaction count and WAL bytes written during a fixed playback session.
2. **Phase 1 — Separate storage and verify recovery.** Introduce `StorageLayout`, the fixed prepared-media directory, and the disposable database. Migrate inspections, artwork and prepared files under the rules above. Redirect desktop Chromium disk cache and update Compose and Quadlet templates. Run the upgrade and cache-clear acceptance checks before enabling further optimizations.
3. **Phase 2 — Apply retention and bounded caching.** Implement the retention rules in Section 2, including expiration sweeps and removal of retired subtitle tables. Move eligible tracking and metadata snapshots to memory. For each new in-memory cache, document total capacity, maximum entry size, concurrent loads, eviction and miss recovery. Coalesce simultaneous loads of the same key. Choose limits from Phase 0 measurements and repeat the workloads with the caches populated.
4. **Phase 3 — Tune measured hot paths.** Evaluate the SQLite settings and write reductions in Section 6 independently. Implement artwork compression, HTTP validators and compression, Workbox limits, desktop offline DB WAL and browser key migration. Compare each performance change with the baseline before selecting defaults.

### 7.4 Upgrade and Cache-Clear Acceptance

- Upgrade an existing installation with prepared copies, pending operations and unknown files in legacy storage. Verify playback through existing artifact IDs and preservation of the unknown files. Exercise separate cache and data filesystems during ordinary preparation. Interrupt a cross-device migration during copying and again after publication. Retry with insufficient destination space, then restore space and confirm recovery.
- Stop the backend, remove its disposable cache directory, then restart. Verify credentials, library associations, viewing history and pending operations survive. Play an existing prepared copy, resume pending work and request artwork and a media inspection to confirm both caches rebuild.
- Restart with an unexpired media link, an active upstream cooldown and a retained RSS entry absent from the latest upstream response. Verify the link still serves authorized Range requests, polling observes the deadline, and the retained entry remains available. Exercise both a conditional feed hit and a missing snapshot.
- Exercise confirmed cache corruption, lock contention, a read-only cache directory and a full disk separately. Verify that only confirmed corruption triggers replacement and that diagnostic logs identify the failure and recovery action.

---

## 8. Deferred Optional Capabilities

The following items are intentionally excluded from the current O24 implementation scope and tracked as **Optional** in [Requirements](../requirements.md):

- **Online database hot backup** ([O27](../requirements.md#online-database-hot-backup-o27)): Exporting consistent `anishelf.sqlite` snapshots via `db.backup()` without stopping Backend.
- **Persistent client query cache via IndexedDB** ([WI21](../requirements.md#persistent-client-query-cache-wi21)): Allowlisted TanStack Query + IndexedDB persistence for read-only library/detail views on slow/WAN networks.
- **In-memory hot-read LRU caches for inspections and artwork bytes** ([WI22](../requirements.md#hot-read-in-memory-lru-caches-wi22)): Bounded server memory LRU for deserialized `media_inspections` and hot artwork buffers if profiling shows a need.

## 9. Local Baseline and Comparison

Build Backend with `npm run build --workspace @anishelf/backend` and run
`npm run benchmark:persistence --workspace @anishelf/backend`. The benchmark uses
a temporary data directory, 5,000 library files, 12 concurrent synthetic cover
requests, and 240 playback heartbeats spaced 15 seconds apart in simulated playback
time. Its JSON includes elapsed time, peak and sampled RSS, heap and external buffers,
artwork bytes, transaction count and WAL growth. To compare with another checkout,
set `ANISHELF_BENCHMARK_BACKEND_DIR` to its built Backend `dist` directory and keep
that checkout's migrations alongside the build.

A local comparison on Linux with Node 26 used the same inputs on the pre-O24 and O24
builds. The results describe this fixture and process run.

| Scenario | Before | O24 |
| --- | ---: | ---: |
| Backend ready | 1,137 ms | 1,147 ms |
| Cold scan complete | 1,427 ms | 1,431 ms |
| Cold scan peak RSS | 282 MiB | 288 MiB |
| Single-file index update | 2 ms | 2 ms |
| Concurrent cover workload | 30 ms | 76 ms |
| Concurrent cover peak RSS | 265 MiB | 303 MiB |
| Cached cover data | 171,228 bytes | 6,144 bytes |
| Playback transactions | 240 | 240 |
| Playback WAL growth | 1,977,600 bytes | 1,977,600 bytes |

WebP trades decode and encode time and native memory for smaller cache files. The
workload uses a flat 1,200 × 800 test image, so the size ratio depends on real cover
content. In a separate warm-cache comparison, 12 requests completed in 4 ms before
O24 and 6 ms with O24, with zero upstream requests in both cases. An unchanged
projected detail schedules a recency touch without saving or pruning snapshots.

Run `npm run benchmark:persistence --workspace @anishelf/backend -- --sqlite`
to compare SQLite settings independently. Set `ANISHELF_BENCHMARK_WORK_DIR` to
a directory on the volume being measured. Each trial uses a fresh copy of the
same main database with 12,000 metadata snapshots, 20 read and sort samples, and
240 direct playback commits. Each row changes one setting from the baseline.

| SQLite setting on Btrfs | Point reads, median | Sort, median / p95 | Total commit time | Sampled RSS increase |
| --- | ---: | ---: | ---: | ---: |
| Baseline | 4.99 ms | 17.78 / 22.78 ms | 824.58 ms | 22.6 MiB |
| `cache_size = -32000` | 4.83 ms | 17.34 / 22.90 ms | 801.20 ms | 22.8 MiB |
| `temp_store = MEMORY` | 4.79 ms | 17.54 / 22.39 ms | 851.79 ms | 22.6 MiB |
| `synchronous = NORMAL` | 4.83 ms | 17.63 / 21.78 ms | 20.39 ms | 22.9 MiB |

All four trials grew the WAL by 1,977,632 bytes. The observed read savings were
small enough to retain the existing pager and temporary storage settings. The
main database keeps `synchronous = FULL` for durability and commits each accepted
playback heartbeat directly.

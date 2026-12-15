# Persistence

SQLite and Drizzle remain the persistence mechanisms. The initial migration
`0000_relational_schema` creates the original 78 business tables.
`0001_snapshot_payloads` replaces thirteen metadata collection tables and detail
columns with a JSON projection and adds durable media inspections.
`0002_anime_work_information` centralizes current work summaries and removes
the Catalog and per-account Tracking description copies.
`0037_storage_separation` separates rebuildable caches and ephemeral runtime state
from durable data: the main database (`anishelf.sqlite`) now has **30 durable business tables**,
while the independent disposable cache database (`cache.sqlite`) has **13 cache tables**.
Drizzle’s journal is infrastructure.
SQLite `user_version = 1` identifies this supported database family.

Generate all durable schema migrations (`apps/server/migrations/*.sql`,
`apps/server/migrations/meta/*_snapshot.json`, and `meta/_journal.json`) via Drizzle Kit
(`npm run db:generate --workspace @anishelf/backend -- --name <migration_name>`) after editing
Drizzle table definitions. Do not hand-write migration SQL or journal entries so snapshots stay
in sync for subsequent migrations.

Persistence is required by Anime, Media, Playback and Acquisition assembly. A database startup
failure blocks startup; module combinations without persistence are not supported.

Business tests can use `ApplicationDatabase.openMemory()` for isolated, ephemeral
SQLite connections. They run the same schema migrations and repository assembly
as disk databases. Disk-backed tests remain responsible for migration upgrades,
WAL behavior and persistence across connection restarts. Application startup
continues to use the disk-backed `openDatabase()` path and its existing logs.

## Record Ownership

### Durable Main Database (`anishelf.sqlite` — 31 Tables)

| Table | Relational representation |
| --- | --- |
| `resource_roots` | Opaque scope identity and creation time |
| `media_sources` | Scoped source identity, resource-root foreign key and lookup indexes |
| `auth_device_sessions` | Device ID and label, hashed bearer credential, password fingerprint and expiry (web sessions and media access links live strictly in memory) |
| `metadata_references` | Identity owns permanent one-to-one project/source references that survive cache eviction |
| `catalog_works` | Local identity, mapping revision and creation/update times; descriptive fields come from Metadata |
| `catalog_provider_links` | Local work foreign key, loose `snapshot_id` reference (survives cache clearing) and unique project metadata work ID |
| `catalog_episodes` | Work foreign key, unique episode identity, constrained kind and provenance |
| `catalog_associations` | Explicit primary key, unique source/episode association, foreign keys and inline JSON `raw_numbers` |
| `catalog_reviews` | Source foreign key, decision/revision, work/snapshot evidence and decision timestamps (full `IdentificationResult` JSON lives in `cache.sqlite` `catalog_review_results`) |
| `playback_progress` | Source identity, position/duration/generation/sequence checks and history index; memory-first write-behind buffer flushes every 60s and on lifecycle boundaries |
| `playback_completions` | Source-bound pending/retryable delivery observations; terminal `accepted`/`ignored` rows are deleted immediately |
| `tracking_connection` | One constrained row with the saved cloud account and its credential generation, plus the Local selection and active backend generation |
| `local_tracking_entries` | One durable viewing record per work key with status, cumulative progress, timestamp and a retained display title when available |
| `tracking_bindings` | Durable user-confirmed cross-provider tracking bindings keyed by `(source_key, target_provider)` with optional `episode_offset` |
| `tracking_intent_versions` | Composite identity and nonnegative manual version |
| `tracking_operations` | Account/media identity, revision, origin, delivery/retry state, baseline, desired fields, attempted payload, episode baseline, target and remote-state columns (settled rows pruned after 1 day) |
| `acquisition_sources` | Durable source ID, binding JSON, enabled flag and failure count (snapshots live in `cache.sqlite`) |
| `acquisition_subscriptions` | Nullable resolved evidence identity, typed source definition, optional Watching creation provenance, fixed starting episode, enabled flag, revision and nullable error (discovery diagnostics live strictly in memory) |
| `acquisition_authorizations` | Subscriptions-owned accepted source/episode scope, destination revision and connection generation |
| `acquisition_watching_policy` | One `default` typed JSON configuration/grant snapshot with policy revision, enabled state, accepted account/source/profile/destination generations and applied snapshot |
| `acquisition_watching_members` | Normalized account/work primary key, member revision, manual pause/exclusion, owned subscription revision, grant ID, frozen starting episode, decision and retry deadline |
| `acquisition_destination` | One constrained `default` row with scope, path, revision, connection generation and verification flags |
| `acquisition_directories` | Work primary key and unique stable directory |
| `acquisition_manual_episode_sources` | Uploaded `.torrent` metadata and payload; binary `content` is cleared immediately once all sibling requests pass submission |
| `acquisition_requests` | Request lifecycle, authorization, chosen release and retry state (completed `available`/`missing` history pruned after 24 hours once claims/transfers settle) |
| `acquisition_episode_claims` | Provider-qualified work and regular episode, accepted metadata target, optional managed transfer and import state |
| `acquisition_transfers` | Connection-scoped torrent identity, durable downloader owner, captured destination, selection revision and observed file snapshot |
| `acquisition_transfer_files` and `acquisition_transfer_file_targets` | File path, optional downloader index and size, role, local evidence, import outcome and accepted episode targets |
| `preparation_tasks` | Active (`queued`/`processing`/`cancelling`) and artifact-linked (`ready`) preparation specifications stored with a single `extended_snapshot` JSON document; live progress and `failed`/`cancelled` terminal history live strictly in memory |
| `prepared_artifacts` | Artifact identity, task provenance, positive size, MIME type and actual output inspection snapshot paired with `<dataDir>/prepared-media/` |

### Disposable Cache Database (`cache.sqlite` — 13 Tables)

| Table | Cache representation |
| --- | --- |
| `media_inspections` | One JSON FFprobe result per scope/file, source version and format version; fronted by a 5,000-entry memory-first LRU |
| `metadata_artwork` | Scalar asset attributes, nonnegative size and LRU metadata paired with `<cacheDir>/metadata-artwork/` and a 24 MiB hot-read memory LRU |
| `metadata_snapshots` | Cached `detail`, `relations` and `episodes` provider snapshots (`search` and `airing` live purely in memory; `metadata_pins` lives purely in memory) |
| `metadata_works` | Memory-first (`Map`) shared work summary index with alias titles and current detail snapshot reference |
| `tracking_list_snapshots` | Memory-first (`Map`) per-account remote viewing list snapshot in JSON |
| `catalog_review_results` | JSON `IdentificationResult` payloads keyed by review ID (`proposals` stripped once decided) |
| `acquisition_source_snapshots` | Cached per-source feed/indexer snapshot JSON |
| `acquisition_feeds` and `acquisition_feeds_entries` | Feed validators (`etag`, `last_modified`), poll schedules and ordered retained entries |
| `acquisition_candidates_cache` | Memory-first active poll candidates per subscription work key |
| `acquisition_source_downloads` | Memory-first LRU (max 10,000 rows) caching resolved download descriptors |
| `id_mapping_datasets` | Sync validators (`etag`, `last_modified`), schedules and failure state per offline ID mapping dataset |
| `id_mapping_edges` | Normalized directed cross-database ID mapping edges with optional season and episode offset metadata |

Repository mappers expose domain objects; database record types remain inside infrastructure.
Metadata projections, review results, preparation snapshots and FFprobe results are immutable documents that the
application reads as a whole. They use JSON rather than child-table mappers; their
identity, retention and invalidation fields stay relational. Mutable state transitions and queried relationships retain explicit columns and constraints.
Short-lived HTTP command deduplication receipts (`catalog_operations`, `tracking_commands`, `acquisition_request_commands`),
web sessions (`auth_sessions`), media access links (`media_access_links`), snapshot pins (`metadata_pins`),
subscription discovery diagnostics and source cooldowns live purely in memory.

## Preserved Semantics

Source/root primary keys, episode identities, accepted download reservations,
manual intent versions, device sessions and prepared media artifacts survive normal process restarts and cache clears.
Download intents distinguish subscription and one-off authorization. Existing rows
migrate to subscription origin; one-off rows have no subscription revision and
persist their profile fingerprint, source generation and discovery diagnostics as
one validated JSON document. Their discovering state and episode reservation
survive restarts before any release has been selected.

Migration `0027_acquisition_claims_and_transfers` splits single-episode intents
into requests, episode claims and managed transfers. A partial unique index
enforces one live claim per provider-qualified work and episode. A separate
index scopes torrent ownership to a downloader connection. Confirmed failures release the claim while
retaining request history. Uncertain submissions keep their original owner
and resume through readback. Backfilled files require a previously verified
local source identity within the captured destination. A subsequent verified
observation can fill the file index and size.

Provider-qualified identities remain opaque text. Catalog episode numbers remain
text because their domain permits more than integer download episode positions.

Each account list header, its viewing entries and imported Metadata summaries replace
atomically. Partial account/search summaries cannot replace complete details. Metadata and
recognition snapshots retain their version ownership; collections do not become
shared mutable records. Recognition comparison uses canonical content fingerprints
so column reconstruction order cannot create new review revisions.
Preparation progress writes update state columns without replacing immutable plans.
Playback observation context remains opaque across the consumer-owned module port;
its required version-2 fields are persisted explicitly. There is no legacy token
fallback. Session serialization is confined to the session-plugin port;
the database stores authentication and cookie attributes as columns.

The unused duplicate provider wire payload (`metadata_snapshots.raw`) is removed.
It has no application read consumer; selected normalized metadata and its field
availability remain durable. This is an intentional removal of redundant diagnostic
payloads, rather than moving them into a differently named text/blob column.

## Initialization and Failure Handling

An empty database applies committed migrations transactionally. Existing format-1
installations apply `0001_snapshot_payloads` once. This upgrade reconstructs ordered
metadata payloads, preserves snapshot IDs, failure metadata, pins and Catalog
foreign keys, then removes obsolete metadata tables. Foreign-key enforcement is
suspended only around migration table rebuilding and restored before integrity
checking and repository construction. Normal operation enforces foreign keys.

The `0002` upgrade first seeds account/local summaries and then selects complete
detail snapshots in fetched-time order. Migration-scoped identity functions preserve
encoded opaque provider IDs, including Unicode, slashes and colons. It removes the
two obsolete title tables and descriptive columns from Catalog/Tracking only after
seeding their replacement. Existing local IDs/revisions, episodes, decisions,
snapshot IDs/pins, tracking progress, commands and Acquisition records survive.
`metadata_works.detail_snapshot_id` references the current complete document;
Catalog metadata links retain their confirmation evidence. The current summary is
a Metadata-owned query index, not another independently refreshed business copy.
Current detail snapshots are durable; LRU limits apply to unreferenced historical
snapshots. Confirmed decision evidence has a separate durable pin.

Unsupported format markers are rejected before migrations or WAL configuration;
existing records are preserved. `database.ready` logs readiness and
`database.unavailable` reports a startup-blocking failure without private payloads.
Back up a stopped installation before upgrading. Older executables require their
matching database backup. See [Database Migrations and Backups](../guide/operations.md#database-migrations-and-backups).

The O24 migrations import media inspections into `cache.sqlite`, discard rebuildable artwork indexes and tracking list rows, and retire the old subtitle tables. The main database keeps viewing history, metadata evidence with pins or durable references and pending work. See [Storage Layout and Migration](persistent-data.md#7-migration-and-rollout-plan).

## Tracking Persistence and Submission

The cloud list snapshot holds account-scoped membership and the provider's
next-episode hints. After generation and mutation checks, Tracking publishes
the complete list before forwarding source observations to Metadata. A failed
summary write leaves the new list readable. An incomplete provider response
leaves the previous list in place. Local saves its fallback title with the
viewing state and keeps it when a later update has no cached description.
The membership reader and Watching revision calculation use the account
snapshot independently of the shared summary index.

```mermaid
flowchart LR
    Manual[Manual viewing command] --> Intent[Durable revisioned intent]
    Auto[Playback observation] --> Intent
    Intent --> Read[Read remote baseline]
    Read --> Compare{Already applied or changed?}
    Compare -->|already applied| Done[Confirmed]
    Compare -->|conflict| Choice[User decision]
    Compare -->|safe to submit| Write[Absolute provider update]
    Write --> Reconcile[Confirm or reconcile uncertain result]
    Reconcile --> Done
    Choice --> Intent
```

| Stored state | Purpose |
| --- | --- |
| Account generation | Fences credentials, reads and in-flight delivery after account changes |
| Manual intent version and command receipts | Preserve user ordering and deduplication across restart/pruning |
| Baseline, desired fields, immutable attempt | Retry or reconcile without replacing unrelated remote fields |
| Confirmed list and pending intent | Keep remote truth separate from requested changes in the UI |

Targets must resolve to confirmed, unambiguous Catalog mappings matching the
connected provider (AniList or Bangumi). Automatic observations also capture
account/manual versions. Bangumi Tracking connects via a personal access token
and maps subject collections plus regular-episode collections: automatic
completions advance a continuous main-episode sequence, while manual progress
edits update the main-episode range and preserve special-episode marks (Bangumi
does not support `rewatching`). A remote write already accepted cannot be
recalled; neither AniList nor Bangumi provides atomic conditional mutations, so
concurrent remote edits between read and write remain possible.

## Verification

`database-normalization.test.ts` exercises all normalized record families and
reopens the database to verify ordered collections, optional/null semantics,
metadata, recognition, task specifications, observations and sessions. It compares
every declared table's columns with the initialized database and checks primary keys,
foreign keys and the deliberate metadata, summary-title, inspection and acquisition-selection JSON documents. Additional fixtures reject
invalid state/singleton/version/size values and verify that unsupported-format
rejection preserves existing data. `metadata-migration.test.ts` starts from the previous schema and verifies ordered
payloads, booleans, nulls, provider identities, snapshot pins, references and repeated
startup. `anime-work-information.test.ts` verifies opaque-identity migration, deleted duplicate
columns, account isolation, partial/detail precedence and immediate shared summary
updates without mapping revision changes. `anime-detail.test.ts` covers combined
HTTP reads, provider failure and account generation fencing. Inspection tests verify
restart reuse, version invalidation and cleanup.

These are local schema and application regressions. They do not establish
production-data acceptance or a database load benchmark.

Acquisition candidate `selection` is a small JSON decision snapshot (profile identity,
level, first-seen/eligible times and effective seed count), read as a whole rather
than queried by JSON paths. Feed seed observations and subscription profile IDs
remain columns; candidate identity/status and episode are also columns.


Migration 0011 adds acquisition_subscriptions.discovery, a nullable JSON snapshot of
the last background source-discovery check. It contains a check timestamp and bounded
provider attempts (safe outcome/code/reasons and coverage flags). Each check replaces
the previous snapshot; subscription deletion removes it. Credentials, raw responses
and download locators are excluded. It survives restart and successful binding but
is reset when a new automatic scope is saved. Ordinary detail responses omit it;
explicit diagnostics reads return it.

### Project metadata identities

Migrations `0013`–`0015` introduced permanent project identities and converted Catalog
references. Migration `0019_isolated_external_works` removes historical cross-source
identity groups. It validates canonical membership and one entry per provider before
changing records, then splits each group in the migration transaction. Invalid identity
registries stop the upgrade without changing the existing records.

The first entry ordered by provider and provider ID retains the group's canonical ID
and Catalog links. Other entries regain their registered IDs; if a secondary entry's
old ID was the canonical ID now assigned to the primary entry, it receives a new UUID.
Each row then has `work_id = id`, enforced by a unique work-ID index. Runtime code
has no merge or alias-resolution operation. Split groups and counts are logged after
successful migration.

Current project summaries are rebuilt from each independent source index. If source
detail evidence was evicted, migration creates stale source-only details from the
source summary, leaving unsupported fields empty; missing source summaries receive
an explicit source/ID placeholder. A later refresh replaces this incomplete evidence.
Old combined snapshots, artwork evidence, pins and local confirmation records remain
unchanged. They are retained history, never interpreted as current source payloads.
AniList credentials, remote entries, queued updates, command deduplication and local
playback history are preserved.


Migration `0016_prepared_media_descriptions` adds `prepared_artifacts.info` as a
nullable JSON probe snapshot with a validity constraint. It preserves existing
rows, files and histories. New publication stores the validated output inspection;
old copies recover it once on demand. Ordered source audio provenance remains in
the immutable preparation snapshot and is paired with the actual output stream
order by the prepared-media catalog. Playback does not inspect execution settings.
Completed copies retain their original facts when encoding profiles change.

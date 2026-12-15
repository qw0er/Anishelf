# Backend module and integration refactoring plan

**Decision** — Retire both `apps/server/src/modules/anime/` and its
`external-works/` subtree. Promote the business owners to peers. Move Library,
Work Detail and Schedule into independent queries. Put AniList, Bangumi, offline
mapping adapters, Jackett and qBittorrent under `apps/server/src/integrations/`.

**Status** — P0, P1a–P1c, [P2](#p2-implementation-review), [P3](#p3-implementation-review), [P4](#p4-implementation-review), [P5](#p5-implementation-review), [P6](#p6-implementation-review), [P7](#p7-implementation-review) and [P8](#p8-implementation-review) implemented. See the [P0 and P1 review](#p0-and-p1-implementation-review).
This document supersedes the earlier Schedule-first plan. Source links describe
the initial design at `8e902f4b` with updated links for delivered changes. See the
[current architecture](architecture.md#delivered-anime-library-workflow),
[Acquisition design](acquisition.md) and [schedule requirements](../requirements.md#upcoming-airing-schedule-m11).

## Why change the boundaries

The former parent grouped product behavior by subject and data origin. Local
tracking, permanent identity, cached descriptions and provider protocols have
different lifetimes and failure modes. Their shared parent made it easy to
inject a whole subsystem where one capability would suffice.

Keep one deployable backend. Preserve existing public routes, client navigation,
durable identifiers, provider credentials, consent, rate limits and worker
behavior during migration. Add a dedicated Schedule contract. The server
directory changes do not require renaming `/api/anime/*`, the client feature
namespace, shared wire types or the stateless identification package. Discovery,
new providers and a redesign of RSS are outside this plan.

## Current behavior and failure modes

| Evidence in the current tree | Consequence |
| --- | --- |
| [AnimeLibraryQueries.list](../../apps/server/src/queries/library/application/library.ts) joins local and remote records, resolves bindings, schedules title and mapping work, computes resume and playback, sorts and paginates. | Calendar reads no longer trigger resume lookup, sorting or warm-up. |
| [MetadataAiringRanges](../../apps/server/src/modules/metadata/application/airing-ranges.ts) owns batch coverage and refresh. [MetadataApi.airing](../../apps/server/src/modules/metadata/public.ts) separately serves individual work pages. | Schedule chooses eligible keys and the requested window. |
| [Cloud membership](../../apps/server/src/modules/tracking/infrastructure/list-repository.ts) and [Local entries](../../apps/server/src/modules/tracking/infrastructure/local-repository.ts) read their own state. | Missing descriptions use the saved Local title or canonical work key. |
| [TrackingListReader](../../apps/server/src/modules/tracking/application/list-cache.ts) separates cached reads and refresh admission. | Library admits stale work on page one and checks generation directly across awaits. |
| [Schedule](../../packages/client-ui/src/features/anime/schedule/queries.ts) reads one window before [grouping broadcasts](../../packages/client-ui/src/features/anime/schedule/schedule.ts). | The request count is independent of Library pagination. |
| [App composition](../../apps/server/src/app/composition/providers.ts) constructs Tracking and binds viewing commands. [Database startup](../../apps/server/src/app/bootstrap/database.ts) opens Tracking separately. | Catalog reads cached descriptions through a bulk port and retains snapshot evidence through explicit capabilities. |
| [Sources ports](../../apps/server/src/modules/acquisition/sources/ports.ts) now isolate [Jackett](../../apps/server/src/integrations/jackett/create.ts). | P1b moved connection setup, query identity and content resolution behind the ports. Sources retains evidence and resumable publication. |
| [Torrent client contracts](../../apps/server/src/modules/acquisition/torrent-clients/public.ts) now exclude private downloader configuration. | P1c moved provider selection and settings routes into [composition](../../apps/server/src/app/composition/torrent-clients.ts). |

The [detail query](../../apps/server/src/queries/work-detail/description.ts) already reads
Catalog and Metadata independently. Preserve this behavior. Older statements in
the architecture overview about cross-source support require review against
current binding and enrichment behavior.

## Target layout

Paths below are relative to `apps/server/src/`. The directories group code by
ownership. They do not introduce a common repository, coordinator or service
locator. Keep module-specific `domain/`, `application/`, `infrastructure/`,
`http/`, `ports.ts`, `public.ts`, `persistence.ts` and `create.ts` only where used.

```text
app/
  bootstrap/                 process startup, database and HTTP host
  composition/               bind ports, register routes and own shutdown
  workflows/                 cross-module commands and recovery
  schema.ts                  explicit durable schema exports
modules/
  identity/                  reference registry, correspondence and evidence
  metadata/                  summaries, details, titles, episodes, artwork, airing
  tracking/                  Local and cloud accounts, membership, bindings, queue
  catalog/                   local works, episodes, associations and review
  identification/            parsing, matching, release assessment and proposals
  acquisition/
    sources/                 source evidence, scheduling, RSS and content ports
    torrent-clients/         neutral client contracts and connection lifetime
    subscriptions/           intent, discovery, profiles and selection
    watching/                opt-in automation and exclusions
    downloads/               reservations, submission, recovery and import policy
  playback/
  resources/
  media/
  system/
queries/
  library/
  work-detail/               description and lightweight status queries
  schedule/                  range, projection, dedicated HTTP contract
integrations/
  anilist/                   shared client, protocol and capability adapters
  bangumi/
  id-mapping/                dataset transport, decoding and lookup adapter
  jackett/                   configuration, provisioning, Torznab and content
  qbittorrent/               configuration, SDK, task and file translation
platform/
transport/
shared/
```

The final tree contains no `modules/anime`, `external-works`, `AnimeApi` facade,
aggregate anime persistence factory or forwarding barrels at the old paths.
Do not recreate those dependencies through `shared/`, a global provider registry
available to business code, or an umbrella application service.

## Ownership and dependency rules

### Business modules

| Owner | Decisions and state | Allowed collaborators through narrow ports |
| --- | --- | --- |
| Identity | Permanent project references, canonical source keys, offline candidates, verified correspondence, proof freshness and ambiguity | Mapping lookup and raw verification fields. No enriched work reads or account decisions. |
| Metadata | Source observations, immutable snapshots and pins, summaries, titles, artwork, relations, episodes, airing coverage and refresh | Identity evidence and registered metadata capabilities. No account, local availability or playback dependency. |
| Tracking | Active backend, accounts, generation, membership, progress, confirmed bindings, offsets, intents, synchronization and conflicts | Identity evidence and tracking capabilities. No Metadata persistence or Catalog access. |
| Catalog | Local IDs, confirmed mappings, episode/file versions, review decisions and availability | Resource identities, reference lookup and snapshot retention ports. No remote provider calls from repositories. |
| Identification | Parsing, matching, candidate ranking, episode proposals and release evidence | Validated resources, identity lookup and Metadata search/read ports. Returns proposals. Catalog commits decisions. |
| Acquisition | Watching consent, subscriptions, candidate choice, source history, reservations, transfer recovery and admission to import | Tracking membership, release assessment, resource validation, neutral source and torrent ports, verified import command. |
| Playback | Viewing history, completion, resume and playback sessions | Resource and media capabilities. A workflow submits eligible tracking changes. |
| Resources | Roots, source identity, publication revisions and file access | Storage and scanning facilities. Publishes revisions without calling a page query. |
| Media | Inspection, preparation, compatibility and artifacts | Resource access and media tools. No provider account policy. |
| System | Deployment and application settings | Settings storage and validation. Composition supplies narrow settings readers. |

Identity can report that two works correspond. Metadata decides whether the
evidence permits supplemental titles. Tracking decides whether a specific write
is authorized. Catalog decides which file belongs to which episode. Keep these
decisions separate even when they use the same evidence. Preserve user-confirmed
links, target checks and episode offsets. Matching titles alone never prove
identity. Apply offsets once at the source-to-target boundary.

### Import direction and runtime calls

```mermaid
flowchart TD
  Root[App composition] --> Q[Queries]
  Root --> W[Workflows]
  Root --> A[Integrations]
  Root --> B[Business modules]
  Q --> B
  W --> B
  B --> P[Consumer-owned ports]
  A -->|implements| P
  A --> X[External protocols]
```

The diagram shows source dependencies. At runtime a module can call an injected
adapter through its own interface. The adapter imports the consumer's port and
neutral value types. Business code never imports the concrete implementation.

| Caller | May use | Forbidden dependencies |
| --- | --- | --- |
| Module domain | Own values and pure shared types | HTTP, stores, SDKs, queries, workflows |
| Module application | Own ports and explicitly allowed peer capabilities above | Peer internals, service locator, integration constructors |
| Query | Public read capabilities, bulk lookups and explicit refresh admission | Another page query, storage writes, SDKs, direct repository joins |
| Workflow | Public commands and reads, scoped guards and cancellation | Private tables, duplicated domain rules, page response models |
| Integration | Consumer ports, protocol libraries and platform transport | Business orchestration, peer integration internals, app bootstrap |
| Composition | Factories, route registration, capability binding and lifecycle | Ranking, episode selection, freshness or write authorization |

Declare ports at their consumer. Bind cross-module ports in composition using
small adapters if public shapes differ. A call through a port must also be
acyclic at runtime. For example, Identity reads minimal source fingerprints
through a provider capability. Calling Metadata enrichment from Identity would
re-enter correspondence verification. Do not hide that loop behind an interface.

### Queries, workflows and composition

| Use case | Inputs | Output or side effect |
| --- | --- | --- |
| Library | Catalog index, cached descriptions, Tracking snapshot and bindings, Playback resume | Filtered and paged poster cards, stable ordering and quick play |
| Work Detail | Catalog, Identity, Metadata and separate Tracking and Acquisition status reads | Local or remote detail with independent lightweight status polling |
| Schedule | Active Tracking entries, resolved identities, Metadata range coverage, Catalog targets | Ordered broadcast rows for 14 local days |
| Tracking synchronization | Provider batch, generation and mutation guards | Confirmed membership plus optional descriptive observations delivered to Metadata |
| Automatic identification | Resource publication, Identification proposals, Catalog decisions | Idempotent association or Review, with cancellation on stale publication |
| Verified download import | Acquisition acceptance, Resources verification, Identification evidence, Catalog command | Association or Review with intent provenance and revision guards |
| Playback completion | Playback completion and eligible Catalog and Tracking targets | One authorized viewing command with replay protection |

Keep single-owner operations inside their module. Put only multi-owner sequencing
in named workflows. The module owning the state transition enforces its own
transaction and idempotency checks. A workflow cannot assume atomicity across
the durable database, disposable cache and external services.

Composition builds provider clients once, exposes capability-specific adapters,
opens repositories and binds modules before activating workers. Mount module,
query and integration configuration routes through explicit registrars. On
failure unwind initialized resources. On shutdown stop admission and producers,
cancel obsolete work, drain active clients and workers, then release shared
transports and stores. Each resource has exactly one shutdown owner.

## Integration boundaries

| Integration | Moves to the adapter | Stays with the consumer |
| --- | --- | --- |
| AniList and Bangumi | Provider SDKs, wire schemas, auth exchange, pagination, error mapping, source-specific IDs and timestamp conversion | Metadata refresh policy, Tracking account scope and write authorization, Identity verification rules |
| ID mapping | Download, parse, validate and index the external dataset | Identity decides confidence, conflict handling and whether evidence is sufficient |
| Jackett | Private configuration, bundled provisioning, connection, Torznab requests, XML, indexer health, provider cache and opaque content resolution | Sources controls evidence, generic pacing and collection lifecycle. Subscriptions owns search intent, history requirements, candidate selection and recovery. |
| qBittorrent | Private configuration, bundled setup, SDK sessions, HTTP configuration adapter, normalized task/file states, tags and transport errors | TorrentClients owns generation fencing, reuse and draining. Downloads owns intent, reservations, ownership requirements, reconciliation and import eligibility. |

Register capabilities individually. A schedule-only provider can implement a
range reader without a tracking account or search implementation. Reuse shared
provider pacing, cancellation and retry handling across capabilities. Keep
credentials and protocol payloads private to the appropriate account or
configuration boundary. The two acquisition adapters remain independent.

### Jackett and qBittorrent migration contracts

1. Replace the concrete Jackett dependency in Sources with search, history,
   content-resolution and connection-management ports. Split mixed files by
   responsibility. Keep normalized evidence, coverage and resumable publication
   in Sources. Move provider-specific page translation and cache keys into
   `integrations/jackett/`. Pass the shared request gate into the adapter so RSS,
   interactive search and background tasks retain existing limits and priorities.
2. Preserve configured and bundled setup, private file locations and permissions,
   source generations, per-indexer cooldown, partial results and opaque download
   references. A failed indexer must not turn partial coverage into an empty
   successful search. Never expose credential-bearing URLs to clients or logs.
3. Keep `TorrentClient`, normalized tasks, probes, errors and connection management
   under Acquisition. Remove qBittorrent configuration types and provider factory
   exports from its public contract. Compose the concrete adapter and its private
   configuration routes in the app. Preserve SDK authentication, serialized
   credential changes and old-client draining after configuration changes.
4. Keep the durable intent ID as the opaque owner key. Preserve existing
   `anishelf` categories and `anishelf-<intent-id>` tags. A hash alone cannot prove
   ownership. Reconcile unknown submissions without automatically resending them.
   Only import verified, selected files after rechecking ownership, completion,
   staging isolation and destination identity. See the [transfer invariants](acquisition.md#torrent-client-boundary).

## Data flows and contracts

### 1. Tracking import

1. Fetch and validate the existing provider list in chunks. Keep the efficient
   summary and next-episode selection in the upstream request.
2. At the adapter boundary split the result into membership records and optional
   source observations. Membership contains the remote entry ID, canonical work
   key, status, cumulative progress and update time. Preserve Local's durable
   fallback title independently of metadata availability.
3. Before publishing membership, verify generation and mutation revision. Commit
   only a complete, validated list. Preserve the previous snapshot on provider
   failure. Have the synchronization workflow forward observations to Metadata with their
   original fetch time. A cache write failure must leave valid membership readable.
4. Read membership without querying the Metadata store. Consumers join summaries
   by canonical key. Use saved titles or a stable identifier when data is absent.
   Apply any required response decoration at the HTTP or query boundary. Preserve
   tracking entry, account, automation and queue contracts throughout migration.

Keep observation ingestion idempotent. Reject older observations and prevent a
partial list summary from erasing richer details. Never copy credentials, account
membership or progress into a shared metadata cache.

### 2. Metadata reads and refreshes

| Proposed capability | Semantics |
| --- | --- |
| `summaries.readMany(keys)` | Read cached descriptions, including explicit misses, without network activity. |
| `summaries.ingest(observations)` | Validate provenance and update the shared index using existing precedence rules. |
| `airing.readMany(keys, window)` | Return cached episode observations, coverage, freshness and failures by source. |
| `airing.requestRefresh(keys, window, reason, signal)` | Coalesce work, respect cooldown and cancellation, and report pending state. |
| `tracking.readSnapshot(generation)` and `tracking.assertCurrent(generation)` | Read confirmed state or check identity without starting synchronization. |
| `catalog.playableEpisodes(targets, revision)` | Resolve exact episode and version targets in bulk. Return unavailable or ambiguous results explicitly. |

Use focused TypeScript interfaces and the existing provider contracts. Introduce
only the methods needed by the consuming phase. Split cache reads from refresh
admission. A page may retain automatic refresh on open by explicitly requesting
it at its application boundary. A cached read, pagination step or generation
check must never start provider I/O.

Metadata owns the following airing rules.

- Normalize provider seconds to epoch milliseconds once. Key observations by
  source work and episode identity. Preserve source, fetch time and precision.
  Keep individual historical pages and batch range coverage distinct.
- Prefer the newest valid exact observation for an episode. A complete range
  supersedes older hints within its coverage, including removed or postponed
  episodes. A partial page or failed batch cannot certify an empty window.
  Publish complete pages together per source. Retain the last successful
  coverage on failure and label it stale. Never extrapolate future episodes.
- Preserve the existing 15-minute freshness interval initially. Respect provider
  retry deadlines and reuse the existing limited client. AniList currently sends
  up to 500 IDs per batch and reads up to 50 airings per page. Bound pagination
  and reject unexpected IDs, invalid times and non-advancing pages.
- Keep public source observations separate from private projections. Scope
  pending work and private results by account or Local scope, generation,
  active keys and window. Cancel obsolete work on account change and shutdown.
  Ignore late completions after invalidation. Bound every in-memory cache.
- The enrichment coordinator continues to own capability-specific supplemental
  reads. Keep the batch path independent of per-work enrichment. Unsupported
  sources return an explicit capability result without a per-title request loop.

### 3. Schedule

Add `GET /api/anime/schedule` and an explicit refresh command. Define them in
shared contracts before switching clients. Use the current generation guard and
the client's local midnight boundaries in epoch milliseconds. Validate the
half-open interval from today's midnight to midnight on day 15. Calendar
arithmetic must accommodate daylight saving changes and client/server time-zone
differences. Keep local labels and date grouping in the client.

1. Read Watching and Rewatching once, including remote-only works. Respect Local
   scope without requiring a cloud account. Return a distinct disconnected state.
2. Resolve approved bindings and episode offsets in bulk. Group eligible source
   keys by capability. Read cached summaries and airing coverage. Ask for missing
   or stale ranges once per provider batch through the refresh port.
3. Match each broadcast to the exact local episode. A single available version
   can play directly. Multiple versions lead to selection. Missing or ambiguous
   matches still allow browsing without an unsafe playback target.
4. Sort by time, then stable work key and episode. Recheck generation and catalog
   revision before publishing. Discard mixed snapshots and retry through the
   existing recovery policy.
5. Return a compact work dictionary and episode rows referencing its keys.
   Include window, generation, active count, provider capability, refresh state,
   last successful fetch time and partial failures. Rows carry source episode,
   projected episode, scheduled time, confirmation state and optional local
   target. Work descriptions include preferred title, artwork, progress and
   detail navigation identity. Exclude unrelated Library filters and resume data.

One calendar read should require one application request for the normal window,
independent of Library pagination. Background status checks and explicit refresh
are separate requests. If response size requires paging, use a schedule-specific
cursor tied to one snapshot. Keep next-episode hints visible during a cold load.
Separate future, elapsed-but-unconfirmed and already-aired entries. Retain the
current scroll position, detail return path, cached rows and keyboard focus during
refresh. Distinguish disconnected, unauthorized, unsupported, no active works,
no announcements and failed reads. A failed refresh must never look like an
empty calendar.

### 4. Library and Detail

Library reads the catalog index, cached tracking snapshot, resolved bindings and
title evidence. It filters and sorts before slicing, hydrating only the data
needed by each sort. Preserve full-set unwatched ordering, resume priority,
local-only browsing, title preference, pagination and quick play. Request title
and binding warm-up explicitly under the existing budgets.

Detail retains its single-work metadata, historical airing pages and separate
status query. Share title selection, identity translation and episode mapping
where semantics match. Move the existing [detail adapter](../../apps/server/src/queries/work-detail/http.ts)
into the Work Detail query boundary and preserve its route variants. Do not make status polling reload
descriptions or download diagnostics.

## Migration map

Paths start at `apps/server/src/`. Short anime paths omit `modules/anime/`. Each row
includes its tests, fixtures, mocks, registration and architecture rules.

| Current path or symbol | Final owner | Phase |
| --- | --- | --- |
| `modules/anime/external-works/{anilist,bangumi,adapters}` | `integrations/{anilist,bangumi}/`, with each adapter beside its protocol | P1a |
| `modules/acquisition/sources/jackett/` | `integrations/jackett/` and neutral Sources ports | P1b |
| `modules/acquisition/torrent-clients/qbittorrent/` | `integrations/qbittorrent/` and neutral TorrentClients ports | P1c |
| `external-works/id-mapping`, Metadata reference translation and correspondence | `integrations/id-mapping/` and `modules/identity/` | P2 |
| `external-works/metadata`, range cache and refresh in `anime-library/application/schedule.ts` | `modules/metadata/`, including its airing capability | P3 |
| `external-works/tracking` and tracking binding policy | `modules/tracking/`, with cross-owner synchronization in `app/workflows/` | P4 |
| `anime-catalog`, catalog availability helpers | `modules/catalog/` | P5 |
| `identification`, release assessment, recognition evidence | `modules/identification/` for analysis, Acquisition for acceptance and selection | P5 |
| `anime-library`, `modules/anime/queries.ts`, `app/anime-detail.ts` | `queries/library/`, `queries/schedule/`, `queries/work-detail/` | P6 |
| `workflows/`, `integration/identification-metadata.ts`, `release-assessment/ingestion.ts`, cross-owner viewing commands | Named workflows and narrow bindings in `app/` | P7 |
| Both aggregate factories, `sources.ts`, route and persistence aggregators, `AnimeApi` | Per-owner factories, contracts and schema exports, wired in `app/composition/` | P0–P8 |

## Delivery plan

Follow P0 through P8. Each phase ends with a working build, its own regression
evidence and a reversible change. Extract a consumer interface before moving its
implementation. Switch one caller at a time. Do not run old and new workers,
schedulers or external writes side by side. Compare pure projections on recorded
fixtures. The table above records the original paths.

### P0 — Baseline and dependency enforcement

- Inventory runtime calls, type imports, HTTP routes, schema exports, background
  workers, configuration files and shutdown order. Include bootstrap, CLI tools,
  deployment provisioning and tests outside the server workspace.
- Capture fixtures for all three queries, account switching, cache eviction,
  automatic identification, Watching, partial search and unknown submissions.
  Record provider requests, local requests, cache hits and latency. Document
  known defects separately from behavior to preserve.
- Add architecture fixtures for the new roots before the first move. Keep checks
  active over both layouts. Create the composition entry points incrementally.

**Exit** — Baseline tests pass and intentional forbidden imports fail. Record
client version support and the existing database and configuration layout.
**Rollback** — Revert new checks and scaffolding without changing runtime data.

### P1 — Extract provider integrations

Move each adapter behind consumer-owned ports in a separate reviewable change.
The current business directories can own those ports until their later move.
Keep the old factories as callers of composition-supplied dependencies only.

| Slice | Switch | Exit evidence |
| --- | --- | --- |
| P1a | Move AniList and Bangumi clients and adapters. Split registration by capability and bind shared clients in composition. | One limiter and transport lifecycle per provider. Mock a provider with only airing support. Metadata and Tracking work independently. |
| P1b | Move Jackett and update Sources construction, content resolution, HTTP configuration, provisioning, fixtures and manual tools. | RSS works without Jackett. Verify configured and bundled startup, pagination, cooldown, partial coverage, cancellation and resumable search. |
| P1c | Move qBittorrent and update TorrentClients construction, private settings routes, SDK fixtures and deployment wiring. | A fake downloader runs through neutral ports. Verify probe, reconfiguration, ownership, restart reconciliation and shutdown. No duplicate submission. |

**Rollback** — Restore the affected factory binding after draining the new
adapter. Preserve credentials, operation IDs, observed transfers, source evidence
and pending work. Reconcile unknown external outcomes before resuming workers.

### P2 — Establish Identity

- Move permanent reference lookup, proof validation, fingerprint expiry and
  correspondence into Identity. Put offline dataset access in its adapter.
  Preserve existing key encodings and schema object identity.
- Bind verification to minimal source fields. Replace Metadata and Tracking
  imports of each other's implementation with scoped evidence readers.
- Keep binding confirmation and permission to write in Tracking. Account for
  one-to-many mappings, offsets, ambiguous matches and unavailable datasets.

**Exit** — Existing work references round-trip unchanged. Ambiguous evidence
cannot authorize a write. Identity verification cannot re-enter enrichment.
**Rollback** — Restore lookup bindings without remapping IDs or deleting evidence.

### P3 — Promote Metadata and consolidate airing

- Move the Metadata module, routes, stores, artwork and snapshot lifecycle.
  Register narrow summary, title, episode, detail and airing capabilities.
- Transfer the batch cache, pagination validation, deduplication and refresh
  policy to Metadata. The caller supplies eligible keys, range and cancellation.
  Metadata never selects an account or invokes Tracking.
- Keep the existing Library route as the first consumer. Preserve source detail
  history and cold-start hints. Remove the previous range refresher at cutover.

**Exit** — Metadata works with no account or Catalog. Cached reads issue zero
external requests. Warm, cold and failed range reads preserve coverage semantics.
**Rollback** — Rebind the previous implementation with only one refresher active.
Retain immutable evidence and artwork references.

### P4 — Promote Tracking and separate membership

- Move Local and cloud backends, stores, connection settings, queue, commands
  and binding rules. Remove Metadata repository injection from both list stores.
- Implement the import flow above. Separate cached membership reads, generation
  assertions and synchronization. Update list, entry and automation consumers.
- Preserve Local atomic writes, cloud intent replay, generation checks,
  account suspension, exclusions and explicit Watching consent.

**Exit** — Evicting all descriptive summaries leaves membership, progress and
automation scope unchanged. A failed sync retains the previous complete list.
No stale operation can write to a different account.
**Rollback** — Restore the previous read adapter against the same durable
membership and operation records. Never replay acknowledged operations.

### P5 — Promote Catalog and Identification

- Move Catalog and its repositories. Replace direct Metadata repository access
  with bulk description projection and explicit evidence retention capabilities.
  Preserve local IDs, review revisions, source versions and confirmed mappings.
- Move Identification and release evidence evaluation. Keep parsing in the
  existing stateless package. Keep acquisition permissions and profile decisions
  in Acquisition. Expose exact-episode lookup separately from next unwatched.
- Supply resource and metadata readers through ports. Keep recognition batches
  and import commits behind the existing orchestration until P7.

**Exit** — Offline recognition fixtures, review, local-only browsing, episode
version selection and accepted release evidence retain their expected outcomes.
**Rollback** — Rebind the previous repositories and callers without rescanning,
reidentifying or regenerating durable records.

### P6 — Separate Library, Schedule and Work Detail

1. Add shared Schedule schemas, server query, HTTP routes and refresh command.
   Move the page, query keys, API and day grouping to
   `packages/client-ui/src/features/anime/schedule/`. Preserve `/schedule`,
   navigation, context restoration and generation-scoped invalidation.
2. Move Detail description and status reads independently. Preserve local,
   source-key and metadata-ID routes. Migrate Library with its own filters,
   sorting, pagination and explicit warm-up budgets.
3. Switch the Web and Desktop shared client. Retire Library's schedule flags,
   airing fields, polling and client page traversal once compatibility permits.
   If older clients still need them, translate at the HTTP boundary only.

**Exit** — Schedule works with Library HTTP disabled. Library and Detail work
without Schedule. A status poll does not reload descriptions. All three use
the same identity and authorization rules.
**Rollback** — Switch clients back while the previous contract is available.
Revert server contract removal before rolling back a dependent client.

### P7 — Move cross-module commands and lifecycle

- Move automatic identification, tracking import, viewing completion and verified
  download ingestion into named workflows where they span owners. Keep each
  domain transaction with its owner. Remove temporary factory dependencies.
- Replace `AnimeApi` consumers in bootstrap, Acquisition, Playback, route
  registration, tools and tests with the exact capabilities they require.
  Update `app/schema.ts` and database construction to use owner exports.
- Bind startup, cancellation and shutdown in composition. Test partial startup
  failure, credential replacement and shutdown during imports and transfers.

**Exit** — No runtime consumer needs an aggregate anime API. Only composition
selects concrete integrations. No worker starts twice or survives shutdown.
**Rollback** — Restore individual workflow bindings after draining replacements.
Keep revision, generation and ownership guards active throughout.

### P8 — Remove both aggregates and enforce the final graph

- Delete remaining old directories, forwarding exports, obsolete factory
  signatures and unsupported compatibility paths. Remove only shims whose
  recorded retirement conditions are satisfied. Keep required wire compatibility
  at the new transport boundary.
- Audit dynamic imports, scripts, workspace exports, test factories, deployment
  assets and Drizzle schema discovery. Update current architecture diagrams,
  Acquisition guidance and this plan's baseline links.
- Remove temporary architecture exceptions and reject reintroduction of either
  aggregate or embedded provider implementations. Run the complete matrix below.

**Exit** — Both aggregate roots and both nested acquisition adapter directories
are absent. No production import depends on the retired paths. Independent
module tests, packaging and upgrade checks pass.
**Rollback** — Revert the affected cleanup commit or rule. Do not roll back
durable user state to restore a directory layout.

## P0 and P1 implementation review

The implementation baseline is `11425812` (3.2.1). Web and Desktop use the
existing 3.2.1 server contracts, including remote Desktop connections. The
embedded server ships with Desktop. No older minimum version is specified in
[Clients](clients.md). These changes introduce no new minimum, wire adapter or
retirement window. Establish the oldest supported remote pairing before P6
removes any Library fields.

### Runtime inventory at P1

This table records the original migration baseline. P6 replaced the Library
calendar flags with dedicated Schedule routes. P7 moved ownership of shutdown
and registration into composition. Links point to the current owners.

| Boundary | Calls, state and lifecycle |
| --- | --- |
| Entry points | [Server bootstrap](../../apps/server/src/app/bootstrap/server.ts) binds the same modules for the server and local Desktop. The auth CLI enters through `app/bootstrap/auth-cli.ts` without creating providers. The Bangumi generator and Knip use the relocated OpenAPI files. |
| P1a | [Work providers](../../apps/server/src/app/composition/providers.ts) creates one client per provider. Metadata, Tracking and range reads register separately through the [registry](../../apps/server/src/app/composition/work-source-registry.ts). Protocol adapters use the consumer ports and domain types. External Works owns shutdown, including failed registration and Tracking startup. |
| Query routes | `/api/anime/library` still handles Schedule flags. Detail retains `/api/anime/details/{local,works,metadata}/…` and `/api/anime/status/:key`. The Metadata, Catalog and Tracking registrars keep their routes. No client navigation or shared contract changed. |
| P1b | [Source composition](../../apps/server/src/app/composition/sources.ts) injects Jackett into the shared request gate. RSS and public redirects reuse the validated public transport. Sources owns polling, cursors, retry and publication. Jackett owns the Torznab client, page cache, provisioning and connection. `/api/acquisition/sources` retains the connector settings and test routes. |
| P1c | [Acquisition composition](../../apps/server/src/app/composition/acquisition.ts) registers `/api/acquisition/qbittorrent` and passes only normalized downloader operations and lifecycle to Acquisition. The SDK and credentials stay with qBittorrent. Generation checks and draining stay in TorrentClients. Downloads owns submission, reconciliation and import. |
| Storage | [Schema exports](../../apps/server/src/app/schema.ts) remain Acquisition, Anime, Media, Playback, Resources and System. [Storage layout](persistent-data.md) retains durable `anishelf.sqlite`, disposable `cache.sqlite`, `tracking-credentials/<uuid>.json`, `acquisition/jackett.json` and `acquisition/qbittorrent.json`. Existing source binding discriminators, cursor keys, categories, tags and intent IDs are unchanged. No migration or data rebuild. |
| Deployment | Compose and Quadlet still supply the Jackett config and qBittorrent connection file through deployment settings. The one-shot initializers in `deployment/` keep their existing volume contracts. Manual transfer fixtures now import the isolated SDK factory from `integrations/qbittorrent/create.ts`. |
| Shutdown | [Lifecycle](../../apps/server/src/app/lifecycle.ts) closes Acquisition first. Watching stops admission, Downloads drains, subscriptions and Sources stop, then downloader connections close. Playback closes before Anime, Media and Resources quiesce. Anime drains Tracking, ID mapping, Metadata and shared clients. Media and Resources close before the database. |

### Fixture evidence

The [300-work fixture](../../apps/server/test/modules/tracking/tracking-list.test.ts)
ran against the baseline and the extracted adapters. It measures in-process
Library calls with a mocked batch reader, one active source, 50 works per page
and no broadcasts. Set `ANISHELF_REPORT_BASELINE=1` and run the test with
`--reporter verbose -t "300 active"` to report elapsed time. Timings are single
samples, not thresholds or live network measurements.

| Revision | Collection | Library calls | New provider batches | Schedule reuse | Elapsed |
| --- | --- | ---: | ---: | ---: | ---: |
| P0 | Cold | 6 | 1 | 5 | 11.38 ms |
| P0 | Warm | 6 | 0 | 6 | 6.04 ms |
| P1 | Cold | 6 | 1 | 5 | 11.59 ms |
| P1 | Warm | 6 | 0 | 6 | 6.19 ms |

Regression fixtures under `apps/server/test/` cover detail and status
(`app/anime-detail`), account fencing (`tracking-updates`), eviction
(`metadata/cache`), automatic identification (`catalog/identification`),
Watching (`watching-lifecycle`), partial search and cursor recovery
(`jackett`, `source-lifecycle`), and uncertain submissions (`reconciliation`).
The independent airing registration and replacement downloader fixtures exercise
the new boundaries. Architecture fixtures check both old and new module roots,
type imports, queries, workflows, composition and the shared client.

Known defects remain separate from the regression budget. Missing descriptive
cache entries can still hide cloud membership until P4. Calendar reads still
traverse Library and use a separate refresh policy until P3 and P6.

Backend baseline passed 1,629 tests. P1 passed 1,632 with the same 11 skips.
Architecture and release fixtures passed 11 tests. Deployment passed 37 installer
and three initializer checks. Five Linux-only checks were skipped on macOS.
No live transfer or browser end-to-end run was performed.

## P2 implementation review

[Identity](../../apps/server/src/modules/identity/public.ts) owns the permanent
reference registry, offline candidate selection, bidirectional proof checks,
fingerprints and expiry. [Database startup](../../apps/server/src/app/bootstrap/database.ts)
opens its repository once. The [application schema](../../apps/server/src/app/schema.ts)
exports the same Drizzle table instance as [Identity persistence](../../apps/server/src/modules/identity/persistence.ts).
The table name, indexes, UUIDs and provider keys are unchanged. No data migration,
wire change or compatibility shim was needed.

[Composition](../../apps/server/src/app/composition/work-runtime.ts) binds the
[dataset adapter](../../apps/server/src/integrations/id-mapping/create.ts)
to Identity's edge lookup. The adapter handles downloads, parsing, cache writes
and shutdown. An unavailable cache disables both reads and synchronization.
The resolver retains direct and bounded bridge candidates, ambiguity and
episode ranges. A candidate does not grant permission to write.

The [verification reader](../../apps/server/src/modules/metadata/application/verification-source.ts)
projects raw source evidence before enrichment. Identity sees provider keys,
search completeness, snapshot freshness, references, original titles, year,
format, episode count and start date. Tracking receives peer evidence separately
from target descriptions. It retains manual bindings, offsets and write checks.
Tracking's summary index still uses the Metadata repository through a local
port. P4 will separate membership from cached descriptions.

[Registry tests](../../apps/server/test/modules/identity/registry.test.ts) cover
table identity, round trips, separate source namespaces and disabled datasets.
[Correspondence tests](../../apps/server/test/modules/metadata/offline-correspondence.test.ts)
cover raw projection, reverse verification, episode alignment and fallback.
The architecture suite rejects Identity dependencies on peer business modules
and direct imports between Tracking and Metadata.

P2 passed the repository checks, backend build and all 12 architecture and
release tests. The backend suite passed 1,635 tests with 11 skips. The raw
projection fixture observed zero detail requests on a cached read and one
call each for explicit detail and search. The disabled dataset fixture
observed zero cache reads and zero fetches. Browser end-to-end and live
dataset tests were not run.

## P3 implementation review

[Metadata](../../apps/server/src/modules/metadata/create.ts) owns snapshots,
artwork, source details, titles, episodes and airing reads. Composition binds
its HTTP routes, Identity and persistence. Cloud list storage uses the cached
summary reader and validates source observations through the ingestion port.
P4 still needs to separate membership from summary availability.

Library requests a range refresh on the first page and reads cached coverage
on subsequent pages. The cache partitions batches by caller scope, canonical
work set, source and window. A changed revision or 15 minutes of age makes a
snapshot stale. A source publishes only after all its pages and batches pass
validation. Failures retain prior coverage and respect retry deadlines.
Historical detail pages keep their separate cache and cannot certify a range.

[Range tests](../../apps/server/test/modules/metadata/airing-ranges.test.ts)
cover stale reads, invalid pages, cancellation, source isolation and removal of
old hints. [Summary tests](../../apps/server/test/modules/metadata/summaries.test.ts)
cover explicit misses and source validation. The 300-work Library fixture
uses six pages per collection with one cold batch and zero warm batches.
One local fixture run took 12.5 ms cold and 6.5 ms warm, excluding network
latency. The repository checks, backend build and 13 architecture and release
tests passed. The backend suite passed 1,649 tests with 11 skips. Browser
end-to-end and live provider checks were not run.

## P4 implementation review

[Tracking](../../apps/server/src/modules/tracking/public.ts) owns Local and cloud
accounts, bindings, viewing commands, operation replay and membership. The
[import workflow](../../apps/server/src/app/workflows/tracking-import.ts) forwards
only source observations with the original fetch time after guarded publication.
Summary failures leave confirmed membership and progress available. Local keeps
the last saved title across cache loss. The existing database layout, credentials,
HTTP routes and client version support still apply.

`readSnapshot` serves confirmed state, including playback command baselines.
`readList` joins cached descriptions for Library and entry queries.
`assertCurrent` checks the account generation without reading either store.
The first Library page and entry reads explicitly admit stale refreshes.
Watching computes scope and revision from membership before adding labels.
The [regression fixtures](../../apps/server/test/modules/tracking/tracking-list.test.ts)
cover missing summaries, failed ingestion, partial provider responses, delayed
account changes and concurrent mutations.

On Node 26 the backend suite passed 1,650 tests with 10 skips. Repository
checks, the backend build and the architecture and release suites passed.
The 300-work fixture still makes six Library calls per collection with one
cold provider batch and zero additional warm batches. Browser end-to-end and
live provider checks were not run.

## P5 implementation review

[Catalog](../../apps/server/src/modules/catalog/public.ts) owns local identity,
episodes, versions, Review and confirmed acquisition associations. Database
startup opens [Catalog persistence](../../apps/server/src/modules/catalog/persistence.ts)
directly. The same schema objects and identifiers remain in use. The store
reads descriptions by canonical project key in one batch and keeps works with
missing summaries. Snapshot reads, retention and release use the Catalog
evidence port. [Exact episode lookup](../../apps/server/src/modules/catalog/domain/availability.ts)
rejects ambiguous matches and preserves version choices independently of
Library's next-unwatched policy.

[Identification](../../apps/server/src/modules/identification/public.ts) owns
validated source analysis, fingerprints, matching and release evidence.
Acquisition retains profile matching, selection and download authorization.
The existing automatic recognition coordinator and verified ingestion workflow
continue to guard publication and association until P7. The public HTTP
contracts, client compatibility and database layout are unchanged.

Repository checks, architecture and release fixtures and the backend build
passed. The Node 26 backend suite passed 1,651 tests with 10 skips. After
batching selected card reads, 124 focused tests passed across 14 files.
The [Catalog fixture](../../apps/server/test/modules/catalog/queries.test.ts)
recorded one summary batch for the three-work index and one for three cards
requested in reverse order. The 300-work calendar fixture retains six Library
pages per collection, one cold upstream batch and zero warm requests.
Browser end-to-end and live provider checks were not run.

## P6 implementation review

[Schedule](../../apps/server/src/queries/schedule/query.ts) serves
`GET /api/anime/schedule` and `POST /api/anime/schedule/refresh`. Both accept
`generation`, `timeZone`, `scheduleStart` and `scheduleEnd` as query parameters.
The server verifies both local midnights, joins active entries with cached
airing evidence, projects episode offsets and checks the resource revision and
account generation before returning a work dictionary and ordered rows.
Explicit refresh reuses in-flight batches and respects provider cooldowns.

The shared Web and Desktop client uses a separate account-scoped query.
Library retains poster filters, pagination, resume priority and title and
binding warm-up. Work Detail keeps all three description routes and a
lightweight status route. Deploy matching client and server versions together
because the old Library calendar parameters and response fields were removed.

The 300-work HTTP fixture registers only Schedule. Each collection uses one
request, the initial read starts one upstream batch, the warm read reuses it
and explicit refresh starts a second batch.

## P7 implementation review

[Composition](../../apps/server/src/app/composition/work-runtime.ts) binds Catalog,
Tracking, Metadata, Identification and the three queries. The server passes
file reviews and a completion observer to Playback, and supplies Watching,
release assessment and ingestion to Acquisition. Work Detail receives only the
status readers it needs. The former `AnimeApi` and injected module factories
have no remaining consumers. Database construction and schema discovery already
use owner exports. This phase changes no durable schema or HTTP contract.

[Automatic identification](../../apps/server/src/app/workflows/automatic-identification.ts),
[tracking import](../../apps/server/src/app/workflows/tracking-import.ts),
[viewing completion](../../apps/server/src/app/workflows/viewing-completion.ts)
and [download ingestion](../../apps/server/src/app/workflows/download-ingestion.ts)
coordinate the owners. Tracking still commits membership and progress. Catalog
still validates and commits associations. Download ingestion checks cancellation
again after source resolution.

The HTTP readiness hook starts mapping sync, tracking recovery, recognition,
completion replay and acquisition workers. Partial assembly unwinds registered
resources in reverse order. Shutdown drains Acquisition and Playback before
releasing the owners they call. Tracking waits for replaced requests even when
a newer generation finishes first. The lifecycle fixtures cover partial startup,
repeated activation and close, late imports and restart recovery.

The provider registry moved into composition with its callers to avoid retaining
a factory solely for its exports. P8 covers the final dependency audit,
packaging, deployment checks and documentation cleanup.

## P8 implementation review

The former aggregate directories and embedded downloader and indexer adapters
are gone. [Composition](../../apps/server/src/app/composition/work-runtime.ts)
binds the owners and page queries. [Provider registration](../../apps/server/src/app/composition/providers.ts)
owns the shared clients. Jackett receives the Sources request budget and public
reader factory through ports. Tests now live with their business owner, app
composition or protocol adapter. The backend build clears its output before
compilation so removed modules cannot survive in a deployment.

Architecture fixtures reject aggregate paths and factories, embedded providers,
adapter access to private infrastructure, dynamic imports across forbidden
boundaries and runtime cycles. The source graph, Biome, Knip, workspace type
checks, deployment tests, workspace tests and builds passed on Linux. The backend
suite passed 1,656 tests with 10 skips. Client UI passed 436 tests. Playwright
passed 13 Web and 3 Desktop scenarios. All 89 frozen title pairs passed offline.

- For 300 active works each collection made one Schedule request and zero
  Library requests. Cold, warm and explicit refresh added one, zero and one
  upstream batches respectively. P1 needed six Library pages per collection.
- Drizzle Kit validated the migration history and found no schema diff against
  a copy of the journal and snapshots. The registry upgrade fixture preserved
  UUIDs. No durable migration or provider credential format changed.
- The compiled backend, Desktop staging bundle and Linux x64 unpacked Electron
  archive reopened the same disposable state in sequence. Each returned HTTP
  200 from `/api/health` and shut down. The archive includes the renderer,
  backend process, migrations and bootstrap entry. The Web deployment copies
  the compiled backend and migrations independently.
- P6 still requires a matched client and server for Schedule. Both Web and
  Desktop send `expectedTarget` on manual episode commands. The server requires
  the work ID and episode for same-provider and cross-provider commands.
- Provider and transfer checks used fixtures. Live accounts, live transfers,
  older remote client pairings, non-Linux packages and a manual review of
  every theme and viewport were not exercised.

## Migration and release safety

- Ship additive server contracts first. Exercise new server with old Web and
  Desktop clients, then new clients with the oldest supported server. Record
  the minimum supported server version for each [client host](clients.md)
  in P0 before removing old behavior. Avoid
  silently falling back on authentication, rate-limit or transport failures.
- If version skew requires a temporary adapter, isolate it at the boundary.
  Tag it and dedicated tests with `LEGACY_COMPAT(<id>)`, register it in the
  [compatibility registry](legacy-compatibility.md), and specify the supported
  version or other measurable removal condition. This plan adds no shim.
- Prefer existing durable layouts. Inventory cache and durable stores separately
  using the [database guide](database-design.md). Rebuild only disposable
  derived data. Preserve metadata evidence pins, associations, review decisions,
  tracking bindings, operations, progress, playback history and offline records.
- If a durable change proves necessary, generate it with
  `npm run db:generate --workspace @anishelf/backend -- --name <name>`.
  Test upgrade, restart and rollback against a copy of an existing database.
  Keep destructive cleanup out of the rollout that introduces new readers.
- Log refresh admission, cache hits, batch and page counts, duration, degraded
  results and cancellation at their owning boundary. Avoid credentials, media
  URLs, raw account identifiers and lists of watched works. Compare request
  counts and latency with P0 before retiring the old path.

## Verification and completion

| Scenario | Required evidence |
| --- | --- |
| 300 active works on one supported source | One application schedule read, zero Library page reads and one initial upstream batch. Additional provider pages depend on the number of broadcasts. A warm repeat sends no provider request. |
| Concurrent opens and refreshes | Identical requests share work. No duplicate batch during polling. A manual refresh advances freshness for both cloud and Local. Account switch and shutdown suppress late results. |
| Fourteen-day window | Today included, day 15 excluded, 335- and 337-hour DST windows, multiple episodes per work, midnight rollover, postponement and duplicates across pages. |
| Failure and recovery | Missing summaries, empty complete ranges, partial provider failures, throttling, malformed pages, cached fallback, reconnect and successful retry remain distinguishable. |
| Identity and playback | Verified offsets, conflicting bindings, remote-only works, unavailable files, multiple versions and catalog revision changes never select the wrong file or tracking target. |
| Jackett | Per-indexer pacing, partial failures, cache reuse, history continuation, connection replacement, configured and bundled setup, RSS isolation and secret redaction. |
| qBittorrent | Existing category and tags survive. Foreign tasks, unknown submissions, stale connection generations, incomplete transfers and invalid staging paths never trigger unsafe import or duplicate submission. |
| Deployment | Start with existing credentials and databases, restart mid-job, drain on shutdown, compare route registration and schema exports, verify packaged Web and Desktop paths. |
| Regression | Search, sort before pagination, continuation, review, identification, subscription automation, tracking queue replay and detail return navigation retain their behavior. |
| Interface | Desktop, tablet and mobile, both themes, long titles, keyboard navigation, loading, empty, stale and error states follow the [design system](design-system.md). |

Update [dependency-cruiser rules](../../.dependency-cruiser.cjs), the
[architecture scanner](../../scripts/check-architecture.mjs) and its
[fixtures](../../scripts/architecture.test.mjs) in every move. The scanner checks the peer modules, queries, workflows and shared client
feature. Maintain negative fixtures for each migrated layer.
Reject business imports of concrete integrations, provider-specific types in
neutral ports, peer repository access, query-to-query imports, and client
Schedule imports of Library queries. Detect cycles and accidental aggregate
barrels. Test request budgets and runtime call cycles separately.

Run the relevant tests per phase and the full checks before retirement.

```sh
npm run check
npm run architecture:test
npm test --workspace @anishelf/backend
npm test --workspace @anishelf/client-ui
npm run build
npm run test:e2e
```

Use fixtures for automated adapter checks. Run live transfer tests only with an
isolated test instance and disposable data. Record skipped checks explicitly.

Record phase status, test results, request counts and any remaining compatibility
window in the implementation review. Mark the plan complete only after the target
dependency rules and runtime behavior are both verified.

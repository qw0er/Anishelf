# Anishelf Architecture

Anishelf runs one Node.js backend with independent business modules. Both the Web app
and the Electron desktop app share a React UI that talks to the backend over
HTTP; business modules collaborate through in-process public contracts. SQLite
stores durable state, and Resources confines access to original media.

[Development](README.md) · [Clients](clients.md) · [Database](database-design.md) · [Playback](playback.md) · [Acquisition](acquisition.md) · [UI design](design-system.md) · [Deployment](../guide/deployment.md)

## Document responsibility

[Requirements](../requirements.md) defines product outcomes and acceptance constraints.
This document records current technical choices and module boundaries. Update design
when those choices change; retaining product behavior does not require retaining the
same library, algorithm or internal interface. Future feature designs are selected
when the feature is scoped, not inferred from delivered implementation details.

## System structure

![Anishelf system architecture: browser, desktop client, Web proxy, ten backend modules and infrastructure](architecture.svg)

Backend serves the API and media by default and can run standalone (including
`--no-web` backend-only deployments). Set `ANISHELF_FRONTEND_DIR` to an
existing Web build to serve the SPA from Backend as well. The packaged Web
service uses Caddy to serve the SPA and proxy `/api` to Backend on one browser
origin. A host proxy provides HTTPS for Web or direct API access.

The Electron desktop app (`apps/desktop/`) runs the same shared React UI
locally under `anishelf://desktop`. By default it starts a bundled Backend
process on loopback and signs in automatically with an in-memory device
session; it can also connect directly to an external server over HTTPS (or
loopback HTTP) using persisted device credentials.

The Web service worker fetches SPA navigations from the network first and uses
cached pages or the precached entry only when offline. It checks for a new worker
when the page loads or returns to the foreground; an updated worker takes control
and reloads open pages. Both Web hosting modes revalidate the SPA entry and
worker script. The packaged Web service caches fingerprinted assets.

## Internal ownership

| Module | Owns | Main collaborators |
| --- | --- | --- |
| System | Authentication, sessions, settings, profiles, build identity and update checks | Platform configuration and persistence |
| Resources | Roots, filesystem monitoring, atomic index, confined source access | System |
| Media | Actual asset descriptions, inspection, manual preparation, published artifacts and external subtitles | Resources, System, `@anishelf/media-tools` (FFprobe/FFmpeg) |
| Playback | Viewing intent, actual asset selection, sessions, resume/history, completion observations | Resources, Media; injected viewing completion observer |
| Identity | Stable work references, provider correspondence and mapping evidence | Raw provider evidence and offline mappings |
| Metadata | Descriptions, snapshots, artwork, titles, episodes and airing coverage | Identity and source adapters |
| Tracking | Accounts, list membership, bindings, viewing commands and synchronization | Identity, tracking adapters and cached description ports |
| Catalog | Local works, episodes, file versions, Review and confirmed mappings | Resource validation, cached descriptions and snapshot retention |
| Identification | Recognition evidence, matching proposals and release assessment | Validated source identities, Metadata search and detail reads, episode availability and `@anishelf/anime-identification` |
| Queries | Library, Schedule, Work Detail and lightweight status | Public read capabilities from Catalog, Tracking, Metadata, Identity, Playback and Acquisition |
| Acquisition | Watching creation, Sources, Subscriptions, Downloads, TorrentClients | Watching list, release assessment, ingestion, Resources, source and torrent ports |

Module creation and lifecycle stay with each owner. App injects complete modules
and coordinates shutdown; HTTP handlers validate/project requests and delegate to
applications. Backend reads originals and exposes confirmed move/delete commands
through Resources; qBittorrent writes downloads. AniList, Bangumi and MyAnimeList supply
metadata and Tracking (one connected tracking account at a time).

## Source organization and dependency boundaries

| Backend root | Responsibility |
| --- | --- |
| `app/` | Composition, HTTP setup, cross-module workflows and staged shutdown |
| `queries/` | Independent Library, Schedule and Work Detail projections |
| `integrations/` | Provider protocols, adapters and transport lifetimes |
| `modules/` | Business modules and their private implementations |
| `platform/` | SQLite, filesystem/process mechanisms, runtime environment, logging |
| `transport/` | HTTP security, streaming, errors, shared projections |
| `shared/` | Small internal concepts without business dependencies |

| Module root entry | Allowed consumers |
| --- | --- |
| `public.ts` | Sibling modules and app: selected business capabilities/types |
| `create.ts`, `http.ts` | App: construction and HTTP registration |
| `persistence.ts` | App/database adapters: schemas and storage ports |

Peer modules use root entries. Composition can also bind submodule factories
and ports. Integrations implement consumer contracts and use neutral domain values. Public contracts
hide application/repository constructors and protocol adapters. Modules cannot
import app; platform/shared cannot import modules. Runtime cycles are rejected by
`npm run architecture:check` and its dependency fixtures.

Modules with multiple internal collaborators assemble them in their own
`create.ts` (Metadata, Tracking, Catalog, Identification, Preparation, Subtitles, Sources and TorrentClients).
These factories receive storage ports, configuration values and collaborator APIs;
they do not receive an entire parent database or configuration service just to
extract a field. A single application that already constructs its collaborators
can be instantiated directly; no forwarding factory is needed.

Parent `create.ts` files select implementations, connect submodules and coordinate
startup, degradation and shutdown. [Composition](../../apps/server/src/app/composition/work-runtime.ts) binds
cross-module capabilities. The HTTP readiness hook activates recognition,
mapping sync, tracking recovery, completion replay and acquisition workers.
[Workflows](../../apps/server/src/app/workflows/) sequence operations across
owners. Each owner guards its own durable writes.
Business code cannot import construction entries or integration adapters, including
through type-only dependencies. Public contracts remain separate from factories.
Public capability objects select existing bound methods or bind a method once;
they retain wrappers only for data/error conversion, orchestration or live getters.
Internal lifecycle and mutation capabilities remain private.

### Defaults and behavior policies

Keep fixed implementation choices next to their consumer (for example SQLite
pragmas, HTTP body limits, log redaction and shutdown timing). A value used by one
implementation does not need a separate policy file.

Use a feature-local `defaults.ts` for parameters shared by several files in that
feature, such as download scheduling or metadata cache freshness. These defaults
are imported directly; they are not part of a global configuration object.

Keep `policy.ts` for injectable behavior with related limits or semantic
constraints, such as playback completion, resource monitoring and media workflows.
Module constructors select their own defaults and validate their policies before
starting work. Tests can override the relevant module or section without building
an application-wide policy object. Debug logs record which sections were overridden.
Persistence accepts only the playback policy it uses; media tools own their process
limits. App composes capabilities rather than aggregating all policy values.

Server and Web both depend on `@anishelf/contracts` in `packages/contracts/`.
It owns the HTTP types, schemas, shared limits and work references. Consumers
import the package subpaths directly. The package uses TypeBox and has no app or
Node.js dependencies. Deployment and process defaults used only by the server
live in the server's platform layer.
Avoid aliases or forwarding files that only rename a contract constant. Frontend
presentation timings shared within a feature live in its `defaults.ts`.

### Frontend and desktop ownership

| Workspace | Internal workspace dependencies |
| --- | --- |
| `apps/server/` | `@anishelf/anime-identification`, `@anishelf/contracts`, `@anishelf/media-tools` |
| `apps/web/` | `@anishelf/client-ui`, `@anishelf/client-core`, `@anishelf/contracts` |
| `apps/desktop/` | `@anishelf/client-ui`, `@anishelf/client-core`, `@anishelf/contracts` |
| `packages/client-ui/` | `@anishelf/anime-identification/mapping`, `@anishelf/client-core`, `@anishelf/contracts` |
| `packages/client-core/` | `@anishelf/contracts` |
| `packages/contracts/` | None |
| `packages/anime-identification/` | None |
| `packages/media-tools/` | `@anishelf/contracts` |

Application hosts consume the public React entry and stylesheet. The
dependency check rejects host imports of UI internals, desktop imports of
`apps/web/`, client imports of server or `@anishelf/media-tools`, server
imports of client code, and Node builtins in browser workspaces and the desktop
renderer. Browser consumers use the identification workspace's `/mapping` export.
Biome rejects direct browser globals in the protocol and API client sources.

The React application lives in `packages/client-ui/`. A host configures one
client runtime with its connection, build information, changelog, platform
capabilities and navigation callbacks before creating the router. The client
runtime also initializes global system theme watching and persists the user's
theme preference with an explicit follow-system mode. The package exports the
route definitions, the app with its providers, and the shared stylesheet.
`apps/web/` mounts the app with a browser router and owns the HTML entry,
Vite configuration, public assets and service worker registration. Its platform
adapter implements external links, player handoff, clipboard access, downloads,
device preferences and page lifecycle events. The React app owns when to use
each capability and retains DOM APIs for rendering, layout and media.

In `apps/web/src/` and `apps/desktop/src/renderer/`, the top-level files are
the application entry and stylesheet. Host-specific sign-in pages live in
`auth/`. Platform integrations live in `platform/`, including Web service
worker registration and desktop external players, video downloads and system
media controls. The desktop renderer's `server/` owns its API connection and
device-session adapter. Each host supplies its external-player form from
`settings/`. The shared playback settings page hosts the form and shares the
player list and add and remove actions across clients.

#### Desktop host and offline cache

`apps/desktop/` separates Electron process layers with architecture-enforced
boundaries:

| Desktop layer | Responsibility and boundary |
| --- | --- |
| `src/main/` | Process lifecycle, bundled backend, device tokens, `anishelf://desktop` protocol, offline cache, window state and native OS integrations; cannot import `renderer/`, `preload/` or `@anishelf/client-{core,ui}` |
| `src/preload/` | Narrow `contextBridge` surface; imports only `electron` and type-only `ipc/` contracts |
| `src/ipc/` | Type-only IPC contract definitions; depends only on type-only `@anishelf/contracts/offline-cache` |
| `src/renderer/` | Shared React UI host (`auth/`, `platform/`, `server/`, `settings/`); cannot import `main/`, `preload/`, `electron` or Node builtins |

Within `src/main/`, sibling `native/`, `renderer/` and `server/` directories do
not cross-import; `main/application.ts` and `main/ipc.ts` own cross-module
wiring. Single-instance locking ensures a second launch restores the existing
window.

- **Server connection:** By default `main/server/local-backend.ts` starts the
  bundled Backend on `127.0.0.1` with data under the desktop profile's
  `backend/` directory (`.temp/desktop/backend/` in development) and
  authenticates via an in-memory local device session. External server mode
  connects over HTTPS (or loopback HTTP) and stores per-origin device tokens
  encrypted on disk when OS secure storage is available.
- **Offline video cache:** `main/offline-cache/` caches original video files
  and supported external subtitles into the desktop profile's `offline-cache/`
  directory, indexed by a local SQLite database (`better-sqlite3` + Drizzle).
  Downloads stage atomically with progress reporting and retry. Cached files
  remain playable across server switches or sign-out via reader leases and a
  local loopback HTTP stream server (`stream.ts`), with local resume positions
  persisted on the device.
- **Native integrations:** `main/native/` provides command-based external
  player discovery (user shell `PATH`, app bundles, Homebrew/MacPorts, WinGet
  and Scoop) and detached launch without a shell; native file downloads with
  progress, reveal-in-folder and retry; a native resource directory picker for
  the bundled backend; saved window state with an integrated title bar;
  optional tray visibility, tray-backed background operation, and hidden launch at sign-in;
  quick-navigation tray and macOS Dock menus
  backed by a pending-review badge monitor; a macOS native menu bar synced with
  the in-app language; taskbar download and offline-cache progress; display-sleep
  prevention during playback; system sleep, lock and resume handling (pausing
  active playback and refreshing server state on resume); OS system media
  controls; desktop update checks; and default Linux NVIDIA VA-API enablement.

| Layer | Responsibility |
| --- | --- |
| `app/` | Route definitions, providers, page composition, global feedback, cross-module invalidation and UI slots |
| `features/` | Resources, Media, Playback, Settings, Anime and Acquisition |
| `shared/` | Client runtime, query mechanisms, UI primitives, navigation, translations |

Encapsulated features expose data through root `public.ts` and app-only UI through
`ui.ts`; Acquisition also groups its API clients and subscription/settings UI.
Sibling consumers cannot import private children or UI entries. App supplies player
and file-action slots. Preserve query scope, cancellation and invalidation across
changes; do not put server paths or configuration into browser contracts.

Local and remote detail pages share view-only aired-episode derivation. Playable
local episodes remain visible; empty placeholders require broadcast evidence.
Cached evidence does not advance with wall-clock time after it becomes stale.
Known airtimes invalidate the detail and broadcast queries, and metadata detail
freshness expires at the next scheduled airing. These views do not create Catalog
records or query release sites merely to build episode rows.

`@anishelf/client-core` owns JSON requests, cancellation and API errors.
A connection receives a Fetch-compatible transport and an optional request
policy for credentials, headers and unauthorized responses. The Web host
chooses the cookie adapter, which owns session bootstrap and CSRF handling.
Shared pages use `ClientAuthentication` for sign-in, session status and sign-out.
Password changes are shown when the host supplies that capability.
The server connection owns the configured HTTP(S) origin, API client, and
cancellation signal. Resolve server artwork, media, subtitles, fonts, and
download links against this origin. Use absolute addresses for media players
and copied links. External artwork can use an explicit HTTP(S) address and is
loaded directly by the browser.

The Web adapter uses relative URLs with same-origin cookies. It handles session
loss through the host callback. Each client runtime owns its QueryClient.
Disposing a connection aborts its requests, stops the active player, and clears
session and query state. Authentication transitions load a fresh page and connection.
The host selects the router and how to restart a session. The React app checks
sessions when the host reports foreground activity and reports session loss to
the host. The protected shell bootstraps the session and resource scope when it
mounts. Ordinary navigation commits the destination before its page queries
complete. Actions and loaders that resolve a redirect still authenticate before
executing.

Server-state caching uses TanStack Query, shared query definitions and a QueryClient.
Stable query keys, freshness/retention policies and app-coordinated invalidation
cover API-backed data; media streams and local player state remain outside this
cache. Original-file downloads use the original-media route and native browser
download handling, without buffering the complete file in JavaScript.

## Resource directory isolation

```mermaid
flowchart LR
    Roots[Configured roots] --> Scan[Baseline scan]
    Roots --> Watch[Chokidar on Linux and macOS]
    Roots --> Refresh[Scheduled refresh on Windows]
    Watch --> Queue[Coalesce and wait for stability]
    Queue --> Patch[Path-scoped changes]
    Scan --> Gate[LibrarySynchronizer gate]
    Patch --> Gate
    Refresh --> Gate
    Gate --> Index[Atomic index publication]
    Index --> Identification --> Catalog
    Index --> Cache[Media cache reconciliation]
```

| Concern | Rule |
| --- | --- |
| Identity | Opaque scope/file/version identifies a source; filesystem paths stay in Resources |
| Access | Membership, confinement, source version and process-local access revision are revalidated |
| Synchronization | One mutation gate serializes scans, patches and root changes; events arriving during scans are queued |
| Root changes | Invalidate active references, retain unchanged identities, remount and scan |
| Failure | Unavailable roots retain previous records; healthy roots can update; monitoring recovery reconciles drift |
| Removal | Hides resources without deleting accepted Catalog decisions or playback history |

On Windows, one timer waits 60 minutes between scheduled refresh rounds. It
defers to active library work, revalidates each root through the scan path, and
publishes changes only when the scope index changes. On Linux and macOS,
Chokidar batches stable file events for incremental updates.

Settings stores `resourceRoots` as absolute server paths, with a current limit of
64 non-overlapping roots. Validation rejects canonical duplicates, nested roots
and overlap with application data, including symlink aliases. An empty list returns
to setup mode. Root order does not participate in durable source identity.

Consumers use bounded directory reads and source capabilities rather than rebuilding
absolute paths. Durable identities omit process-local access revisions so restart
recovery can revalidate them. Network-mount watcher behavior needs deployment checks.

### Confirmed resource operations

Resources owns file/folder move and permanent recursive deletion. HTTP accepts
opaque indexed IDs, an action and an existing destination directory ID; it never
accepts a filesystem path or a replacement name. One authenticated command follows
the dialog confirmation; there is no preview endpoint or browser confirmation token.
Under the scan/settings/publication gate, execution validates the source and
existing destination directory, rejects indexed media whose version changed,
and rejects resource-root operations, traversal, symbolic-link paths, special
source files, self/subtree moves and destinations that already exist.

Node filesystem APIs perform same-filesystem moves with `rename` and recursive
deletion with `rm`. Nested symlinks are removed without following their targets.
There is no recursive fingerprint, descriptor pinning, isolation rename or rollback.
The destination existence check precedes rename; external concurrent changes
between validation and mutation are outside the command's guarantees. Moves across
filesystems fail without copying. No external filesystem tool is required.
Affected roots are reconciled before releasing the gate, including after failures.
Reconciliation failure degrades monitoring and returns explicit rescan feedback.
Commands log start/completion/failure without touching Catalog decisions,
playback history, Tracking, generated media or download-client tasks. A moved path
receives ordinary identification rather than an identity-preserving source relink.

## Delivered anime-library workflow

The [backend refactoring plan](anime-module-refactor.md) records the module,
query and integration boundaries and verification results.

```mermaid
flowchart LR
    Resources[Resource publication] --> Identify[Identification]
    Metadata[Metadata cache] -->|candidates| Identify
    Identify --> Decision{Clear association?}
    Decision -->|yes| Catalog[Catalog]
    Decision -->|ambiguous| Review[Review preview and confirmation]
    Review --> Catalog
    Catalog --> Library
    Catalog --> Detail[Work Detail]
    Catalog --> Schedule
    Tracking[Tracking list] --> Library
    Tracking --> Schedule
    Metadata --> Schedule
    Metadata --> Detail
    Identity --> Metadata
    Identity --> Tracking
    Providers[AniList / Bangumi / MyAnimeList] <--> Metadata
    Providers <--> Tracking
```

| Owner | Boundary |
| --- | --- |
| Identification workspace | Stateless name parsing, work matching, episode proposals and release evidence |
| Identification application | Validated resource paths, metadata search, recognition batches, release title and file evidence |
| Metadata | Shared current work descriptions, provider cache, immutable evidence, artwork and refresh |
| Catalog | Local work/episode identity, confirmed associations, manual decisions and Review |
| Tracking | Account credentials, confirmed list cache, viewing intent, submission/conflicts |
| Anime Library | Read-only join of Catalog and Tracking with filtering/pagination |
| Provider protocols | AniList, Bangumi, Jikan and MyAnimeList clients, response validation, shared pacing and cancellation |

The private `@anishelf/anime-identification` workspace consumes names, paths and
candidate metadata supplied by its callers. Local recognition and release
assessment share its parser, work matching, episode mapping and directory
numbering rules. The Review form uses the browser-safe mapping export to prefill
episode targets for manually selected works. Backend code owns scanning, metadata
access, video and sidecar selection, download admission and Catalog persistence.

Identification uses consistent title normalization for ranking and admission and
retains explicit ordinal provenance. Local filenames, release titles and metadata
titles all use `anitomy-ng`. The metadata adapter preserves complete names when
filename parsing classifies title words or numbers as release attributes. A bare
trailing number remains part of the name; it can corroborate a series season only
when a matching filename or immediate-directory title supplies the same explicit
season. Ranking records this interpretation as an assumption. Search queries keep
the complete metadata titles and aliases. The current continuous-number conversion
policy requires distinct, agreeing filename anchors within the same publication
directory, season and work. Cross-directory propagation, relation-order offsets
and conflicting numbering remain unresolved; zero numbering requires explicit
identity confirmation. Review and the evaluator expose the runtime admission
blockers. These are current matching-policy choices, subject to revision against
representative cases while preserving uncertainty and manual-correction guarantees.

Review can explicitly re-identify an available pending source's directory through
the same serialized identification coordinator. Forced runs bypass directory
recognition reuse and refresh metadata search through the existing provider
pacing. Sibling files retain their shared numbering context; publication preserves
confirmed and rejected decisions. Concurrent requests for one directory share the
same run, and resource access is revalidated before publishing the new evidence.

Bulk pending-review re-identification captures all available pending pages before
processing, deduplicates directories and schedules each through the same forced
path. The command returns immediately; identification status exposes an in-memory
run and actual processed/outcome counts. Repeated starts reuse the active run.
Individual directory failures are counted while other directories continue, and
shutdown drains the run. Restart clears this transient status; no durable job is
created and saved Catalog decisions remain authoritative.

Composition binds `modules/metadata/` to the shared source adapters, Identity,
cache store and HTTP routes. Composition assembles `modules/tracking/` independently.
Tracking publishes a complete, generation-checked list before the import workflow
forwards descriptions to Metadata. Cache misses retain membership and progress.
Library and entry queries request refresh separately from cached reads.
MyAnimeList uses a single `mal` identity across Jikan metadata and official
OAuth tracking. The client validates the returned state before submitting the
PKCE grant for a session-bound account preview. The backend exchanges the grant,
loads the viewer and publishes the credential only on confirmation. Concurrent
reads share token renewal. A new credential file replaces the stored reference
without changing the account generation. The active tracking backend is either
Local or the selected cloud service. Local saves cumulative viewing state in the
durable database using the work's source identity. Backend selection has its own
generation so a switch can invalidate pending requests while retaining the saved
cloud credential. Catalog, resource files and playback history keep independent
identities and lifecycles.

The TrackingBackend interface owns list reads and operation admission. Cloud
adapters share the list cache and submission queue. Local commits the entry and
operation in one transaction. A standalone selection exposes a scope ID with no
account. List and operation accountId fields carry that scope for standalone
backends. The provider descriptor declares target identity, delivery mode,
refresh, binding and Watching support. Library, detail and playback use the
same source identity policy.

[Catalog](../../apps/server/src/modules/catalog/public.ts) reads linked work
descriptions in one batch before filtering, sorting and pagination. The index
uses the same root-scoped query for membership and availability. Playback
selection for a specific broadcast requires one matching episode and preserves
all its available versions. Library chooses the next unwatched episode separately.

[Identification](../../apps/server/src/modules/identification/public.ts) computes
recognition fingerprints and release evidence. Acquisition selects releases
and authorizes downloads. The automatic identification workflow publishes
proposals to Catalog, which owns review revisions and committed associations.

Directory identification fingerprints persist in Catalog alongside saved
recognition evidence so unchanged directories reuse prior identification results
across backend restarts. Reuse keys include the configured metadata source and
are bypassed by explicit Review re-identification.

[Identity](../../apps/server/src/modules/identity/public.ts) assigns each permanent
project work ID (`reference: { id }`) to exactly one source entry. Different sources
keep distinct IDs even when their works correspond. The offline mapping adapter
supplies candidates to Identity. Verification reads raw fingerprints and checks
corroborating facts in both directions. Matching titles alone are insufficient.
Metadata decides whether to use supplemental names or episode titles. Tracking
applies account, binding, target and episode rules before admitting a write.

`defaultMetadataProvider` is persisted in settings and defaults to `anilist`.
Automatic identification and searches without an explicit provider use this source
only. Review offers a source selector; changing it resets search pagination. A failed
source produces its own error or stale cached content, never a fallback search.
Changing the default affects future searches and recognition; confirmed works retain
their source. Directory recognition reuse includes the selected source in its key.
Changing an existing file to another source uses Review's explicit replacement
confirmation and invalidates captured playback targets through the existing mapping
revision checks.

Work descriptions, artwork, relations and airing schedules come from the work's
source. Titles and regular episode catalogs can use verified supplemental data.

`EnrichmentCoordinator.enrich()` runs both capabilities through the same
sequence. The caller supplies a typed `MetadataEnricher` with a capability
reader, a demand check, validation rules and a merge operation. A work query
already has a primary result and supplies it as the basis. Otherwise the
coordinator reads the primary capability first. It visits capable peers by
descending `enrichmentPriority` for the requested capability. Unspecified
priorities default to zero. Registration order breaks ties.

The coordinator checks demand before each peer and gives the reader a lazy
identity resolver. A cache hit can skip resolution. A missing match or provider
outage leaves later candidates eligible. Cancellation stops the read.
Cached-only reads never initiate external requests.

`WorkCorrespondenceService` owns shared verification and identity evidence.
Verified matches contain source references, snapshot IDs, fingerprints and
episode counts. Readers obtain content independently. The service checks both
fingerprints when restoring a cached match. Tracking shares the verification
service and retains its own binding rules.

- `MetadataNameEnrichment` requests missing title roles and merges aliases.
  The title reader projects the current detail snapshot. This avoids a second
  detail request and keeps synchronous projections tied to the same proof.
- `MetadataEpisodes` reads a separate catalog snapshot for each candidate.
  Only the cache loader triggers verification. The episode policy checks
  numbering alignment before loading and again when reusing a snapshot.
  Several verified providers can contribute to a single projection. An
  ambiguous work within a provider contributes nothing. Loading work titles
  alone never fetches episode catalogs.
- `EpisodeSelection` fills missing episode numbers and preferred title roles.
  It retains the first nonempty title per role and applies language fallback
  after candidate selection. Descriptions, durations and air dates fill gaps
  opportunistically. They never trigger requests on their own. Source IDs and
  evidence stay in the individual snapshots. The merged view is transient.

To add a capability, extend `MetadataCapabilities`, provide a reader backed
by the appropriate source cache and define its enrichment policy at the query
boundary. Keep capability-specific validation and fallback rules in that policy.

Verification uses source-declared native, English or romaji names with
corroborating release facts. The domain name
correspondence policy normalizes Unicode, punctuation, numeric ordinals, season
labels and movie prefixes; it preserves meaningful numbers and guards explicit
season, part, stage, promotional and finale scope. Numbered seasons may omit a
bracketed descriptive arc subtitle, but not a finale or part marker. Two explicitly
different arc subtitles conflict. An arbitrary
alias cannot establish correspondence alone. Original aliases can corroborate a
primary name; previously supplemented search titles cannot become new evidence.
Word-order variants require matching explicit release scope and two independently
shared names. There is no fuzzy similarity threshold.

Missing dates, formats and counts remain unknown. Known different release years
conflict, except a full premiere-date difference of at most one day, including a
year boundary. TV and TV_SHORT are compatible. TV versus ONA additionally requires
matching explicit release scope and two shared names; film versus TV remains a
conflict. Episode-count disagreements do not define identity or episode mappings.
A primary name needs corroborating dates, year/format, or explicit scope; full
date differences over 31 days require two shared names. Invalid dates are
insufficient evidence. Each source must resolve uniquely, including a reverse
check back to the origin. A title-related candidate with insufficient evidence
blocks uniqueness rather than being silently discarded. Decisions are confirmed,
conflict or insufficient; multiple confirmed candidates are ambiguous. Debug
`identity.name_candidate_assessed` events expose reasons and matched-name counts.
Truncated searches, stale data and provider failures leave source names unchanged.

Verification uses bounded search and detail requests. The default foreground
wait is five seconds. Shared verification has a 75-second budget and the process
cache holds up to 500 verified correspondences for 24 hours. Successful merged titles also persist in
the project Metadata cache with the `names-evidence-v2` policy version and both
immutable source detail snapshot IDs. Current reads reject obsolete policy proofs
or changed source evidence; historical snapshots remain intact. Cached provider
facts can be reverified without external requests, and no migration is required.
Supplemental names remain aliases, retaining an optional explicit `searchKind` for
romanized/English query selection. They never change project IDs, original source
title roles, other metadata fields, episode mappings or Tracking. Presentation can
select these names according to the global title preference. Cached-only reads never
initiate verification. Detail headers display only the selected primary title,
without an alternative-title list or expansion control.
Unsupported capabilities return `unavailable: true`. Immutable historical snapshots
remain confirmation evidence. Verified supplemental data is projected separately from source identity.
Detail pages load and link related works on demand from the work's own source
(both AniList and Bangumi; non-anime relations link externally).
Tracking resolves the work's own source ID and requires a matching connected
account for that provider (AniList or Bangumi). Works from another provider show
a provider-mismatch or connection action rather than syncing across sources.
Existing queued updates retain their captured target and delivery state.

### Metadata implementation responsibilities

[Metadata](../../apps/server/src/modules/metadata/create.ts) manages its own
snapshot, artwork, title and airing lifecycles. Metadata and Tracking consume
scoped Identity capabilities and have no direct imports of one another.
Composition supplies shared clients through provider ports.

The [Schedule query](../../apps/server/src/queries/schedule/query.ts) selects active keys and supplies the account generation,
window and cancellation signal. Metadata coalesces range refreshes and
publishes each source atomically. Cached reads never start a batch. Successful
ranges stay fresh for 15 minutes. Failed refreshes preserve the last complete
range and leave cold hints available where coverage is missing. Historical
detail pages have independent cache entries.

### Local work detail query naming

The [Work Detail adapter](../../apps/server/src/queries/work-detail/http.ts) exposes descriptive work
details separately from `/api/anime/status/:key`, which combines cached Tracking,
subscription summaries and download counts. Status reads do not load metadata or
download task pages. Activity and candidate diagnostics load when opened. Local IDs become authoritative
when a tracked work acquires a local Catalog entry; replace navigation preserves
query context and mounted playback state. Heavy candidate diagnostics load on demand. Local-ID and provider-key detail reads
seed each other's cache using the original request timestamp. The detail pages
share freshness policies. Download activity only drives lightweight status polling.
Subscription commands invalidate the affected work rather than every detail.
The Library can read confirmed Catalog works while account lookup is pending or
unavailable, or when the user has disconnected Tracking. This read skips the
Tracking list and viewing filters. An account-scoped read adds viewing state and
the selected list entries. Descriptive detail reads use Catalog and Metadata
directly. Account changes clear status, Schedule and Library queries and retain cached
work descriptions. Ordinary page refresh preserves playback sessions and
versioned compatibility caches.

### Resource publication and interface continuity

Resource query scopes include the configured roots and the global index revision.
Revision changes retain separate cache entries and request results. Library and
local/provider-key detail observers may display previous data as placeholder content
while a new revision loads, but only when the resource roots and work identity match.
Library additionally checks tracking account/generation and filters; its existing
page-only placeholder reuse remains supported. This presentation reuse does not
seed the new revision's cache or suppress its fetch.

Local detail component identity uses resource roots and work ID rather than the
publication revision, so background updates preserve local interaction state.
Artwork follows its URL rather than work-update or metadata-fetch timestamps.
See [WI10 delivery and validation](../implemented-requirements.md#library-and-detail-refresh-continuity-wi10).

## Media and playback collaboration

Resources owns original-file access and source versions. Media owns inspection,
explicit preparation, subtitle discovery and published assets. Playback binds
the requested asset, owns source-level progress and delivers eligible completion
observations to Tracking. The shared frontend binds `libmedia-react-player` to
the selected asset and progress session. See [Playback design](playback.md) and
[Tracking persistence and submission](database-design.md#tracking-persistence-and-submission).

## Acquisition

Acquisition owns its Watching, Sources, Subscriptions, Downloads and TorrentClients
workflows. Identification assesses releases. The download ingestion workflow
coordinates verification and Catalog association. Resources
supplies confined file access and targeted refresh. Torrent clients own remote transfer
operations. See [Acquisition design](acquisition.md).

## Authentication boundary

The authentication HTTP entry registers the session store and login limits, then
assembles the request authorization hook and routes. Browser sessions, device
sessions, password changes and scoped media links each have their own HTTP
module. Device token creation, lookup and revocation run in the authentication
application through its persistence port.

| Surface | Protection |
| --- | --- |
| Business APIs | Single-user login with a browser session or a device bearer credential |
| Browser sessions | Cookie authentication with CSRF on mutations |
| Device sessions | Expiring, individually revocable tokens over HTTPS or direct loopback HTTP; only token hashes are stored |
| Electron renderer | Fixed `anishelf://desktop` CORS origin for the API with device credentials |
| HTTP access | Valid domain/IP Hosts at any published port; an optional exact hostname allowlist is independent of the public URL |
| HTTPS proxy | A configured external origin declares its scheme to Web; automatic deployments use trusted proxy headers; Backend trusts the private Web hop |
| Original-media external links | Expiring, source-bound scoped tokens |
| Credentials | Private files and device token hashes; logs omit credentials. Device sign-in returns the bearer token once. |

Host admission is independent of socket bind address, container port and the public
URL. Any syntactically valid HTTP(S) hostname is accepted by default.
`ANISHELF_ALLOWED_HOSTS` optionally restricts requests to comma-separated exact
hostnames/IP literals without ports (brackets required for IPv6). It applies to
all routes, including health, so restricted container deployments must include
`127.0.0.1` for the Backend container health check. No
implicit localhost or configured-origin exception bypasses an enabled allowlist.
Mutation Origin is compared with the actual Host and recognized protocol;
forwarded Host is never used to bypass the allowlist. CSRF tokens, browser Fetch
Metadata, authentication and login limits remain enabled. A verified device bearer
credential does not use a CSRF token. Host admission, mutation Origin and Fetch
Metadata checks still apply, and an invalid Authorization header does not fall
back to a cookie session. Default deployments do
not claim DNS rebinding protection through a hostname allowlist; explicit Host
restriction is available when required.

Direct HTTP device requests require a loopback socket peer and a Host of
`localhost`, `127.0.0.1` or `[::1]`, without proxy forwarding headers. Remote
device requests use HTTPS, including through a trusted TLS proxy. Password
changes accept either authenticated session type and revoke all sessions and
media links.

Electron loads the shared interface locally and sends API requests directly to
Backend. Its main process adds the device credential to requests from the desktop
window—using an in-memory local device session (`local-device-session.ts`) for
the bundled backend and persisted, per-origin device tokens (30-day expiry,
bound to the server password) for external servers. The desktop CORS policy
grants access to the exact `anishelf://desktop` origin. Web continues to use
cookie authentication and CSRF protection.

`ANISHELF_PUBLIC_ORIGIN` is an optional fixed external address, not a Host
allowlist or a Backend login gate. Standard Compose passes it to both Web and
Backend; Quadlet renders it into both units. For requests matching its authority,
Web uses the configured scheme instead of caller-supplied forwarding headers.
This mode declares the external URL rather than detecting TLS, so HTTPS must be
terminated/enforced at the external proxy. Other Hosts, including local HTTP
access, retain normal transport handling. Matching ignores domain case, accepts
a trailing slash in configuration and normalizes explicit default ports.

Without a fixed origin, Caddy's native forwarded-header handling recognizes
HTTPS only from `ANISHELF_WEB_TRUSTED_PROXIES` (space-separated source IPs/CIDRs,
loopback by default). This is the advanced mode for automatic/multiple external
addresses, or for preserving original client IPs. Backend's
`ANISHELF_TRUSTED_PROXIES` describes the private Web hop.
Cookies follow the recognized protocol, with persisted HTTP sessions upgraded to
Secure on HTTPS. Configuration/rejection/upgrade events are logged without raw
headers or credentials; an Origin mismatch returns actionable proxy guidance.

## Background scheduling and browser refresh

| Owner | Trigger / cadence |
| --- | --- |
| Resources | Native events (Linux/macOS), 60-minute scheduled refresh (Windows), stability wait, manual scan and recovery reconciliation |
| Sources | 30-second scheduler; airing-aware subscription check timing (15-minute post-airing release delay); default successful refresh every 30 minutes; bounded failure backoff |
| Pending subscriptions / Watching | Pending discovery checks due work every 30 seconds. Watching reconciles on startup and every 15 minutes while enabled. Each pass handles up to five resolutions or creations |
| Tracking / playback handoff | Durable admission/startup wakeups and bounded failure retries |
| Catalog metadata | On-demand detail refresh after 24 hours for unfinished works and seven days for finished works. Waiting subscriptions revalidate airing information separately |
| Browser | Focus revalidation; faster polling while detail/tasks are active; slower idle fallback |

Exact limits live in owner policy and query code. Empty Tracking/handoff queues do
not keep a polling timer. Hidden browser tabs suspend session fallback checks.

## Lifecycle

App closes Acquisition and Playback, stops identification and media and resource
producers, then closes the work modules, Media, Resources and the database. Logging closes after server cleanup.
All cleanup is attempted even when an owner fails.

Within Acquisition: stop Watching creation, drain Downloads, cancel Subscriptions,
abort/drain Sources, drain Watching, then close the downloader connection. Shared
source access, provider scheduling and persistence outlive their consumers.

## Persistence and implementation references

| Topic | Source |
| --- | --- |
| Tables, constraints, migrations | [Database design](database-design.md), `apps/server/migrations/`, module persistence entries |
| App assembly and shutdown | `apps/server/src/app/bootstrap/server.ts`, `apps/server/src/app/lifecycle.ts` |
| Acquisition assembly | `apps/server/src/modules/acquisition/create.ts` |
| Installer | `scripts/install.pyz` (zipapp), `scripts/installer/`, canonical `deployment/templates/` templates |
| Historical design and acceptance | [History](../history.md) |

The installer generates a fresh deployment bundle and delegates to the container
runtime/systemd. `deployment.json` saves installation choices for reconfiguration;
explicit flags override those defaults. `--no-web` generates backend-only
Compose or Quadlet deployments without the Web service. Container deployments
store application state in `/var/lib/anishelf`; local development isolates data
per checkout under `.temp/backend/` and `.temp/desktop/`. Generated Compose files contain only the
selected services and initializers, without profiles; unused credential mounts,
connection hints and volume declarations are omitted. Quadlet generation selects
the corresponding units and Backend connection mounts. Operators manage deployments
with native Docker Compose or systemd/Podman commands; the installer prints commands
for the actual namespace and images, and does not generate a management script.
Application-only updates target Backend/Web; full updates additionally pull and
replace the configured optional services. Pulls must succeed before replacement.
Application bootstrap owns settings and credentials. Exact fields, routes and
defaults remain defined by source contracts and policy.

### Title presentation preference

System configuration owns the persistent `titleDisplayPreference` setting
(`chinese`, `native`, `english`, `romaji`), defaulting to `native`. Composition supplies the
current setting through callbacks. Metadata applies `displayTitle` after
saving immutable snapshots and when reading retained snapshots, so changing a
presentation preference never changes snapshot identity or provider evidence.
Chinese requires an explicit source language tag. Missing preferred titles fall
back to a nonempty original, first available title, then the supplied fallback.
Library, detail and Review projections use the same title selector.

Local and Tracking-only Library cards batch-read title evidence from the same
Metadata project cache before pagination. Catalog supplies local availability and
Tracking supplies viewing status; neither selects a separate poster title source.
Tracking search/acquisition title lists retain their original source evidence.
The current page schedules background enrichment only for works missing the
preferred title. Existing cards return immediately with their fallback titles.

Metadata owns a serial PQueue with at most 50 active/queued jobs, deduplicated by
work. Provider calls retain their shared rate limits. Each job has a 30-second
execution timeout starting after dequeue; name verification is bounded to 20 seconds.
Unmatched or incomplete evidence is cooled down for 15 minutes and errors for one
minute. Job and cooldown state is in memory; successful title evidence persists in
the existing project cache without a schema migration. Module shutdown aborts jobs.
`titlesRefreshing` in the Library response keeps the Web query polling every 1.5
seconds while the selected works are pending, then returns to its normal five-minute
cadence. Background updates retain cards and navigation context.

### Bangumi protocol and project metadata

Bangumi implements the internal metadata provider port through a separate protocol
client. Its search and detail adapters retain Wiki `infobox` aliases as matching
names, including English and romanized names when available. Explicit `english` /
英文名 and `romaji` / 罗马字 labels establish the corresponding title kind; unlabelled
names remain aliases with unknown language. Empty, duplicate and malformed name
entries are ignored without interpreting other Wiki fields as titles. The adapter
cache version changes when this title projection changes. `GET /api/metadata/search?query=...&provider=bangumi` searches Bangumi only;
omitting `provider` uses the persisted default. `GET /api/metadata/providers` lists
registered metadata sources in order, including their display names and Tracking
availability. Settings and review share this list. The first metadata source is
the default when no preference is saved. Search, settings updates and startup
reject unknown metadata keys. Register each adapter in `app/composition/providers.ts`
with a unique key matching its provider descriptors. Enable `mappingBridge` only
when the source can safely connect offline ID mappings across datasets. Direct
matches do not require this flag. MAL and AniDB also serve as dataset bridges.
`GET /api/metadata/reference?value=https://bgm.tv/subject/400602` (also `bangumi.tv`,
`chii.in`, or `bangumi:anime:400602`) resolves an independent permanent project ID.
Use qualified references or URLs to select a source at this input boundary; legacy
unqualified numeric inputs resolve against AniList. Details and artwork use project-ID
routes. The cross-source association command has been removed.

The consumed OpenAPI subset is checked in at
`apps/server/src/integrations/bangumi/openapi.yaml`, copied from the
[official v0 schema](https://github.com/bangumi/api/blob/master/open-api/v0.yaml).
Regenerate types with:

```sh
npm run generate:bangumi --workspace @anishelf/backend
```

OpenAPI types describe the wire API; runtime TypeBox schemas validate consumed
fields before they enter Metadata. Responses must contain anime subjects, valid
IDs and matching pagination. Unknown air dates may be omitted or null, including
in search results; the local OpenAPI subset records this observed wire behavior.
The client assembles Metadata pages of up to 50 items from wire pages of at most
20 items, matching the live endpoint cap. Each wire request uses the shared limiter
and cancellation signal. Validation failures log requested/returned pagination,
the operation, reason and up to ten field paths without
search strings or response bodies. The search endpoint is experimental upstream.

One Bangumi client shares a strict PQueue limiter between search and detail:
concurrency one, at most one request start per second, and at most 50 queued
requests. This conservative local policy is not a statement of upstream quota.
Each active request has an eight-second timeout; queued and active work supports
cancellation and shutdown. There is no automatic inline retry. HTTP 429 and 5xx
responses establish a shared cooldown of at least 60 seconds, extended by a valid
`Retry-After` seconds value or HTTP date. Other queued/new requests fail locally
until that time. Client configuration, request outcomes and cooldowns are logged
without search strings or response bodies. A project/version/homepage User-Agent
follows the [upstream policy](https://github.com/bangumi/api/blob/master/docs-raw/user%20agent.md).

The existing source-keyed persistent cache coalesces identical requests and retains
usable stale snapshots after failures. Successful searches stay fresh for 24 hours,
empty searches for 15 minutes, Bangumi details for 24 hours or seven days for finished works,
relations for seven days, and airing schedules for six hours (or until the next scheduled episode airs). Refresh failure
cooldowns are retained on existing snapshots. Artwork uses the existing bounded
cache and only allows `lain.bgm.tv` in addition to AniList's image host.

Bangumi's `eps` supplies the declared episode count; `total_episodes` counts database
chapters and is not used as a regular-episode count. Premiere dates never imply
finished/releasing status. Related works are supported: anime relations project
to work summaries and non-anime subjects project to external links. Scores are
projected to the existing 0–100 scale. Bangumi Tracking is supported via personal
access tokens using subject and regular-episode collections. Bangumi does not
supply an airing schedule through this adapter.

### Episode metadata

`GET /api/metadata/:id/episodes` reads a whole regular-episode catalog for a
project metadata identity. The detail UI requests it independently when regular
rows are visible. `?refresh=true` requests a fresh catalog. The response reports
freshness, pending refresh and refresh errors. Cache lifetimes are 12 hours by
default, 30 days for confirmed finished works and 24 hours for empty catalogs.
An unknown Bangumi status uses the default lifetime.

The Bangumi adapter reads paginated public `/v0/episodes` results through the
shared limiter. It uses the subject-relative `ep` field and retains `sort` and
source episode IDs privately. Duplicate IDs, duplicate numbers, fractions and
missing numbers cannot label a row. The cache holds all title variants so the
saved title preference can change without another provider request.

Cross-source catalogs require verified correspondence, matching known episode
counts and aligned numbering in both directions. Cached evidence includes both
work fingerprints and the verification policy version. Reads check the current
fingerprints and mapping constraints before exposing titles. Streaming links,
air dates and catalog size never establish local availability or airing progress.

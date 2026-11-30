# Anishelf Architecture

Anishelf runs one Node.js backend with six business modules. Both the Web app
and the Electron desktop app share a React UI that talks to the backend over
HTTP; business modules collaborate through in-process public contracts. SQLite
stores durable state, and Resources confines access to original media.

[Development](README.md) · [Clients](clients.md) · [Database](database-design.md) · [UI design](design-system.md) · [Deployment](../guide/deployment.md)

## Document responsibility

[Requirements](../requirements.md) defines product outcomes and acceptance constraints.
This document records current technical choices and module boundaries. Update design
when those choices change; retaining product behavior does not require retaining the
same library, algorithm or internal interface. Future feature designs are selected
when the feature is scoped, not inferred from delivered implementation details.

## System structure

![Anishelf system architecture: browser, desktop client, Web proxy, six backend modules and infrastructure](architecture.svg)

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
| Playback | Viewing intent, actual asset selection, sessions, resume/history, completion observations | Resources, Media; injected Anime observation port |
| Anime | Metadata, identification, Catalog/Review, Tracking, combined Library, AniList and Bangumi protocols | Resources, System, `@anishelf/anime-identification`, AniList, Bangumi |
| Acquisition | Watching creation, Sources, Subscriptions, Downloads, TorrentClients | Anime, Resources, Jackett/RSS, qBittorrent |

Module creation and lifecycle stay with each owner. App injects complete modules
and coordinates shutdown; HTTP handlers validate/project requests and delegate to
applications. Backend reads originals and exposes confirmed move/delete commands
through Resources; qBittorrent writes downloads. Both AniList and Bangumi supply
metadata and Tracking (one connected tracking account at a time).

## Source organization and dependency boundaries

| Backend root | Responsibility |
| --- | --- |
| `app/` | Composition, HTTP setup, staged shutdown |
| `modules/` | Six business modules and their private implementations |
| `platform/` | SQLite, filesystem/process mechanisms, runtime environment, logging |
| `transport/` | HTTP security, streaming, errors, shared projections |
| `shared/` | Small internal concepts without business dependencies |

| Module root entry | Allowed consumers |
| --- | --- |
| `public.ts` | Sibling modules and app: selected business capabilities/types |
| `create.ts`, `http.ts` | App: construction and HTTP registration |
| `persistence.ts` | App/database adapters: schemas and storage ports |

Only root entries cross a module boundary, including from app. Public contracts
hide application/repository constructors and protocol adapters. Modules cannot
import app; platform/shared cannot import modules. Runtime cycles are rejected by
`npm run architecture:check` and its dependency fixtures.

Submodules with multiple internal collaborators assemble them in their own
`create.ts` (Metadata, Tracking, Identification, Preparation, Subtitles, Library, Sources and TorrentClients).
These factories receive storage ports, configuration values and collaborator APIs;
they do not receive an entire parent database or configuration service just to
extract a field. A single application that already constructs its collaborators
can be instantiated directly; no forwarding factory is needed.

Parent `create.ts` files select implementations, connect submodules and coordinate
startup, degradation and shutdown. Cross-submodule translations live in
`integration/`; automatic identification publication is an Anime workflow.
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
    Index --> Anime[Anime identification and Catalog]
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

## Delivered anime-library workflow

```mermaid
flowchart LR
    Resources[Resource publication] --> Identify[Identification]
    Metadata[Metadata cache] -->|candidates| Identify
    Identify --> Decision{Clear association?}
    Decision -->|yes| Catalog[Catalog]
    Decision -->|ambiguous| Review[Review preview and confirmation]
    Review --> Catalog
    Catalog --> Library[Combined Library and work detail]
    Tracking[Tracking list] --> Library
    Providers[AniList / Bangumi] <--> Metadata
    Providers <--> Tracking
```

| Owner | Boundary |
| --- | --- |
| Identification workspace | Stateless name parsing, work matching, episode proposals and release evidence |
| Identification application | Validated resource paths, metadata search and local recognition batches |
| Metadata | Shared current work descriptions, provider cache, immutable evidence, artwork and refresh |
| Catalog | Local work/episode identity, confirmed associations, manual decisions and Review |
| Tracking | Account credentials, confirmed list cache, viewing intent, submission/conflicts |
| Anime Library | Read-only join of Catalog and Tracking with filtering/pagination |
| Provider protocols | AniList and Bangumi typed clients, response validation, shared pacing and cancellation |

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

External Works owns metadata and tracking under `anime/external-works/`. Its factory
assembles source adapters, the permanent identity registry, metadata cache/artwork,
tracking credentials, account state and synchronization workers. Both AniList and
Bangumi support metadata and Tracking; one tracking account can be connected at a
time. Catalog, resource files and local playback history retain their own
identities and lifecycles.

Directory identification fingerprints persist in Catalog alongside saved
recognition evidence so unchanged directories reuse prior identification results
across backend restarts. Reuse keys include the configured metadata source and
are bypassed by explicit Review re-identification.

Each permanent project work ID (`reference: { id }`) identifies exactly one source
entry. Source identities are explicit in metadata responses. Cross-source identity linking, ID aliases, field composition and cross-source Tracking
are unsupported.
Matching titles never establish identity across providers.

`defaultMetadataProvider` is persisted in settings and defaults to `anilist`.
Automatic identification and searches without an explicit provider use this source
only. Review offers a source selector; changing it resets search pagination. A failed
source produces its own error or stale cached content, never a fallback search.
Changing the default affects future searches and recognition; confirmed works retain
their source. Directory recognition reuse includes the selected source in its key.
Changing an existing file to another source uses Review's explicit replacement
confirmation and invalidates captured playback targets through the existing mapping
revision checks.

Descriptions, artwork, relations and airing schedules come from the work's source.
Names are the sole exception: optional verification uses source-declared native,
English or romaji names with corroborating release facts. The domain name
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
`metadata.name_candidate_assessed` events expose reasons and matched-name counts.
Truncated searches, stale data and provider failures leave source names unchanged.

Verification uses bounded search/detail limits, a five-second foreground deadline
and a 20-second background-enrichment budget. Verified names-only correspondence
uses a bounded 10-minute process cache. Successful merged titles also persist in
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
remain confirmation evidence; new current reads never compose source fields.
Detail pages load and link related works on demand from the work's own source
(both AniList and Bangumi; non-anime relations link externally).
Tracking resolves the work's own source ID and requires a matching connected
account for that provider (AniList or Bangumi). Works from another provider show
a provider-mismatch or connection action rather than syncing across sources.
Existing queued updates retain their captured target and delivery state.

### Metadata implementation responsibilities

`external-works/create.ts` owns assembly and shutdown. Within the module, metadata
and Tracking share source identity translation directly. Metadata application services
handle single-source searches, content projection, immutable snapshots and artwork;
Tracking services retain account, list-cache and operation-queue responsibilities.
Protocol clients remain independent of business contracts and arrive through adapter
ports. Module and dependency checks cover the nested External Works directories.

### Local work detail query naming

App's [detail adapter](../../apps/server/src/app/anime-detail.ts) exposes descriptive work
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
directly. Account changes clear status and Library queries and retain cached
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

Media compiles and executes explicit manual preparation commands; Playback binds
existing bytes and owns source-level viewing progress. `libmedia-react-player`
(with its bundled WebAssembly SIMD decoding fallback) handles browser demuxing,
decoding, controls, persisted playback preferences (audio, subtitle and playback
rate) and embedded subtitles—including styled ASS/SSA with attached fonts as
well as PGS, VobSub and DVB subtitles in Matroska. Media owns version-bound
discovery and delivery of external text and bitmap sidecars (including PGS,
VobSub, `.mks` and DVB-SUB). Playback and manual preparation run independently.

`@anishelf/media-tools` owns FFmpeg/FFprobe discovery, runtime capability
inspection and media processing execution as a standalone workspace. Media
organizes inspection, preparation/planning, preparation/execution, artifacts,
subtitles and the asset catalog separately. Tasks own execution snapshots;
completed assets describe inspected output independently of mutable profiles.
Resources fences original-file access. Artifacts retains atomic publication,
reader leases, source invalidation and deletion. All new preparation preserves
subtitles/fonts/chapters; the default output is Matroska.

The frontend adapter exposes milliseconds and lifecycle events without requiring a
video element. Explicit file/version selection, audio source/output mapping, source
time, progress retry/order and completion observations remain application behavior.
Runtime failures retain the selected resource; users retry or choose another file.
See the [playback design and validation scope](playback.md#runtime-distribution-and-validation).

## Playback Completion Observation

Playback records eligible normal-play completion observations durably alongside
progress (default policy: 87% completion ratio and at least 30 seconds of normal
play). A handoff worker sends them to Tracking; seeking alone does not establish
completion. Playback sessions and monotonically ordered saves fence stale writes.

## Tracking Persistence and Submission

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

## Acquisition

### Acquisition business ownership

| Owner | Responsibility |
| --- | --- |
| Watching | Opt-in automatic subscription group, current Watching membership, account-bound permissions and exclusions |
| Subscriptions | Saved intent, pending discovery, pinned site/feed, starting episode, profile, accepted scope and candidate selection |
| Sources | RSS/Jackett configuration, transport, cached evidence, backoff, opaque download references |
| Downloads | Destination, stable directories, reservations, submission, observation, recovery, completion policy and verified import |
| TorrentClients | Provider-neutral torrent contracts, connection generations, client acquisition/probing and shutdown; private provider adapters |
| TorrentClients / qBittorrent | Private account configuration and storage, SDK authentication, protocol translation and HTTP configuration endpoints |

```mermaid
flowchart LR
    Watching[Watching opt-in] -->|create missing| Sub[Subscriptions]
    Manual[Manual subscribe] --> Sub
    Sub -->|discover / collect| Sources[Sources: RSS and Jackett]
    Sources -->|release evidence| Select[Anime assessment and profile selection]
    Select -->|atomic source/candidate publication| Sub
    Sub -->|selection and accepted permission| Downloads[Downloads]
    Sources -->|opaque content reference| Downloads
    Downloads --> Clients[TorrentClients]
    Clients --> QB[qBittorrent adapter]
    QB -->|normalized task and files| Downloads
    Downloads -->|completed files| Verify[Resources verification]
    Verify --> Ingest[Anime ingestion and association]
    Ingest --> Library[Local Library or Review]
```

### Torrent client boundary

`torrent-clients/public.ts` owns `TorrentClient`, `TorrentConnection` and the
provider-neutral task/file/submission/probe models from `torrent-clients/domain/model.ts`.
Downloads imports only this public contract. TorrentClients never imports Downloads,
Subscriptions, Sources, Anime or Resources. Its `ownerKey` is opaque; it knows nothing
about subscription permissions, episode reservations or download intent state.

`torrent-clients/create.ts` selects the provider, binds configuration and runtime
capabilities, and registers the provider's HTTP routes. Acquisition composes this
submodule through its factory and public API, without importing provider internals.
The qBittorrent implementation lives entirely in `torrent-clients/qbittorrent/`.
Its configuration adapter owns private credentials, serialized saves, bundled setup
and account validation. The shared `application/connection.ts` depends on a
configuration port, owns client reuse, generation fences, connection checks, active
hash snapshots and shutdown, and does not import a provider implementation.
Configuration publication invalidates and drains the previous client. Shutdown stops
configuration writes and drains the client; late reads cannot acknowledge an old
connection generation. Lifecycle logs use `torrent_clients.*`; provider protocol and
credential events retain `qbittorrent.*` without logging secrets.

Downloads' worker pulls accepted selections from Subscriptions; Subscriptions does
not submit tasks. Downloads also accepts durable one-off episode requests through
`POST /api/acquisition/downloads/episodes`. These reserve the episode before source
discovery and carry their own authorization, independent of subscription lifecycle.
Shared pure release ranking preserves subscription wait periods; one-off discovery
queries all configured sites for exactly one episode, bypasses waiting and rejects
suspected season packs. Missing or unavailable releases stop until an explicit
retry. Configuration revisions fence new submissions, while uncertain submissions
reconcile their accepted identity. `downloads/transfers/` is isolated from Anime,
Resources and Subscriptions and manages torrent submission, reconciliation and
selective file transfers. Downloads retains planning, admission, reservations,
episode claims, uncertain submission recovery, completion policy
(`downloads/domain/completion.ts`) and verified ingestion. Changing an
account/client generation still fences old tasks and requires explicit recovery.

### Selective season-pack downloads

Subscriptions support coverage-based selective season-pack downloads when the
configured downloader supports metadata preview and add-time file priorities
(qBittorrent 5.2.0 or later):

- **Manifest preview and coverage planning:** Subscriptions shortlist candidate
  packs from release evidence and inspect their torrent file manifests through
  the downloader. Coverage planning selects missing episodes at or after the
  subscription's `startEpisode` along with matching external subtitles, reusing
  compatible managed torrents when available.
- **Episode claims and managed transfers:** Downloads persists episode claims
  and managed file-selection transfers (`ManagedFileSelection`). One persisted
  operation owns the writer slot per managed torrent so newly needed episodes
  can extend an existing managed torrent's selected files without re-adding or
  corrupting concurrent priority updates.
- **Independent file import:** `ManifestDownloadIngestion` verifies and imports
  each planned video file and its sidecars independently once completed,
  rechecking downloader generation, ownership, selection currency and local file
  size/version before handing off to Anime ingestion.

Single-video and season-pack imports both reuse the work, episode and release
accepted at submission time after verifying task ownership and file version;
manual Catalog decisions, conflicting targets and ambiguous layouts still route
to Review.

Adapters normalize transfer states and errors rather than exposing protocol strings.
Only known stable states with progress 1 and zero remaining bytes allow import;
checking, moving, metadata, error, missing and unknown states block it. The same
completion and ownership checks run again before ingestion. Files expose `selected`
instead of protocol-specific priorities. Probes expose a staging directory or null;
Downloads verifies isolation from the destination and Resources roots.

A submission carries the durable intent ID as `ownerKey`. Each adapter must persist
and verify this identity; matching a torrent hash alone never proves ownership.
qBittorrent translates it to category `anishelf` plus tag `anishelf-<intent-id>`.
Foreign categories, missing tags and multiple distinct ownership tags return null.
An adapter without durable ownership or isolated staging support must fail safely,
rather than claim those guarantees. Existing qBittorrent tasks keep their markers.

`TorrentError` preserves read, not-sent, rejected and unknown outcomes. Unknown
submissions are reconciled and never automatically resent. qBittorrent retains
SDK authentication, protocol validation, request cancellation/draining and sanitized
adapter logs; submission requests log `acquisition.submission_requested`. New unknown
protocol states log `qbittorrent.unknown_state` once per client without raw payloads.

The current connection UI, credential storage and deployment still configure one
qBittorrent instance. A new downloader supplies a `TorrentClient` implementation,
its configuration adapter and TorrentClients composition wiring; it does not change
Downloads planning, reservations, submission recovery or verified import.

### Subscription Ownership and Completion

| Stage | Behavior |
| --- | --- |
| Save | Persist intent before searching; automatic discovery can remain pending without a fabricated feed |
| Resolve | Use ordered sites and eligible releases; pin the first successful site; explicit RSS is also supported |
| Select | Apply episode bounds, recognition, profile priority/wait windows, local availability and reservations |
| Fence | Recheck subscription revision and account/source/profile/destination scope before binding permission |
| Pause/remove | Fence late discovery; submitted tasks/imports continue independently |
| Watching | Default off; manages automatic subscriptions together, skips manual subscriptions and pauses works outside the current Watching/Rewatching active group |
| Unsubscribe | Records recreation exclusions so Watching cannot immediately recreate the subscription |

Tracking owns the shared active-viewing predicate used by Library aggregation and
Watching previews, limits and reconciliation. Both `watching` and `rewatching` are
active; exact Rewatching filtering, display and provider writes retain the original
status. Switching within this group preserves subscriptions and saved configuration.

Disabling Watching or leaving both active statuses stops automatic acquisition while
manual subscriptions remain independent. Account/scope changes require renewed confirmation. Starting episode is fixed at creation. Check updates can retry pending
discovery immediately, subject to source limits. Watching-created subscriptions
follow the current global subscription-default release profile rather than freezing
the profile saved at creation: changing the default re-evaluates unreserved choices
without requiring another activation preview, while reserved and submitted downloads
keep their selection and an unavailable default blocks new selections with an
actionable message. The work editor explicitly converts automatic ownership to manual.
Manual and automatic subscriptions also schedule checks around known airing
information (`airing-schedule.ts`), planning the next check 15 minutes after a
scheduled airing rather than polling repeatedly during the pre-airing window, and
falling back to bounded regular checks when airing data is missing, stale or
unreliable.
Both ownership types become completed after full verified local coverage of their known
episode range. Completed records retain history and stop source polling; metadata checks
can reopen expanded ranges, while explicit resume overrides completion of the same range. [Operator behavior](../guide/watching-automation.md)
and [selection profiles](../guide/acquisition-profiles.md) cover configuration.

### Sources API and lifecycle

| Public operation | Purpose |
| --- | --- |
| `snapshot` | Read saved evidence or describe a pending definition without network writes |
| `fetch` | Reuse fresh evidence or collect it, then return a snapshot plus synchronous commit capability |
| `readContent` / `isContentCurrent` | Resolve accepted magnet/torrent content and validate its reference |
| `test` | Diagnose a source without publishing candidates or permission |
| `connector` | Configure connection, selected providers and capability probes |

Subscriptions evaluates prepared evidence, then commits source evidence, accepted
download references and candidates in one SQLite transaction. Stale revisions or
candidate-write failures roll back publication. Sources owns collection errors and
backoff; Subscriptions owns assessment errors. Only enabled subscriptions drive
recurring collection. Pausing/removing them retains existing evidence/references.

RSS and Jackett adapters, credentials, raw locators and runtime scheduling remain
private to Sources. Downloads and Subscriptions share one `SourcesApi`. Connector
changes fence old search bindings and unsent references. Existing submitted tasks
can reconcile without a live source service.

### Outbound collection budgets and reuse

Sources uses the platform outbound scheduler (`p-queue`) with two global network
slots, bounded waiting and keyed serialization. RSS uses a five-second minimum
dispatch interval per origin. Jackett uses a ten-second connection and site budget
across search, capability probes, torrent retrieval and bundled management. Redirects
are admitted independently; public torrent redirects retain their Jackett budgets.
A permit covers the response body, not merely its headers. Queued requests recheck
cancellation and remote cooldown before dispatch. AniList retains its separate SDK
limiter and service-specific response-header policy.

HTTP 429, retryable 503 and Torznab XML throttle responses apply `Retry-After`
cooldown to the applicable buckets. `acquisition/source-cooldowns.json` persists
only opaque bucket hashes and deadlines, so reconnecting or restarting does not
reset a known upstream cooldown. Expired records are removed; unreadable state
briefly defers collection. Local queue pressure and consumer assessment failures
do not increase a source's upstream failure counter. Normal source refresh and
explicit checks share freshness/cooldown admission; checks can reevaluate cached
evidence without sending a new upstream request.

Prepared and published evidence is reused for the configured refresh interval
(default 30 minutes); empty results are reusable for at most five minutes. Prepared
reuse is bounded to 64 sources / 10,000 entries and preserves source revision and
connection fences. Diagnostics and interactive discovery leave evidence uncommitted.
Saved subscriptions also checkpoint source evidence while waiting to bind a site.
Every cache hit still runs the consumer's current local/profile assessment and
permission checks.

Jackett raw pages have bounded, connection-scoped caches (10 minutes for matches,
five for empty pages, at most 128 pages / 10 MiB); capability results last 15 minutes.
Identical in-flight requests coalesce, and canceling one reader leaves other
readers running. All consumers search each configured title keyword and merge
results by release ID before business assessment. Eligible results never stop later
keywords or pages. Pagination and item limits still bound collection and expose
partial coverage. Subscriptions with aired gaps check every five minutes while
older pages remain. Each round refreshes every keyword's homepage and advances
private per-keyword positions within the existing page budget. The source
snapshot stores those positions and up to 2,000 deduplicated release observations.
Source publication fences positions and observations together, and
`acquisition.jackett_history` records progress transitions. RSS continues
conditional ETag/Last-Modified requests and retains evidence on 304.
Torrent contents share a separate bounded 10-minute cache (64 entries / 32 MiB),
with connection/authorization validation before reuse and independent cancellation.

Structured `network.request_*`, `acquisition.source_cache_hit` and
`acquisition.jackett_query_cache` events distinguish queueing, dispatch, cooldown
and reuse without logging credentials or private locators.

### Task execution and recovery

| Stage | Required guarantee |
| --- | --- |
| Reserve | Durable episode/hash identities prevent duplicate work across restart |
| Submit | Persist submitting state before remote add; recheck permission, source, destination and local availability |
| Own | Adapter-verified `ownerKey` identifies the durable intent; a matching hash alone is insufficient |
| Reconcile | Unknown submissions are queried before action; absence does not cause automatic resend |
| Observe | Outages mean stale status; external pauses/removals require respecting user actions |
| Import | Require safe completed files, targeted Resources refresh, matching size/version and Anime verification |
| Retry | Import retry never resubmits or transcodes; revision/command checks fence late results |

Task submission, transfer and import states remain separate. A global destination
maps a downloader POSIX prefix to a Resources root; incomplete files stay outside
watched roots. Work directories retain stable identities when titles change.
Activity exposes status/recovery; qBittorrent owns transfer controls and deletion.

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
`127.0.0.1` for Backend health and `localhost` for installer health checks. No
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
| Pending subscriptions / Watching | Separate 30-second workers, at most five resolutions/creations per pass; unresolved discovery retries after five minutes |
| Tracking / playback handoff | Durable admission/startup wakeups and bounded failure retries |
| Catalog metadata | Initial delayed check, then 15-minute passes; refresh only stale unfinished work |
| Browser | Focus revalidation; faster polling while detail/tasks are active; slower idle fallback |

Exact limits live in owner policy and query code. Empty Tracking/handoff queues do
not keep a polling timer. Hidden browser tabs suspend session fallback checks.

## Lifecycle

App closes Acquisition and Playback, quiesces Anime/Media/Resources producers, then
closes Anime, Media, Resources and the database. Logging closes after server cleanup.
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

Bundled Jackett starts after a one-shot initializer. Only an empty config volume
receives `/config/.anishelf-bootstrap.json` authorizing first-run Nyaa.si setup.
Backend reads this marker beside the native `Jackett/ServerConfig.json`; observing
a missing native file does not grant initialization permission. Backend can start
before or after Jackett without changing the decision. Existing volumes without
the marker remain manual, and saved external connections/disconnects are preserved.
The application-data journal fences completed setup, so deleting a site does not
cause it to be recreated on restart. Back up the journal and config volume together.

Before each authorized attempt, Backend lists configured sites. An uncertain write
is reconciled by listing again before any retry, including after restart; setup
completes only after the configured site is observed. Connection revisions and
shutdown signals fence management requests. The authenticated, CSRF-protected
bundled connector command accepts `initializeSite: true` as explicit permission to
retry manual setup; selecting the bundled connection alone does not grant it.
An administrator password still requires site setup in Jackett management.

### Title presentation preference

System configuration owns the persistent `titleDisplayPreference` setting
(`chinese`, `native`, `english`, `romaji`), defaulting to `native`. Anime reads the
current setting through assembly callbacks. Metadata applies `displayTitle` after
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
source names and metadata/Tracking availability.
`GET /api/metadata/reference?value=https://bgm.tv/subject/400602` (also `bangumi.tv`,
`chii.in`, or `bangumi:anime:400602`) resolves an independent permanent project ID.
Use qualified references or URLs to select a source at this input boundary; legacy
unqualified numeric inputs resolve against AniList. Details and artwork use project-ID
routes. The cross-source association command has been removed.

The consumed OpenAPI subset is checked in at
`apps/server/src/modules/anime/external-works/bangumi/openapi.yaml`, copied from the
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
empty searches for 15 minutes, and Bangumi details for 24 hours. Refresh failure
cooldowns are retained on existing snapshots. Artwork uses the existing bounded
cache and only allows `lain.bgm.tv` in addition to AniList's image host.

Bangumi's `eps` supplies the declared episode count; `total_episodes` counts database
chapters and is not used as a regular-episode count. Premiere dates never imply
finished/releasing status. Related works are supported: anime relations project
to work summaries and non-anime subjects project to external links. Scores are
projected to the existing 0–100 scale. Bangumi Tracking is supported via personal
access tokens using subject and regular-episode collections; airing schedules
and a canonical cross-source episode catalog remain unavailable.
Source-specific capabilities are handled inside the project Metadata and Tracking
boundaries.

### Acquisition search title selection

Release assessment prepares `AcquisitionTarget.searchTitles` from typed metadata names.
Subscription discovery and one-off downloads use this list rather than the first four
arbitrary aliases. Selection orders romaji, English, native and Chinese names, skips
missing categories, prefers Simplified Chinese, rejects invalid queries and deduplicates
normalized case-insensitive values. Verified supplemental names from the optional
cross-provider name merge can supply these categories; that merge remains names-only
evidence and never establishes cross-source identity. The full title list continues to
drive release identity assessment. Confirmed subscription source definitions retain
their captured keywords until the user rediscovers and confirms a source.

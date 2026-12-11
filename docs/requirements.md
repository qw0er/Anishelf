# Anishelf Requirements

- [1. Product Goal and Document Scope](#1-product-goal-and-document-scope)
- [2. Feature Inventory and Version Tracking](#2-feature-inventory-and-version-tracking)
- [Implemented requirements](implemented-requirements.md)
- [3. Rules for Future Features](#3-rules-for-future-features)
- [4. Improvements](#4-improvements)
- [5. Bugs](#5-bugs)
- [Completed automatic acquisition requirements and design](history.md#automatic-acquisition-archive-notes)
- [Completed AniList accounts requirements](history.md#anilist-accounts-requirements)
- [Completed anime library requirements](history.md#anime-library-requirements)
- [Archived V2 requirements](history.md#v2-requirements)

## 1. Product Goal and Document Scope

Anishelf is a personal animation media library intended to connect:

**tracking → resource discovery → downloading → library ingestion → Web / desktop playback → viewing history → external tracker synchronization**.

Its core value is better Web playback, shared client state, and coordination between tracking and automatic downloading.

This document tracks product behavior, future work and issues. See
[Implemented requirements](implemented-requirements.md) for completed capabilities,
[History](history.md) for archived iterations, and the [operator guides](guide/README.md)
for operational prerequisites. Technical design belongs in
[Architecture](development/architecture.md), [Playback design](development/playback.md)
and the [Design system](development/design-system.md).

Requirements describe outcomes rather than prescribing implementation. When code and
documentation disagree, verify the intended behavior and update the affected documents.
See the [changelog](../CHANGELOG.md) for changes by release.

## 2. Feature Inventory and Version Tracking

The inventory tracks outstanding work and retains archived items for reference.
Keep table entries brief and record detailed behavior, acceptance criteria and
delivery boundaries in the notes.

- **Item** describes a feature, improvement or reported bug.
- **Delivery** records implementation of the documented scope.
  - `Not started`: None of the current scope has been implemented.
  - `Partial`: Some of the scope is implemented and a functional gap remains.
  - `Complete`: The documented behavior is implemented. Record release and device
    test coverage separately.
  - `Removed`: The capability was previously implemented and later removed.
  - `—`: Delivery is unassessed or inapplicable.
- **Status** records the planning decision.
  - `Planned`: The work is approved for future implementation. A release date is optional.
  - `Optional`: The work may be considered. No implementation decision has been made.
  - `Deferred`: The work has value and is deliberately postponed for later review.
  - `Archived`: The item has left the backlog and is retained for reference.
  - `—`: No separate planning decision is recorded or applicable.
- **Details** links to notes on behavior, functional gaps and open questions.
  Record blocking prerequisites here so the planning decision remains visible.
- **First release** is the first release containing any part of the capability. `—` means none is recorded or applicable; `Unreleased` means not yet released. V1 and V2 are historical iteration names, not releases.

Record scope exclusions and release qualifications in the notes. Split remaining work
into a new ID when it needs independent planning and acceptance.

### 2.1 Resource Access and Library

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| L17 | Learn scoped matching rules from explicit manual corrections | Not started | Optional | — | — |

See [Batch Review (L15)](implemented-requirements.md#batch-review-l15) for
the implemented workflow for unmatched files.

#### Learning from Manual Corrections (L17)

Learn explainable, scoped rules only from explicit user-confirmed corrections. Candidate rule types include title aliases, season/part interpretations, directory or release-batch work assignments, episode offsets, numbering-token selection, explicitly identified special/ancillary content and rejected candidates. Keep work identity and episode mapping independent; an arbitrary single-file correction must not become a general numbering rule.

Default to narrow scopes using resource root, directory, release batch, title context, work and season/part evidence. One confirmation may produce suggestions or a user-authorized batch preview; automatic reuse requires multiple independent, consistent confirmations and no conflicting evidence. Never learn new manual evidence from automatic admissions or rule-generated suggestions alone. Do not propagate offsets across unrelated directories, releases, seasons or parts, or overwrite manual decisions.

Preserve each rule's source confirmations and applicable context, explain its effect on recommendations, and support disabling or deleting rules. Replaced, revoked or stale source evidence must invalidate dependent suggestions until revalidated. Conflicting rules require Review; disabling a rule must not silently undo confirmed associations.

### 2.2 Anime Metadata

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| M08 | Read per-episode metadata and display episode titles on anime detail pages | Not started | Deferred | [Per-episode metadata and detail-page titles](#per-episode-metadata-m08); no active iteration assigned | — |
| M10 | Discover anime beyond the user's library | Not started | Deferred | [Anime discovery](#anime-discovery-m10) | — |
| M11 | View upcoming broadcast schedule across currently watching anime | Not started | Planned | [Upcoming airing schedule](#upcoming-airing-schedule-m11) | — |
| M12 | Expand vertical anime metadata and tracking providers | Not started | Planned | [Additional vertical anime providers](#additional-vertical-anime-providers-m12) | — |
| M13 | Add supplemental metadata and media enrichment sources | Not started | Planned | [Supplemental metadata sources](#supplemental-metadata-sources-m13) | — |
| M14 | Optimize cross-database correspondence with offline ID mapping datasets | Partial | Planned | [Cross-database ID mapping](#cross-database-id-mapping-m14); `anibridge-mappings` and `BangumiExtLinker` integrated into `WorkCorrespondenceService` for W13, pending M13 consumers | 3.1.0 |
| M15 | Change the metadata source of an existing library work | Not started | Optional | [Per-work metadata source changes](#per-work-metadata-source-changes-m15) | — |

See the [implemented metadata and provider boundaries](implemented-requirements.md#external-metadata-and-local-catalog-m01m07).

#### Per-episode Metadata (M08)

Read per-episode titles, descriptions, durations and air dates according to source
capabilities. The initial presentation displays episode titles on anime detail
pages while retaining episode numbers; when a title is unavailable, preserve the
existing episode label. Reading other episode fields does not require displaying
them in the initial detail-page integration.

Bangumi provides a formal episode catalog with episode identities and numbering.
AniList provides limited streaming-episode titles and airing schedules, without a
guaranteed reliable mapping between streaming titles and episode numbers. Treat
missing fields and unsupported capabilities as unavailable rather than inventing
values or assuming both sources provide equivalent episode data.

Use confirmed work and episode associations when attaching metadata to local
episodes. Uncertain correspondences remain unresolved; do not infer cross-source
identity or numbering solely from similar titles. Cache available episode metadata
and expose refresh status. Provider outages and refresh failures must preserve
cached browsing and local playback, and metadata refresh must not overwrite manual
associations or corrections.

#### Anime Discovery (M10)

Provide a dedicated discovery page for browsing anime beyond the user's local
library and tracking list. Offer ways to explore newly airing or upcoming works,
popular works and categories, and to search and filter by available attributes
such as season, year, format and genre. Show the selected metadata source and make
available ordering, filters and data reflect that source's actual capabilities;
do not invent rankings, release dates or missing fields. Support pagination or
incremental loading and retain the browsing context when returning from a work.

Show enough information to evaluate each work and open its detail page. Where
available, indicate existing local or tracking status and offer explicit actions
to manage tracking or acquisition through their existing workflows. Browsing or
opening a work must not add it to a list, create a subscription or start a download.
Keep source identities distinct and do not merge works across providers based on
similar titles. The local poster library remains a separate view.

Provide usable loading, empty, unavailable and retry states, including partial
source results and refresh failures. Preserve any available cached content without
misrepresenting its freshness. The page must be usable on desktop and narrow screens
and with keyboard navigation. Validate discovery, filtering, pagination, source
capability differences, navigation and explicit-action boundaries, including source
failures and works already present in the user's library or tracking list.

#### Upcoming Airing Schedule (M11)

Provide a dedicated Schedule / Upcoming page so users can see upcoming episode
broadcasts across all currently watching works in one place without opening each
anime's detail page individually. Include all works actively being followed in the
connected tracking list (currently watching) that have announced or upcoming airing
information, and handle unconnected tracking accounts or empty watching lists with
clear guidance.

Present upcoming broadcasts in chronological order, grouped by local calendar day
(such as Today, Tomorrow and subsequent dates) with explicit time-zone context.
Each entry shows enough information to scan and act on: artwork, the work's
preferred display title, episode number, scheduled broadcast time and relevant
status cues (such as viewing progress, active subscription waiting state or local
playability). Opening an entry navigates to the work's detail page while preserving
the schedule browsing context; where a scheduled episode is already available
locally, expose playback without conflating broadcast time with file availability.

Reflect the selected metadata provider's actual airing capabilities rather than
inventing broadcast times or release dates. Keep airing schedule, viewing progress,
subscription state and local availability distinct. Separate future scheduled
broadcasts from already-aired history, unconfirmed entries and stale cached
snapshots. When the selected provider does not supply exact airing timestamps
(for example, date-only or unavailable airing schedules), communicate that
granularity or limitation clearly rather than fabricating clock times.

Populate and refresh schedule data efficiently so opening the page does not trigger
unbounded per-work provider requests (for example, capturing next-airing summaries
during tracking-list refreshes and batching schedule refreshes where the provider
supports it). Support explicit refresh while preserving cached schedule data and
indicating staleness during provider outages or refresh failures. Provide clear
loading, empty, unsupported-source and retry states. The page must fit the
application's adaptive navigation and remain usable on desktop, tablet and narrow
mobile screens as well as with keyboard navigation. Validate chronological
grouping, time-zone display, freshness and unconfirmed states, provider capability
differences, refresh failure recovery and navigation context preservation.

#### Additional Vertical Anime Providers (M12)

Expand support for single-season vertical anime databases beyond AniList and Bangumi—prioritizing MyAnimeList (MAL) for broader international tracking coverage, while evaluating other vertical databases (such as AniDB or Kitsu) selectively according to API constraints, rate limits and community value.

Each vertical provider must preserve capability honesty rather than inventing unsupported fields, keep permanent local work identities isolated per source, and isolate authentication, rate-limit and outage handling so one provider's failure never blocks local browsing or other providers. Vertical providers may also participate as auxiliary peers in verified cross-source enrichment without altering primary work identities or manual associations.

#### Supplemental Metadata Sources (M13)

Support enrichment-only sources that complement vertical anime providers without becoming primary catalog or tracking providers—for example, TMDB for multilingual episode titles, descriptions, episode stills and clean artwork; Fanart.tv for clear logos and artwork; and Syoboi Calendar for precise Japanese broadcast schedules and delay updates.

Restrict supplemental sources to the specific capabilities they provide and handle structural model differences explicitly (such as multi-season TV entries, specials seasons and episode offsets) instead of assuming 1:1 numbering with single-season anime entries. Outages, missing capabilities or ambiguous alignments must degrade gracefully to the primary work's own metadata, and cached enrichments must retain verifiable provenance so stale or invalidated evidence refreshes cleanly.

#### Cross-database ID Mapping (M14)

Incorporate maintained cross-database ID mapping datasets (currently `anibridge/anibridge-mappings` and `Rhilip/BangumiExtLinker` linking AniList, Bangumi, MAL, AniDB, TMDB, TVDB and IMDb with season and episode offsets) as an internal correspondence evidence layer stored in `cache.sqlite` rather than user-facing providers.

Resolve cross-source correspondence in layered priority: explicit user-confirmed links take highest precedence, followed by verified offline ID mappings (cross-checked against source metadata to guard against stale or erroneous community entries), and falling back to live cross-source search with bidirectional uniqueness verification for newly airing or unmapped works. Offline mappings reduce redundant online searches and enable season/offset alignment, while never merging permanent work identities or writing unconfirmed cross-source tracking updates to external accounts; unavailable or outdated mapping datasets must degrade cleanly.

#### Per-work Metadata Source Changes (M15)

Let users replace the metadata source of an existing library work when another
provider has more suitable titles, artwork or episode information. From the work
detail page, let users select the target entry and review affected file and
episode associations before confirming the replacement. Require users to resolve
ambiguous season or episode mappings, and preserve playback history for episodes
that can be mapped reliably.

The action applies to one work at a time. The default metadata source continues
to apply to future searches and recognition. Tracking account selection remains
independent of the work's metadata source.

### 2.3 Web Playback and Subtitles

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| P20 | Configure media preparation task concurrency | Partial | Optional | [Fixed single-worker queue; configurable concurrency optional](#media-processing-resource-controls-p20p21) | 0.2.0 |
| P21 | Limit CPU processing capacity per preparation task | Not started | Optional | [Supported processing methods and controls](#media-processing-resource-controls-p20p21) | — |
| P29 | Automatically play the next episode | Removed | Archived | [Removed in 1.6.3](#automatic-next-episode-playback-p29) | 1.3.0 |

#### Media Processing Resource Controls (P20–P21)

Media preparation has used a fixed single-worker queue since 0.2.0. Allow an
administrator to limit the impact of media preparation on the server:

- Configure how many preparation tasks may run concurrently and limit CPU processing
  capacity per task where the selected processing method supports it. Show when a
  requested limit cannot be enforced; do not imply an exact CPU usage percentage.
- Expose configured limits and queued, running and waiting states, including why a
  task is waiting. Validate settings and retain the last valid configuration across
  invalid changes and restart.
- Preserve manual task priority, cancellation, recovery and free-space
  protections. Applying a new limit must not corrupt active tasks or prepared files.

GPU-specific limits and exact resource enforcement depend on the selected encoder
and runtime and require separate feasibility validation.

#### Automatic Next-Episode Playback (P29)

Automatic next-episode playback first shipped in 1.3.0. The feature and its
setting were removed in 1.6.3. The manual next-episode action is tracked under P11.

The archived restoration proposal was to keep automatic continuation off by
default. When enabled, it would advance on natural playback end to the next
consecutive local regular episode and automatically select a playable version
using a consistent ordering.

#### Configuration and Storage Boundary (V2)

See the [archived V2 requirements and design](history.md#v2-requirements).

### 2.4 Viewing History and Tracking

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| W07 | Record separate rewatch history | Not started | Optional | — | — |
| W09 | Rate works through the connected tracking service | Not started | Optional | Read and update the work's rating using the connected provider | — |
| W10 | Add personal tags to works | Not started | Optional | — | — |
| W11 | Add personal notes to works | Not started | Optional | — | — |
| W13 | Bind works across providers to the connected external tracking service with automatic verified correspondence and manual fallback | Partial | Planned | [Cross-provider tracking binding](#manual-cross-provider-tracking-binding-w13); backend, durable table, and UI implemented | 3.1.0 |
| W14 | Maintain low-priority local work tracking as an optional fallback below cloud tracking | Not started | Optional | [Local fallback tracking](#local-fallback-tracking-w14) | — |

#### Delivery Notes (W)

- See [shared playback history (W06)](implemented-requirements.md#shared-playback-history-and-resume-w06-c05) for supported clients. Dedicated mobile client integration is tracked under C08.

#### Manual Cross-Provider Tracking Binding (W13)

Users may select metadata sources and external tracking accounts independently. Works from the same provider as the connected tracking account sync directly, while cross-provider works resolve in layered priority: explicit user-confirmed bindings (`tracking_bindings` in `anishelf.sqlite`, with optional `episode_offset`) take highest precedence, followed by verified automatic cross-source correspondence (`WorkCorrespondenceService` backed by M14 offline ID mappings and bidirectional metadata verification) when reliable, and falling back to manual user binding when automatic correspondence is unavailable or ambiguous.

Cross-database correspondence and offline ID mapping (M14) recommend candidate targets alongside direct search or ID/URL lookup. Automatic tracking requires bidirectional work verification and compatible episode numbering. Works with different or uncertain numbering require manual confirmation of the target and any offset. Users can inspect, override, adjust episode offsets, or remove manual bindings at any time without altering the work's primary metadata identity or losing local playback history.

#### Local Fallback Tracking (W14)

Optionally maintain lightweight local work-level tracking state (viewing status and episode progress) strictly as a lower-priority fallback below cloud tracking. Whenever an external tracking account is connected and the work resolves to a same-provider or confirmed cross-provider target (W13), cloud tracking remains the authoritative source of truth; local fallback state must never silently overwrite cloud progress or introduce automatic bidirectional conflict merging.

Local fallback tracking applies when no external tracking account is connected or when a work has no confirmed cloud target. If a user later connects a cloud account or confirms a cross-provider binding, cloud tracking takes precedence without destructive data loss.

### 2.5 Subscriptions and Resource Discovery

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| S15 | Upgrade an existing episode to a preferred release | Not started | Optional | — | — |

See [resource search and release selection (S09)](implemented-requirements.md#resource-search-and-release-selection-s09).

### 2.6 Downloads and Automatic Ingestion

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| D08 | Support multiple download clients | Not started | Deferred | — | — |
| D11 | Configure seeding policies | Not started | Optional | — | — |
| D12 | Configure download bandwidth schedules | Not started | Optional | — | — |
| D13 | Configure download storage policies | Not started | Optional | — | — |

### 2.7 Desktop and Other Clients

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| C03 | Read external-player state when the selected integration exposes it, including playing/paused state, position, and playback end | Not started | Deferred | Browser invocation reads no native state | — |
| C04 | Control desktop playback, pause, and seeking from the Web | Not started | Optional | — | — |
| C06 | Manage multiple devices and transfer playback sessions | Partial | Optional | [Device sessions; playback transfer remains](#desktop-delivery-notes) | 2.0.0 |
| C08 | Android and iOS applications for connecting to a remote Anishelf server, browsing the library and playing media with the shared Web player | Not started | Deferred | — | — |
| C11 | Mobile picture-in-picture playback | Not started | Optional | — | — |
| C12 | Casting | Not started | Optional | — | — |
| C13 | Mobile background playback | Not started | Optional | — | — |
| C14 | Mobile offline viewing | Not started | Deferred | — | — |

#### Desktop Delivery Notes

- **C06:** The device-session API supports listing and revocation. The
  remaining scope is an explicit transfer of an active built-in playback session
  to another device. Stop playback at the origin and continue on the destination
  at the transferred position.

See [implemented desktop and fullscreen support (C07, C16)](implemented-requirements.md#desktop-application-and-web-fullscreen-c07-c16),
[playback version selection (C10)](implemented-requirements.md#playback-version-selection-c10),
[desktop offline caching (C15)](implemented-requirements.md#desktop-offline-caching-c15),
and the [client design](development/clients.md). A TV application is outside
the planned scope.

### 2.8 External Tracking Services

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| T06 | Connect and synchronize multiple tracking services | Not started | Deferred | — | — |

### 2.9 Interface, Settings, and Maintenance

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| O03 | Dashboard for continued viewing, new episodes, downloads, and exceptions | Not started | Optional | — | — |
| O09 | Support multiple users and permissions | Not started | Optional | — | — |
| O25 | Configure a storage limit for prepared copies | Removed | Archived | [Removed in 1.6.3](#prepared-copy-storage-limit-o25) | 0.2.6 |
| O26 | Configure the regular source refresh interval in Web Settings | Removed | Archived | [Removed in 1.6.3](#source-refresh-interval-o26) | 1.0.0 |
| O27 | Online database hot backup without stopping Backend | Not started | Optional | [Online database hot backup](#online-database-hot-backup-o27) | — |

#### Online Database Hot Backup (O27)

Provide an API or CLI command to export a consistent snapshot of `anishelf.sqlite`
using SQLite's online backup mechanism (`db.backup()`) without stopping a running
Backend process.

#### Prepared Copy Storage Limit (O25)

The prepared-copy quota and its setting were removed in 1.6.3. Preparation
uses available disk space and the system's free-space reserve.

The archived restoration proposal would add an opt-in total limit, show usage
and the limit on the Prepared copies page, and offer manual cleanup when a new
copy would exceed the limit. Lowering the limit would preserve existing copies.

See [O18](implemented-requirements.md#prepared-copy-storage-o18) for the retired
cache budget setting.

#### Source Refresh Interval (O26)

The Web setting was removed in 1.6.3, leaving a 30-minute interval for regular
source refreshes.

The archived restoration proposal would let administrators configure the
regular RSS and Jackett refresh interval in Web Settings, with a default of
30 minutes. Manual checks, retries and backoff, historical pagination and
airing-based scheduling would retain their own behavior.

See [Configuration File Editor (O19)](implemented-requirements.md#configuration-file-editor-o19)
for the in-app YAML workflow.

#### Configuration File Loading

Backend reads `settings.json`, `acquisition-profiles.yaml` and
`transcode-profiles.yaml` from the application data directory at startup.
Settings saved in the app update disk and memory. The YAML editor's
**Save and apply** action validates, saves and publishes the profile catalog in
the running Backend. To apply an external edit, reopen the editor and choose
**Save and apply**, or restart Backend.

External edits to `settings.json`, deployment environment variables and container
configuration take effect at startup. Startup validation reports invalid custom
profile files and uses the built-in fallbacks. Malformed persistent settings block
startup.

#### Logging Maintenance (O11–O13)

See [implemented requirements](implemented-requirements.md#logging-maintenance-o11o13).

## 3. Rules for Future Features

These acceptance constraints apply to relevant delivered and future capabilities.
Optional features do not automatically become dependencies of planned work.

- **Keep states separate:** tracking, subscriptions, downloads, file availability, and viewing status are independent. Deleting a watched file must not erase its history.
- **Verify ingestion:** download completion alone does not prove that a file exists or is playable.
- **Make subscription scope explicit:** show the starting episode and backlog range. Reading an AniList list must not silently start bulk downloads. Watching creates subscriptions only within an explicitly enabled policy and accepted backlog scope (S10).
- **Allow uncertainty:** send unresolved local file associations to Review. Skip uncertain acquisition candidates and record the reason (S04).
- **Recover without duplication:** polling, retries, and restarts must not create duplicate active downloads.
- **Protect original files:** cancellation and deletion are distinct. Moving files must account for seeding and path associations.
- **Preserve local playback and pending intent:** save source positions/history independently and persist accepted AniList updates before delivery; remote failures must not block playback. Pending intent is not confirmed remote state.
- **Avoid inflated progress:** keep actual source playback history separate from AniList cumulative progress and derived episode indicators. Watching a later episode must not silently imply all earlier episodes were watched.
- **Reject stale events:** delayed player updates must not overwrite newer progress or manual corrections.
- **Validate compatibility:** browser, codec, subtitle, and hardware support must be demonstrated with real media samples.

## 4. Improvements

These entries improve existing capabilities. Feature IDs retain their original
status and delivery information; work IDs track specific proposed changes. All
item tables use the same columns, with `—` where a value is not recorded or applicable.
Details and acceptance criteria may be refined as decisions are made.

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| L16 | Improve local file recognition using confirmed failure cases | — | — | [Matching improvements from real failures](#matching-improvements-from-real-failures-l16) | — |
| WI16 | Identify media by its actual contents | Not started | Optional | [Media identification during scanning](#media-identification-during-scanning-wi16) | — |
| WI19 | Reduce repeated requests on slow or unstable networks | Not started | Optional | [Weak-network caching](#weak-network-caching-wi19) | — |
| WI20 | Connect media storage across machines and providers | Not started | Optional | [Extensible storage nodes](#extensible-storage-nodes-wi20) | — |
| WI21 | Persist allowlisted read-only client query caches across reloads | Not started | Optional | [Persistent client query cache](#persistent-client-query-cache-wi21) | — |
| WI22 | Cache hot media inspections and artwork bytes in server memory | Not started | Optional | [Hot-read in-memory LRU caches](#hot-read-in-memory-lru-caches-wi22) | — |

#### Weak-Network Caching (WI19)

Reduce repeated network requests by reusing cached client data and coalescing
identical in-flight requests. Reopening an unchanged view within its freshness
window reuses available data. A failed refresh keeps cached data visible and
indicates its freshness. Explicit refresh and changes that invalidate cached
data still trigger a new request.

#### Persistent Client Query Cache (WI21)

Complement WI19 by persisting a strict allowlist of read-only TanStack Query
caches (such as the anime library list and anime detail views) in IndexedDB so
reopening the Web or Desktop client over slow WAN links renders cached data
immediately while revalidating in the background. Exclude authentication,
settings, playback progress, live download/preparation state and review queues,
and wipe IndexedDB on sign-out, Desktop server switch and client version updates.

#### Hot-Read In-Memory LRU Caches (WI22)

Add bounded server-side in-memory LRU caches for recently deserialized
`media_inspections` (for example 500 entries) and hot artwork byte buffers (for
example 32 MiB) if disk I/O profiling shows repeated read bottlenecks after
SQLite page-cache tuning and `immutable` browser caching are in place.

#### Extensible Storage Nodes (WI20)

Allow one Anishelf installation to discover and play media across storage nodes,
including network storage, cloud drives and storage hosted on other servers.
Show each node's connection status and capabilities. The media library spans
the configured nodes, which can use separate filesystems. Preserve stable
resource identity and library associations when a
node is temporarily unavailable or reconnected. Report node-specific errors and
continue serving resources from healthy nodes when another node fails. Define
authentication, supported provider protocols, indexing behavior, playback delivery,
credential protection and resource operation capabilities for each provider; do not
assume every node supports writes, seeking or server-side preparation. Validate
reconnection, partial outages, duplicate paths and node removal without silently
losing library history or exposing credentials.

#### Matching Improvements from Real Failures (L16)

For local file recognition, collect representative failure cases with user-confirmed expected works and episode mappings, preserving filename, directory and release provenance. Diagnose extraction, candidate retrieval, ranking, numbering and admission separately. Prioritize recurring failures such as shortened titles, season/part ambiguity, continuous numbering and end-of-series markers; do not lower admission thresholds solely to improve corpus coverage.

#### Media Identification During Scanning (WI16)

Improve resource discovery to identify video from actual media evidence rather than
relying solely on its filename extension. Discover valid video with misleading,
unrecognized or missing extensions, and distinguish it from non-video files using
video extensions. Identify the container and streams when evidence is available;
do not treat an extension or a successful container identification alone as proof
that a video stream exists or that the file is playable.

Keep unexamined, confirmed-video, confirmed-non-video and inconclusive results
distinct. An unavailable tool, unreadable or still-changing file, timeout, malformed
file or incomplete inspection must not be presented as a conclusive non-video
result. Preserve previously indexed resources and their associations when inspection
is inconclusive, provide useful diagnostics and allow a later retry. Confirmed
non-video results must not be automatically admitted as videos. Preserve root access
and symbolic-link boundaries, and never modify source files during inspection.

Make initial and incremental scans usable for large libraries: bound inspection
resources, support cancellation, reuse results only while tied to the same file
version, and re-evaluate changed files. Define candidate discovery so that supported
videos without conventional extensions can be found without claiming that every
file was fully verified when inspection is limited. Surface scan progress and
incomplete results without blocking access to existing library data. Format
identification is separate from playback compatibility and complete-file integrity.

Validate the behavior with representative real or synthetic media and non-media
fixtures, including misleading and absent extensions, audio-only containers,
damaged and incomplete files, unavailable inspection, changed files, and large
directory scans. Record coverage and limitations.

## 5. Bugs

Reported bugs may require reproduction and confirmation. Record observed and expected
behavior, impact, reproduction conditions and verification evidence as they become known.

See [resolved bugs](implemented-requirements.md#resolved-bugs) for B01 and
its verification scope.

## Client playback and manual preparation

See the [playback design](development/playback.md) and the
[manual preparation guide](guide/manual-preparation.md).

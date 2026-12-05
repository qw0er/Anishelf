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
The current release is 2.3.3.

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
| M10 | Discover anime beyond the user's library | Not started | Planned | [Anime discovery](#anime-discovery-m10) | — |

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

#### Delivery Notes (W)

- See [shared playback history (W06)](implemented-requirements.md#shared-playback-history-and-resume-w06-c05) for supported clients. Dedicated mobile client integration is tracked under C08.

### 2.5 Subscriptions and Resource Discovery

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| S09 | Unify resource search and release selection across download and subscription workflows | Partial | Planned | [Resource search and release selection](#resource-search-and-release-selection-s09) | 1.0.0 |
| S15 | Upgrade an existing episode to a preferred release | Not started | Optional | — | — |

#### Resource Search and Release Selection (S09)

Search operates on one work and the episodes in the request or subscription
scope. Each workflow determines which sources to query. Candidate matching,
deduplication, filtering and ranking follow the same rules across sources.

| Entry point | Search behavior |
| --- | --- |
| Direct episode download, single or batch | Query the configured Jackett sites, merge their candidates and select from the combined results using the global release profile. Explicit download requests bypass profile preference waiting periods. A batch shares one discovery pass for its requested episodes. |
| Initial automatic subscription discovery | Compare verified episode coverage and release preferences across configured Jackett sites, then bind one selected source for subsequent checks. |
| Scheduled or manual check of a bound subscription | Check the bound Jackett site or RSS feed first. The planned fallback searches configured Jackett sites for each requested episode that has no eligible release at the bound source. Combine and rank fallback candidates with the subscription's applicable profile. Keep the source binding for the next check. |
| Manual magnet or torrent file | Inspect the supplied torrent and let the user confirm its episode mapping. |

Use the available work titles as search terms and merge keyword results before
assessing releases. Confirm the work and episode match, apply the release
profile, deduplicate candidates, and exclude episodes that are already available
or have an active download. Select at most one release per episode, including
episodes covered by a verified season pack. Apply the same ranking to candidates
from every site queried for that episode. A candidate held by a subscription's
profile waiting period still counts as eligible. See [matching and release profiles](implemented-requirements.md#delivery-notes-s),
[keyword collection](implemented-requirements.md#merged-keyword-search-results-wi13),
and [search title selection](implemented-requirements.md#chinese-search-titles-and-merged-names-wi14).

Distinguish a successful search with no eligible release from a source error or
an incomplete search. Preserve source-specific diagnostics and the reasons for
skipping releases. A failed or incomplete source check does not by itself
trigger the no-candidate fallback. Scheduled checks and **Check now** use the
same source-selection policy.

Direct downloads already search across sites, and initial subscriptions already
compare sources. Bound subscriptions currently check only their saved source.
The remaining work covers consistent candidate handling across the workflows
and cross-site fallback for bound subscriptions.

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
| C03 | Read external-player state when the selected integration exposes it, including playing/paused state, position, and playback end | Not started | Optional | Browser invocation reads no native state | — |
| C04 | Control desktop playback, pause, and seeking from the Web | Not started | Optional | — | — |
| C06 | Manage multiple devices and transfer playback sessions | Partial | Optional | [Device sessions; playback transfer remains](#desktop-delivery-notes) | 2.0.0 |
| C08 | Android and iOS applications for connecting to a remote Anishelf server, browsing the library and playing media with the shared Web player | Not started | Planned | — | — |
| C10 | Prefer a ready prepared copy by default when one is available | Partial | Planned | [Default asset and explicit version choice](#playback-version-selection-c10) | 1.6.0 |
| C11 | Mobile picture-in-picture playback | Not started | Optional | — | — |
| C12 | Casting | Not started | Optional | — | — |
| C13 | Mobile background playback | Not started | Optional | — | — |
| C14 | Mobile offline viewing | Not started | Planned | — | — |

#### Desktop Delivery Notes

- **C06:** The device-session API supports listing and revocation. The
  remaining scope is an explicit transfer of an active built-in playback session
  to another device. Stop playback at the origin and continue on the destination
  at the transferred position.

See [implemented desktop and fullscreen support (C07, C16)](implemented-requirements.md#desktop-application-and-web-fullscreen-c07-c16),
[desktop offline caching (C15)](implemented-requirements.md#desktop-offline-caching-c15),
and the [client design](development/clients.md). A TV application is outside
the planned scope.

#### Playback Version Selection (C10)

Honor an explicitly selected asset. With no explicit selection, open a ready
prepared copy for the current source version when one is available. Open the
original file otherwise. Base this default on the copy's availability, without
probing the client's playback compatibility or trying the original first.

Current playback defaults to the original. Users can select the original or a
completed copy explicitly, and playback failures show an explanation and retry
controls. The prepared-copy default is the remaining work. See the
[manual preparation guide](guide/manual-preparation.md).

### 2.8 External Tracking Services

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| T06 | Connect and synchronize multiple tracking services | Not started | Deferred | — | — |

### 2.9 Interface, Settings, and Maintenance

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| O03 | Dashboard for continued viewing, new episodes, downloads, and exceptions | Not started | Optional | — | — |
| O09 | Support multiple users and permissions | Not started | Optional | — | — |
| O19 | In-app editor for custom configuration files | Not started | Planned | [Configuration file editor](#configuration-file-editor-o19) | — |
| O24 | Separate disposable cache from persistent application data | Not started | Deferred | [Disposable cache and persistent data](#disposable-cache-and-persistent-data-o24) | — |
| O25 | Configure a storage limit for prepared copies | Removed | Archived | [Removed in 1.6.3](#prepared-copy-storage-limit-o25) | 0.2.6 |
| O26 | Configure the regular source refresh interval in Web Settings | Removed | Archived | [Removed in 1.6.3](#source-refresh-interval-o26) | 1.0.0 |

#### Disposable Cache and Persistent Data (O24)

Separate disposable, rebuildable cache from persistent state in the application
data layout. Make the cache location identifiable and safe to clear
independently. Clearing it preserves configuration, credentials, library
associations, viewing history and pending operations. Classify data by whether
it can be regenerated without losing user state.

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

#### Configuration File Editor (O19)

Provide an in-app editing panel for supported configuration files that currently
require manual file editing, initially custom acquisition and transcode profile
YAML files. Show the current content, documented examples and field guidance;
allow users to edit a draft, validate it, explicitly
save it or discard changes. Preserve comments and formatting when saving. Display
syntax and validation errors with field paths and line/column locations where
available, and explain the [configuration file loading rules](#configuration-file-loading).
Detect concurrent file changes before saving and keep the previous valid file on
validation or write failure. Built-in profiles remain read-only.

#### Configuration File Loading

Read `settings.json`, `acquisition-profiles.yaml` and `transcode-profiles.yaml`
from the application data directory at Backend startup. External file edits, including atomic file replacement, take effect only
after restarting Backend. There is no automatic file watching or manual reload
command. Configuration-file hot reload is outside the current scope.

Settings saved through the application continue to update disk and memory on save.
Edits saved through the proposed YAML editor follow the same startup loading
rule as external file edits. Deployment environment variables and container
configuration also remain restart-bound. Startup validation reports invalid
custom files and uses the documented built-in fallbacks. Malformed persistent
settings block startup.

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

#### Weak-Network Caching (WI19)

Reduce repeated network requests by reusing cached client data and coalescing
identical in-flight requests. Reopening an unchanged view within its freshness
window reuses available data. A failed refresh keeps cached data visible and
indicates its freshness. Explicit refresh and changes that invalidate cached
data still trigger a new request.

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

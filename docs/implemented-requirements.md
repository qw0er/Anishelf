# Implemented Requirements

This document records delivered capabilities, including capabilities later removed.
Known limitations and device test coverage are recorded separately. Shared
context may mention partially delivered capabilities; their remaining work is tracked
in [Requirements](requirements.md). The recorded status has not been independently
reverified as part of this document split. Item-table fields use the same definitions as
[Requirements](requirements.md#2-feature-inventory-and-version-tracking); `—` in Status
means no separate status is recorded, not that verification is implied.

### 2.0 Delivered V1 Foundation

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| V01 | Resource directory configuration | Complete | — | [Single-root setup; multi-root support under L12](#delivery-notes-v) | 0.1.0 |
| V02 | Library scanning | Complete | — | [Startup/manual scans and filesystem updates](#delivery-notes-v) | 0.1.0 |
| V03 | Resource browsing | Complete | — | Actual directory hierarchy, original filenames, stable natural sorting, and parent navigation | 0.1.0 |
| V04 | Web playback | Complete | — | Browser playback of supported original media with seeking | 0.1.0 |
| V05 | Basic playback controls | Complete | — | Play, pause, seek, volume, fullscreen, and return to the original directory | 0.1.0 |
| V06 | Failure feedback | Complete | — | Missing/unreadable resources and unsupported-media or playback errors | 0.1.0 |

#### Delivery Notes (V)

- **V01:** Original single-root setup; multiple persisted roots and per-root feedback are delivered under L12.
- **V02:** Automatic scans at startup and after resource-root changes; filesystem monitoring or scheduled refresh and manual rescans; recursive video discovery; repeated scans without duplicate paths; additions and removals reflected. **Release record:** 0.1.0; 0.4.1 (filesystem monitoring).

Original V1 delivered read-only originals, resource-root confinement, persistent root settings, and visible scan states. L13 and L19 add explicit confirmed moves and deletion. Subtitle loading, saved progress, and media preparation are V2 additions.

### 2.1 Resource Access and Library

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| L05 | Search filenames recursively | Complete | — | Name search within the current directory and its descendants | 1.3.0 |
| L18 | Choose file and directory sorting | Complete | — | Natural-name, size, or modification-time sorting | 1.3.0 |
| L06 | Watch filesystem changes and update the library incrementally | Complete | — | [Incremental updates with monitoring recovery](#delivery-notes-l) | 0.4.1 |
| L07 | Parse anime titles, seasons, episode numbers, and release variants from filenames | Complete | — | Filename/directory extraction with preserved evidence | 0.3.0 |
| L08 | Review unidentified files and manually link or correct anime and episode associations | Complete | — | [Automatic admission and protected manual Review](#delivery-notes-l) | 0.3.0 |
| L09 | Distinguish regular episodes, specials, continuous season numbering, and multi-episode files | Complete | — | [Episode proposals, ambiguity and confirmed corrections](#delivery-notes-l) | 0.3.0 |
| L10 | Associate multiple file versions with an episode and select a version for playback | Complete | — | Episode associations and Web version selection with changed-file protection | 0.3.0 |
| L12 | Configure and manage multiple resource roots | Complete | — | [Separate roots with partial-failure recovery](#delivery-notes-l) | 0.4.1 |
| L13 | Move files or folders with preservation rules | Complete | — | [Confirmed same-filesystem moves; history retained](#delivery-notes-l) | 1.3.0 |
| L19 | Delete files or folders with preservation rules | Complete | — | [Confirmed recursive deletion; history retained](#delivery-notes-l) | 1.3.0 |
| L14 | Download an existing original media file from the Web interface to the user's device | Complete | — | — | 0.2.5 |
| L15 | Batch Review with shared work selection and episode-number offset previews | Complete | — | [Grouped association of pending files](#batch-review-l15) | 3.0.0 |
| WI10 | Prevent interface flicker when adding a work | Complete | — | [Library and detail refresh continuity](#library-and-detail-refresh-continuity-wi10) | 1.5.0 |

#### Delivery Notes (L)

- **L06:** Linux and macOS use incremental filesystem events; Windows uses scheduled refreshes every 60 minutes. Failures preserve indexed entries and report degraded status. **Release record:** 0.4.1 (monitoring); 2.0.0 (Windows scheduled refresh).
- **L08:** Clear-match automatic admission, manual Review and protection against conflicting corrections. Since 1.4.1, Review can re-identify an available pending resource's directory or all pending resources in the background, preserving confirmed and rejected decisions. Pending Review includes only available resources. Since 3.0.3, the Associated and Rejected lists also show only available resources by default. **Show unavailable items** includes past decisions for unavailable resources in those lists.
- **L09:** Candidate-specific episode proposals, unresolved ambiguity and confirmed corrections.
- **L12:** Multiple non-overlapping paths, separate Files entries, partial scan recovery and preserved settings/history.
- **L13:** Confirmed same-filesystem moves with retained decisions/history and writable deployment.
- **L19:** Confirmed recursive deletion with retained decisions/history and writable deployment.

The poster library supports Title, Recently added, Recently updated and Unwatched
first sorting. Unwatched first is the default: works with locally available episodes
beyond the tracking provider's cumulative progress precede other works; each group
uses title order. Unknown progress and remote-only works receive no unwatched priority.
Recently updated uses the local Catalog work update timestamp; remote-only works use
the provider list-entry update timestamp, falling back to the list fetch time.
Recently added retains local Catalog creation-time ordering. Files search matches names in the current directory and its subdirectories, showing each result’s relative parent path. Directories remain ahead of files; size and modification-time sorting applies to files, with natural name order breaking ties.

#### Batch Review (L15)

Review groups related unmatched files using their source root, directory, and
title and season/part evidence. A previously confirmed sibling can suggest the
work when confirmed siblings agree. Users choose the files and work, can adjust
episode numbers per file, and preview the proposed associations with a shared
offset for regular episodes before confirming. Duplicate episode numbers are
flagged and excluded from the default selection.

Confirmation preserves parsing evidence and source history. When a file becomes
unavailable or changes after the preview, the batch is rejected without applying
a subset. Existing associations can be replaced explicitly in single-file
Review. The batch workflow applies only to pending files and requires no learned
rules.

#### Library and Detail Refresh Continuity (WI10)

Implemented on 2026-11-05. Resource-index revision changes keep existing Library
cards and local/provider-key detail content visible while the new publication loads.
Successful responses replace the displayed data; revision-specific query keys still
isolate old and new requests. Placeholder content does not populate the new cache.
Reuse is limited to the same resource-root configuration and work identity; Library
reuse also checks tracking account/generation and filters, retaining its existing
pagination behavior.

Local detail components retain their identity across revision changes, preserving
selection and spoiler controls. Artwork no longer remounts solely because a work
update or metadata fetch timestamp changes; changed artwork URLs still update images.
Index-publication refreshes emit a debug log containing the previous and new revisions.

**Validation:** Biome, frontend type checks and architecture checks passed. All 502
frontend tests passed across 83 files, including regression coverage for content and
artwork continuity, retained spoiler state, updated responses and query-owner
isolation. Real-browser visual acceptance remains pending. No first release is assigned.

#### Multi-root resource management (L12)

Users can save multiple absolute server resource paths in Settings; removing all
roots returns to setup mode. Canonically duplicate or nested roots and overlap with the
data directory are rejected, including aliases through symlinks. Multiple roots
are browsed as distinct Files entries. Identical relative filenames remain distinct
resources, and reordering roots does not change their identities.

Healthy roots continue to update if another root is unavailable. Failed roots
retain their previous index and report availability/warnings; all-root failure
must not publish an empty library. Removing a root hides its resources while
preserving accepted associations and playback history. Restoring it makes those
records reusable. Legacy single-path settings and durable source records upgrade
without discarding history. Filesystem watching is delivered separately under L06.

#### Move and delete resources (L13, L19)

Users can move an indexed media file or folder into an existing directory while
retaining its name, or permanently delete a file or entire folder. Folder operations
include subtitles and non-media descendants. Separate rename, copy, automatic
organization and retention-policy controls are outside the delivered scope.

Require explicit confirmation before moving or permanently deleting resources.
Reject configured roots, symlinks, special files, overwrites, moves into the source
subtree and moves across filesystems. Moves between configured roots on the same
filesystem are supported. Reject stale or unsafe operations and refresh affected
library entries after success or partial failure; report incomplete changes clearly.

Preserve accepted associations, viewing history, tracking state, settings and generated
media copies. Removed sources become unavailable. Moved files undergo identification
and Review again; existing source associations are not automatically transferred.
Deletion has no recycle bin and does not guarantee immediate disk-space recovery.
Download and seeding clients are not controlled by these operations. Read-only media
remains playable, but move/delete requires write access and a supported deployment.
See [resource operation design](development/architecture.md#confirmed-resource-operations)
for execution constraints and [deployment guidance](guide/deployment.md) for prerequisites.

#### Filesystem Monitoring and Incremental Updates (L06)

On Linux and macOS, watch configured roots recursively for file and directory changes and refresh affected entries incrementally. Avoid treating incomplete, actively written files as ready for identification or playback. On Windows, refresh configured roots on a 60-minute schedule instead. Preserve resource-root restrictions, manual associations and viewing history.

Keep startup scanning and explicit manual rescans for initial discovery and reconciliation. Known monitoring failures must trigger recovery and reconciliation. Detect unavailable monitoring or lost events, report degraded monitoring and provide reconciliation and retry; an inaccessible root must not be treated as an empty library. See [Filesystem monitoring](development/architecture.md#resource-directory-isolation).

#### Resource Identification (L07–L10)

Identify works and episodes from filenames, directory context and available external
metadata. Explain proposed matches and conflicts. Similar candidates, unsupported
numbering assumptions and uncertain episode mappings require Review instead of a
forced association. Do not assume an unmarked title is season one or infer numbering
across unrelated works, seasons or releases without supporting evidence.

Preserve original numbering and evidence alongside confirmed associations, including
specials, continuous numbering and multi-episode files. Review must show the proposed
work and episode mapping and explain why automatic identification was withheld.
Manual corrections survive rescans and metadata refresh; reassociation must not
silently delete playback history. Multiple file versions remain selectable without
counting as separate episodes. Matching algorithms and admission policy belong in
[Architecture](development/architecture.md#delivered-anime-library-workflow).

#### Download Existing Media (L14)

- Provide a download action for an individual library file, preserving its original filename and contents.
- Transfer the existing original file without transcoding or modifying the server copy.
- Apply the same resource-root restrictions and access controls as playback; report missing or unreadable files.
- Initially exclude batch downloads, directory archives, and managed offline libraries.

Downloads are available from file actions and playback options. This capability
transfers an existing file to the user’s device; automatic acquisition through
qBittorrent is a separate capability (D01–D07).

### 2.2 Anime Metadata

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| M01 | Search external anime metadata and store provider identifiers | Complete | — | [AniList/Bangumi search with stable work identities](#delivery-notes-m) | 0.3.0 |
| M02 | Display covers, aliases, descriptions, seasons, episode counts, airing information, and available same-provider work relations | Complete | — | Cached details, artwork, available episode data and same-provider relations | 0.3.0 |
| M03 | Provide anime detail and episode views, organizing the library by title | Complete | — | [Poster library, work details and episode/version actions](#delivery-notes-m) | 0.3.0 |
| M04 | Manually select, correct, and refresh metadata mappings | Complete | — | Review selection/reassociation, episode corrections and metadata refresh | 0.3.0 |
| WI11 | Prioritize upcoming broadcast plans on work details | Complete | — | [Announced future airtimes and next-broadcast highlight](#delivery-notes-m) | 1.4.1 |
| M05 | Cache metadata so external outages do not prevent browsing or playback | Complete | — | [Cached browsing and playback during provider outages](#delivery-notes-m) | 0.3.0 |
| M06 | Multiple independently selectable metadata providers | Complete | — | [Source selection and isolated identities](#delivery-notes-m) | 1.0.6 |
| M07 | Preserve multilingual program titles, aliases and descriptions with language tags, original language and locale-independent IDs | Complete | — | Available provider language information and stable local identities; no invented translations | 0.3.0 |
| M08 | Read per-episode metadata and display episode titles on anime detail pages | Complete | — | [Per-episode metadata](#per-episode-metadata-m08) | 3.2.0 |
| M09 | Save a title display preference, including available Bangumi Chinese titles | Complete | — | [Title display preference](#title-display-preference-m09) | 1.4.2 |
| M11 | View upcoming broadcast schedule across currently watching anime | Complete | — | [Upcoming airing schedule](#upcoming-airing-schedule-m11) | 3.3.0 |

#### Delivery Notes (M)

- **M01:** AniList and Bangumi search behind permanent project work IDs; each project identity belongs to exactly one source. **Release record:** 0.3.0 (AniList); 1.0.6 (multi-source); 1.4.2 (source-isolated identities).
- **M02 / WI11:** Broadcast-plan improvements are complete: provider-announced future airtimes appear first, the next broadcast is highlighted, aired history is collapsed, and dates include the local weekday and time zone. Detail metadata supplies the next broadcast when schedule pages are incomplete. Cached plans remain visible; elapsed plans await refreshed confirmation. Unannounced dates are not estimated. **Release record:** 1.4.1 (broadcast-plan improvements).
- **M03:** Default poster library, work details, episode/version playback and file-list location from available-version actions. **Release record:** 0.3.0; 1.0.6 (file location).
- **M05:** Durable metadata/artwork caching, refresh/retry and retained snapshots during outages.
- **M06:** **Delivered:** Independently selectable AniList/Bangumi search, persisted default source, isolated identities and source-specific Tracking availability. Verified supplemental titles preserve separate source identities. **Release record:** 1.0.6 (partial); 1.4.2 (source-isolated identities; complete).

#### Upcoming Airing Schedule (M11)

Schedule shows announced broadcasts for Watching and Rewatching works over
14 local calendar days, including today. Entries are grouped by local day and
show artwork, preferred title, episode, time and available viewing progress.
Work details retain the return path to Schedule. A matching local episode can
be opened from the schedule when playback is available.

Supported sources are queried in batches. Next-airing summaries provide a
fallback while range data is loading or unavailable. Cached and partially
refreshed results remain visible with freshness indicators, and users can
request a refresh. Elapsed unconfirmed broadcasts are shown separately under
**Awaiting confirmation**. Unsupported sources, disconnected tracking and empty
lists have guidance. Local tracking uses cached metadata, which may be outdated.
The schedule uses announced times without extrapolating weekly broadcasts.

#### Per-episode Metadata (M08)

Local and tracking-only detail pages show the episode number and preferred title
for matched regular episodes, including aired episodes without files. Missing
titles and unresolved matches keep the existing label. Custom labels take
precedence. The episode catalog never creates local episodes, establishes airing
progress, changes file associations or updates Tracking.

Bangumi supplies original and Chinese titles, descriptions, durations and air
dates when available. Only titles appear in the episode list. AniList works can
use Bangumi episodes after work and numbering verification. Streaming link order
and title similarity alone cannot establish an episode match. Specials, movies
and non-aligned numbering remain outside this regular-episode catalog.

The list remains usable while titles load. Manual metadata refresh also requests
the episode catalog. Refresh failures retain cached titles and local playback.

#### Title Display Preference (M09)

Settings persist a global preference for Chinese, original, English or romaji titles,
independently of interface language and metadata source. Original is the default.
Display projections select a nonempty preferred title, then the original title,
then the first available title and finally the existing fallback or work ID.
Chinese requires an explicit `zh` or `zh-*` source language tag; English and romaji
use explicit title roles or search roles. Multiple Chinese titles retain source order.
Library cards, details, search results, related works and Review use the same policy.
Changing the setting refreshes page projections; persistence failures retain the
saved preference. Display selection preserves source-title order and snapshot identity.

Local and Tracking-only posters use the same Metadata title cache. Missing preferred
titles on the current page trigger bounded, deduplicated background name enrichment,
without requiring a detail-page visit or delaying the existing cards. Verified names
persist in the project cache and appear automatically as the page refreshes. No-match
and failed attempts have retry cooldowns; unavailable or unverified names continue to
use the fallback. File availability does not determine title availability. Tracking
search and acquisition evidence remain independent of poster-title selection.

#### External Metadata and Local Catalog (M01–M07)

External anime metadata is a dependency of the delivered identification workflow, not a later tracker integration. Users select AniList or Bangumi for each search. Automatic recognition searches the persisted default source only. Retain available aliases, language information, episode data and work relations according to source capabilities. Provider changes must not silently replace confirmed local work or episode associations. Cache fetched metadata with refresh status and preserve user corrections. Outages must not block already-cached browsing or existing file playback; unavailable candidate or episode information remains explicitly unresolved.

Each project identity belongs to one source entry. Cross-source association, ID
aliases and metadata composition are unsupported. Historical groups are split during
migration while preserving the primary project ID and local confirmations. Bangumi
schedules and relations are not currently supplied. Bangumi episode identities are
available for tracking; a general canonical episode catalog is not currently supplied.

Provider and parser uncertainty is handled through Review. Provider-required service access is distinct from T01–T05 personal account authorization, personal list access and viewing-state updates; basic identification must not require the user to authorize a personal tracker account.

Available episode versions expose Show in Files through their file action menu. It opens the corresponding file in Files without starting playback. Multiple versions target their own files; unavailable versions expose no file commands. Detailed interaction conventions remain in the [design system](development/design-system.md).

### 2.3 Web Playback and Subtitles

The release records below describe delivered capabilities at their first release.
As of 2.1.0, Web and desktop use libmedia-react-player. The player reads selected
embedded subtitle tracks and their fonts from the active media file. See the
[current playback direction](requirements.md#client-playback-and-manual-preparation).

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| P03 | Select or disable external VTT/SRT/ASS/SSA subtitles | Complete | — | — | 0.2.0 |
| P08 | Discover and select embedded subtitles and load ASS/SSA tracks on demand | Complete | — | [Embedded track selection and loading](#subtitles-and-embedded-extraction-p03-p08-p09-p16) | 0.2.0 |
| P09 | Render styled ASS/SSA with fonts and support embedded bitmap subtitles | Complete | — | [Styled and bitmap rendering](#subtitles-and-embedded-extraction-p03-p08-p09-p16) | 0.2.0 |
| P16 | Play embedded bitmap subtitles in the Web player | Complete | — | [Direct PGS and VobSub playback in MKV](#subtitles-and-embedded-extraction-p03-p08-p09-p16) | 1.6.0 |
| P06 | Remux matching streams during manual preparation | Complete | — | Subject to profile and container constraints | 0.2.0 |
| P07 | Prepare full-file Web-compatible copies with seeking and avoid unnecessary re-encoding | Complete | — | Completed-file preparation, reuse, cancellation, retry and recovery | 0.2.0 |
| P12 | Hardware-accelerated transcoding | Complete | — | [Hardware encoding through custom FFmpeg profiles](#delivery-notes-p) | 0.2.0 |
| P10 | Select audio tracks | Complete | — | — | 0.2.0 |
| P23 | Adjust subtitle timing | Complete | — | — | 0.2.0 |
| P24 | Change playback speed | Complete | — | — | 0.2.0 |
| P25 | Use playback keyboard shortcuts | Complete | — | — | 0.2.0 |
| P27 | Improve prepared-media file management | Complete | — | [Files inventory, storage usage and explicit cleanup](#prepared-media-file-management-p27) | 1.5.0 |
| P11 | Next-episode navigation | Complete | — | [Next-episode navigation](#delivery-notes-p) | 1.3.1 |
| P13 | Chapter navigation | Complete | — | Chapter discovery and navigation aligned with the original timeline | 0.2.6 |
| P28 | Validate Movi Player for broader browser container and codec playback | Complete | — | [Historical Movi smoke tests](https://github.com/qw0er/Anishelf/blob/v2.0.1/docs/development/movi.md#recorded-smoke-validation) | 1.6.0 |

#### Delivery Notes (P)

- **P05:** Capability-based playback negotiation was delivered in 0.2.0 and retired in 1.6.0. Users explicitly choose the original or a prepared copy.
- **P17:** Preset-based automatic preparation was delivered in 1.4.0 and retired in 1.6.0. Preparation is manual.
- **P11:** Navigate to the next consecutive local regular episode, with explicit version choice when needed.
- **P12:** Custom preparation profiles can select FFmpeg hardware encoders. Availability depends on the server's FFmpeg build, hardware and drivers. **Release record:** 0.2.0 (hardware encoding).
- **P18:** Preparation can preserve HDR streams when packaging permits. **Release record:** 1.4.0 (HDR stream preservation; partial).

The player prioritizes video and common playback controls on desktop and narrow screens.
Secondary commands and routine technical explanations are available on demand through
More and playback options; unavailable-playback recovery and consequential tracking
decisions remain discoverable. Subtitle controls remain accessible within the player.
Since 1.5.0, the player sizes itself from the source aspect ratio and reduces its width
instead of cropping when viewport height is limiting. Media-link commands are grouped
in a submenu, narrow layouts compact the action bar, and the file preparation action
reflects active work and can cancel it. **Release record:** 1.5.0.
See the [player layout conventions](development/design-system.md#player-layout).

#### Full-file Preparation (P05–P07)

See the [archived V2 requirements and design](history.md#v2-requirements).

Preparation profiles now use the v2 runtime configuration contract: open FFmpeg
encoders/options, scoped parameters, single-stream filters, profile-owned copying,
startup-only file loading, and field-level capability diagnostics.
Preparation uses immutable execution snapshots and validates output before
publication. V1 profile files require manual migration; completed copies remain
available. Matching streams may be copied according to profile and container
constraints; encoder options apply when encoding. Since 1.6.0, preparation is
manual and does not use browser capability predictions. New copies preserve
subtitles, fonts and chapters, with Matroska as the default container. See
[Transcode profiles](guide/transcode-profiles.md) and [Manual preparation](guide/manual-preparation.md).
**Release record:** 1.5.1 (v2 profiles and target-matching copying); 1.6.0 (manual preparation and preservation).

#### Prepared-media File Management (P27)

Files provides Original files and Prepared copies views. The copy inventory lists
persisted artifacts independently of task-history limits, with source paths,
profiles, retained audio-track counts, sizes, publication times and availability.
Filename/path search, availability filters, newest/largest sorting and 50-copy
pages support cleanup. Totals remain independent of filters; cache accounting also
includes invalidated files retained by active readers.

Users can play available copies, locate originals and explicitly delete one copy
or selected copies on the current page. Confirmation states the count, estimated
space and preservation of originals, history and settings. Active preparation and
readers block deletion, with checks repeated under the artifact lock. Batch results
use toasts; success notifications expire, while failures retain individual reasons
and a retry action until dismissed. Filesystem deletion failures preserve metadata
so cleanup can be retried. Listing never probes media or invalidates copies; playback
continues to validate source identity and output through the existing access path.

The visible inventory refreshes periodically and after cleanup. It shows prepared
copy usage and available disk space. Preparation reserves 1 GiB of free disk space.
Untracked disk files, temporary processing output and task-history management are
outside this inventory.

#### Preparation Monitor and Retry (O08)

The floating preparation monitor lists every queued, processing or cancelling task
and loads inactive history in batches of ten. It reports active, failed and total
counts, refreshes on demand and keeps completed tasks available for playback. Retrying
a task whose preparation profile is no longer current creates a replacement task with
the requested profile; a changed source still requires a new preparation. File actions
reflect the active task and can cancel it. **Release record:** 1.5.0.

#### Subtitles and Embedded Extraction (P03, P08, P09, P16)

- **P08:** libmedia-react-player discovers embedded tracks, reads selected ASS/SSA tracks and their fonts on demand, and caches them for the current playback session. **Release record:** 0.2.0 (text subtitles), 0.2.6 (embedded fonts), 1.6.0 (client rendering), 1.6.2 (on-demand server extraction), 2.1.0 (on-demand client reads).
- **P09:** JASSUB renders external and embedded ASS/SSA with styles, positioning, drawings and effects. Embedded tracks can use TTF/OTF attachments. If JASSUB fails, libmedia supplies basic captions. **Release record:** 0.2.0 (styled rendering), 0.2.6 (embedded fonts), 1.6.0 (basic Movi rendering), 1.6.2 (JASSUB rendering), 2.1.0 (libmedia rendering fallback).
- **P16:** libmedia-react-player renders embedded PGS, VobSub and DVB bitmap tracks in Matroska. See the [playback validation notes](development/playback.md#runtime-distribution-and-validation). **Release record:** 1.6.0 (Movi integration), 2.1.0 (libmedia integration).

See the [archived V2 requirements and design](history.md#v2-requirements) for the earlier extraction proposals.

#### Configuration and Storage Boundary (V2)

See the [archived V2 requirements and design](history.md#v2-requirements).

### Provider integration boundary

Metadata supports AniList, Bangumi and MyAnimeList. Tracking can store progress
locally or use one connected cloud account as the authority for viewing state
and episode progress. Bangumi writes main-episode marks using Bangumi chapter
IDs. Cross-provider tracking uses verified correspondence or a manual binding
with an optional episode offset. Metadata lookup and identification work
independently of Tracking authorization. MyAnimeList support was added in 3.4.0
with Jikan for public metadata and the official API for OAuth tracking.
See [Architecture](development/architecture.md#source-organization-and-dependency-boundaries).

### 2.4 Viewing History and Tracking

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| W01 | Save playback position and duration and resume playback | Complete | — | — | 0.2.0 |
| W02 | History page with recent viewing records and resume/replay | Complete | — | History covers continue watching | 0.2.0 |
| W03 | Detect episode completion and submit progress updates or manual corrections to AniList | Complete | — | [Completion detection and manual progress corrections](#delivery-notes-w) | 0.4.0 |
| W04 | Display and update AniList tracking statuses | Complete | — | Remote display/filters and manual status updates | 0.4.0 |
| W05 | Show watched counts and available unwatched episodes from AniList progress, alongside local playback history | Complete | — | Detail indicators/counts and Library available-unwatched counts | 0.4.0 |
| W06 | Share playback history and progress across supported clients | Complete | — | [Shared server history and resume in Web and desktop](#shared-playback-history-and-resume-w06-c05) | 0.2.0 |
| W08 | Treat rewatching as active viewing across Library and Watching automation | Complete | — | [Shared active-viewing behavior; distinct Rewatching status](#delivery-notes-w) | 1.3.1 |
| W12 | Handle duplicate, out-of-order, or concurrent playback progress updates | Complete | — | [Session and sequence protection](#delivery-notes-w) | 0.2.0 |

#### Delivery Notes (W)

- **W03:** Unified detail/player commands and 87-percent/natural-end completion with 30-second normal-play minimum.
- **W12:** Server-side session and sequence checks detect duplicate updates, reject stale or out-of-order updates, and give newer sessions precedence. Clients must use the playback session and progress protocol.
- **W08:** Distinct tracking status with shared active-viewing behavior; see requirements below.

#### Shared Playback History and Resume (W06, C05)

Web, including mobile browsers, and desktop use the same server-backed history
and saved positions when connected to the same Anishelf server. Either client can
resume playback saved by the other. The shared playback protocol gives newer
sessions precedence and rejects delayed writes from superseded sessions (W12).
Server tests cover saving, resuming, duplicate updates and stale-session writes.

Offline desktop playback uses local positions (C15). Shared history covers
built-in playback. Dedicated mobile applications are tracked under C08.
**Release record:** 0.2.0 (Web); 2.0.0 (desktop and Web–desktop resume).

#### Rewatching as Active Viewing (W08)

This extends W04–W05 and S08/S10–S12. Preserve `rewatching` as a distinct tracking
status, but treat both `watching` and `rewatching` as active viewing wherever current
Watching membership
drives Library aggregation or automatic acquisition. This does not require the
optional rewatch-history feature in W07.

| Scenario | Required behavior |
| --- | --- |
| Default Library Watching filter | Include both statuses; retain the Rewatching label on rewatching cards and details |
| Explicit Rewatching filter | Include only `rewatching` entries |
| Watching automation | Include rewatching works in activation previews, membership counts and limits, subscription creation and ongoing acquisition under the same accepted policy |
| Transition between `watching` and `rewatching` | Keep active membership; do not pause or recreate subscriptions, reset their starting episode or replace saved configuration |
| Transition out of both active statuses | Apply existing leave-Watching behavior to automatic subscriptions; manual subscriptions and submitted transfers/imports remain independent |
| Progress and next episode | Use confirmed remote progress for the current viewing pass; progress 3 makes episode 4 the next candidate, subject to local availability and existing version-selection rules |
| Progress-only synchronization | Preserve `rewatching`; do not implicitly change it to `watching` or reset progress because the status denotes a rewatch |
| Existing local resources | Reuse available files and acquire only eligible missing episodes under existing coverage and deduplication rules; rewatching alone never triggers duplicate downloads |

Keep the original status for display, exact Rewatching filtering and AniList
synchronization. Use one consistent active-viewing definition across aggregation,
preview validation, capacity checks and automatic-subscription reconciliation.
Missing or invalid progress retains existing unavailable/unsupported behavior;
do not infer a new pass or reset progress from historical completion. Preserve local
source playback positions and history independently from tracking progress.
Existing completed subscriptions remain completed under the usual coverage and
explicit-resume rules; entering rewatching alone does not reopen them.

Acceptance must cover both statuses in the default list and automation preview,
rewatching-only filtering, subscription continuity in both transition directions,
leaving the active group, progress-only updates retaining the status, and reuse of
local coverage without duplicate acquisition. Extend existing structured decision
logs to make active membership and resulting acquisition decisions diagnosable.

#### Episode Viewing and Tracking (W03–W05)

AniList is the authority for anime viewing status and cumulative episode progress. Display its tracked titles and supported statuses, and submit automatic completion updates and manual progress/status corrections to AniList. Reuse confirmed local work/episode associations and provider identifiers; mapping is already delivered and is not a new implementation requirement. Keep source playback positions and local playback history independent from AniList state. Multiple file versions must not increment progress repeatedly.

AniList cumulative progress provides a derived watched indicator for each episode. Noncontiguous completion requires an explicit cumulative-progress decision. The selected automatic policy requires reaching 87 percent of the source timeline or natural source end, plus 30 seconds of normal wall-clock playback in the current session. Seeks, resume restoration, pauses and buffering add no normal time. Playback speed does not multiply it. Player manual marks require no telemetry. All entry points report pending, confirmed and failed outcomes. Explicit manual corrections take priority over delayed automatic updates. [Local tracking (W14)](requirements.md#local-tracking-w14) applies these rules to a separate, opt-in cumulative progress store.

### 2.5 Subscriptions and Resource Discovery

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| S01 | Enable or pause RSS discovery from an anime's own page | Complete | — | Download submission separate | 1.0.0 |
| S02 | Set and preserve a subscription starting episode and backlog scope | Complete | — | [Fixed starting scope and activation preview](#delivery-notes-s) | 1.0.0 |
| S03 | Configure RSS and discover releases periodically | Complete | — | [Per-anime RSS and recurring discovery](#delivery-notes-s) | 1.0.0 |
| S04 | Match releases to titles and episodes and explain uncertain matches | Complete | — | Uncertain releases are automatically skipped without review | 1.0.0 |
| S05 | Filter by subtitle language, release group, resolution, codec, and keywords | Complete | — | [Selection profiles for RSS, search and Watching](#delivery-notes-s) | 1.0.0 |
| S06 | Deduplicate and exclude existing files, active downloads, and unwanted episodes | Complete | — | [Exclude duplicate releases, local files and active downloads](#delivery-notes-s) | 1.0.0 |
| S07 | Explain decisions and automatically choose one release per episode | Complete | — | [Automatic release selection with decision explanations](#delivery-notes-s) | 1.0.0 |
| S08 | Coordinate tracking-status changes with subscriptions and explain their effect on existing tasks | Complete | — | [Group-managed automation; manual work stays independent](#delivery-notes-s) | 1.0.0 |
| S09 | Unify resource search and release selection across download and subscription workflows | Complete | — | [Resource search and release selection](#resource-search-and-release-selection-s09) | 1.0.0 |
| S10 | Automatically subscribe to anime in AniList Watching | Complete | — | [Opt-in Watching automation with explicit activation scope](#delivery-notes-s) | 1.0.0 |
| S12 | Keep manual and automatic subscription management independent | Complete | — | [Independent manual controls and automatic lifecycle](#delivery-notes-s) | 1.0.6 |
| S14 | Download and ingest season packs | Complete | — | [Verified coverage and selective file acquisition](#selective-season-pack-acquisition-s14) | 2.2.0 |
| WI08 | Add a built-in compatibility-first preset for automatic subscription configuration | Complete | — | [H.264/VP9 preferred with fallback](#delivery-notes-s) | 1.4.1 |
| WI05 | Redesign automatic subscription management interaction | Complete | — | [Dedicated Subscriptions page](#subscriptions-page-wi05) | 1.5.0 |
| WI17 | Decouple automatic subscriptions from saved release profiles | Complete | — | [Global default release profile](#automatic-subscription-profiles-wi17) | 1.6.1 |
| WI18 | Schedule subscription searches around airing information | Complete | — | [Airing-aware subscription searches](#airing-aware-subscription-searches-wi18) | 1.6.1 |

#### Delivery Notes (S)

- **S02:** Fixed starting episode and protection against conflicting edits; global Watching activation previews impact.
- **S03:** One RSS per anime and recurring discovery at a fixed 30-minute interval. The Web interval setting was removed in 1.6.3. See the [archived O26 proposal](requirements.md#source-refresh-interval-o26).
- **S05:** For RSS, manual search and opt-in Watching: built-in/custom YAML selection profiles.
- **WI08:** The built-in compatibility-first profile accepts H.264/VP9 at 1080p/2160p after 60 minutes, and any codec at those resolutions or 720p after 120 minutes. **Release record:** 1.4.1.
- **S06:** Exclude duplicate releases, available local episodes and already active acquisitions, including across restart.
- **S07:** Profile levels, persisted waiting, seed-count tie-breaking and skipped reasons; manual selection/dismissal outside the simplified scope.
- **S08:** Watching controls automatic subscriptions by current list membership; manual subscriptions and submitted transfers/imports remain independent. **Release record:** 1.0.0; 1.0.6 (independent subscriptions).
- Initial subscription source discovery (formerly S11, released in 1.0.0) is covered by [S09](#resource-search-and-release-selection-s09).
- **S10:** Default-off Watching creation with explicit activation preview, fixed starting scope and recreation exclusions; automatic subscriptions remain group-managed; manual subscriptions take precedence.
- **S12:** Tracking status changes and automation disable stop automatic acquisition; manual controls remain independent and completed ranges stop source polling.

The completed subscription scope is [archived](history.md#automatic-acquisition-requirements).
RSS selects candidates automatically without per-release approval; accepted scopes
enable the download worker.

#### Resource Search and Release Selection (S09)

Search operates on one work and the episodes in the request or subscription
scope. Each workflow determines which sources to query. Candidate matching,
deduplication, filtering and ranking follow the same rules across sources.

| Entry point | Search behavior |
| --- | --- |
| Direct episode download, single or batch | Query the configured Jackett sites, merge their candidates and select from the combined results using the global release profile. Explicit download requests bypass profile preference waiting periods. A batch shares one discovery pass for its requested episodes. |
| Initial automatic subscription discovery | Compare verified episode coverage and release preferences across configured Jackett sites, then bind one selected source for subsequent checks. |
| Scheduled or manual check of a bound subscription | Check the bound Jackett site or RSS feed first. If the bound check completes, search the other configured Jackett sites for the requested episodes without an eligible release. Combine and rank fallback candidates with the subscription's applicable profile. Keep the source binding for the next check. |
| Manual magnet or torrent file | Inspect the supplied torrent and let the user confirm its episode mapping. |

Use the available work titles as search terms and merge keyword results before
assessing releases. Confirm the work and episode match, apply the release
profile, deduplicate candidates, and exclude episodes that are already available
or have an active download. Select at most one release per episode, including
episodes covered by a verified season pack. Apply the same ranking to candidates
from every site queried for that episode. A candidate held by a subscription's
profile waiting period still counts as eligible. See [matching and release profiles](#delivery-notes-s),
[keyword collection](#merged-keyword-search-results-wi13),
and [search title selection](#chinese-search-titles-and-merged-names-wi14).

Distinguish a successful search with no eligible release from a source error or
an incomplete search. Preserve source-specific diagnostics and the reasons for
skipping releases. A failed or incomplete source check does not by itself
trigger the no-candidate fallback. Scheduled checks and **Check now** use the
same source-selection policy.

When the aired range is uncertain, use the first missing episode and any
later episodes established by local availability or matched releases. Run one
search pass per fallback site with the available work titles and assess only
the uncovered episodes.

#### Selective Season Pack Acquisition (S14)

Subscriptions and one-off requests plan from verified torrent file coverage.
The planner applies profile levels per episode and can select an entire season or
only the missing files and their subtitles. Claims from both entry points share
one ownership check. Compatible qBittorrent tasks can expand with additional files
under the current authorization. Activity shows shared tasks and per-file progress.
Diagnostics reports verified episode coverage and candidate decisions.

The qBittorrent 5.2.3 acceptance scenario verified the E03 selection, expansion to
the eleven remaining episodes, a concurrent E04 request, restart recovery and
import retry. See the
[operator guide](guide/watching-automation.md#selective-season-packs).

#### Merged Keyword Search Results (WI13)

Subscription discovery and single-episode downloads share collection that searches
all selected title keywords within pagination and item limits, deduplicates releases
by ID and merges results before assessment. Eligible results do not stop collection.
If any keyword request fails, that provider's collection fails without exposing its
partial results for selection. Provider-level errors and coverage information are
sufficient; keyword-level result attribution and feedback are outside the scope.
**Release record:** 1.4.2.

#### Chinese Search Titles and Merged Names (WI14)

Release assessment prepares up to four ordered search queries from typed metadata
names: romaji, English, native and Chinese. Each category contributes one available
name; missing categories are skipped, Simplified Chinese is preferred over Traditional,
and values are NFKC-normalized, trimmed, length/control-character checked and
deduplicated case-insensitively. Subscription discovery and one-off downloads use these
queries instead of the first four arbitrary aliases. All known titles and aliases remain
available for release-identity assessment. When no Chinese title is available, query
selection retains the existing non-Chinese behavior.

Names are also merged across the supported metadata providers. Verification requires
source-declared primary-name agreement and corroborating release evidence, with
unique forward and reverse resolution. Unicode, punctuation, numeric ordinals,
season labels and movie prefixes are normalized without dropping meaningful
numbers. Explicit season, part, stage, promotional and finale conflicts prevent
merging; word-order changes require matching scope and two shared names. Original
aliases can corroborate primary names but cannot establish a match alone, and
supplemented search titles cannot become verification evidence.

Missing dates and counts no longer veto an otherwise corroborated pair. Full dates
may differ by one day; larger differences need additional evidence, and differences
over 31 days require two shared names. Known release-year conflicts reject the
pair, except the one-day year-boundary case. TV_SHORT is compatible with TV; TV
versus ONA requires matching explicit scope and two names. Episode-count differences
are auxiliary evidence. Insufficient competing candidates continue to block
uniqueness. Candidate debug logs distinguish conflicts and missing evidence;
multiple confirmed candidates remain ambiguous.

Verified supplemental names remain aliases with an optional explicit `searchKind`;
they can contribute romaji, English or Chinese queries and presentation titles.
They never change project IDs, original source-title roles, other metadata fields,
episode mappings or Tracking. The merge is names-only evidence, not cross-source
identity association. Bounded search/detail limits, a five-second foreground
deadline, a 20-second background budget and a short-lived process cache remain.
Stale, truncated, ambiguous or failed evidence leaves source names unchanged.
Persisted names carry a policy version plus both source snapshot IDs; current
reads require current policy and unchanged source evidence. Reverification can
reuse cached source facts. Historical snapshots are preserved, and cached-only
reads never initiate verification.

The opt-in offline production-verifier corpus passes 49/49 positive pairs, rejects
all 38 negative pairs and accepts neither of two unresolved scope pairs. The
family-separated holdout passes 16/16 positives and rejects all 13 negatives and
one unresolved pair. These figures measure verification within controlled frozen
candidate pools, not live provider retrieval recall. Evaluation is manual and is
not part of default tests or CI.

Existing subscriptions retain their captured search keywords. Creating a subscription
or rediscovering and confirming a source applies the current title-selection rules.
**Release record:** 1.4.2; name-verification policy updated in 1.5.0.

#### Subscriptions Page (WI05)

The main navigation opens a Subscriptions page listing manual and automatic
subscriptions together. Search and All, Automatic and Manual filters narrow the list;
a needs-attention filter and status/last-check fields expose paused, waiting,
searching, cooling-down, failed and excluded states. Automatic activation previews
open in a dialog, and per-work include/exclude controls manage automatic-recreation
exclusions without changing manual subscriptions. Empty and error states explain how
to subscribe or recover, and the page remains usable on narrow screens.
**Release record:** 1.5.0.

#### Automatic Subscription Profiles (WI17)

Watching-created subscriptions follow the current global default release profile
instead of the profile saved when they were created. Migration
`0021_watching_default_profile` clears saved automatic profile bindings without
changing account ownership, accepted starting episodes, sources, exclusions, pauses,
completion, authorizations or history; manual profile overrides are retained. Changing
the default re-evaluates unreserved choices and fences selections made against the
previous default. Reserved and submitted downloads keep their selection, and an
unavailable default stops new choices with an actionable `profile_unavailable` state
that points to Settings. Activation previews use the current default and are not
invalidated by a profile change alone; account, source and destination scope changes
still require a new preview. **Release record:** 1.6.1.

#### Airing-aware Subscription Searches (WI18)

Manual and Watching subscriptions wait when fresh, consistent metadata shows that the
first uncovered episode in the accepted range has not aired. A known airing instant
plans the next resource check for 15 minutes after it, followed by one check at
30 minutes on the bound source after a complete miss. Date-only or unknown airtimes
use ordinary discovery. Waiting subscriptions revalidate airing metadata daily, or
every six hours within 24 hours of airing. A temporary metadata failure preserves the
last known deadline. Already-aired gaps and backlogs keep normal discovery. Check
updates can search before airing while retaining source cooldowns, rate limits and
download authorization. Diagnostics distinguish ordinary polling from a confirmed
wait. Migration
`0022_subscription_airing_schedule` adds nullable advisory timing without changing
subscription revisions, accepted scope, ownership, pause or completion state, or
candidate history; restarts preserve the deadline. All comparisons use epoch
milliseconds, and the interface shows instants in the browser's IANA time zone with an
explicit zone label. **Release record:** 1.6.1.

#### AniList Watching to Automatic Acquisition (S05, S10, S12)

The delivered workflow is: add an anime to AniList Watching, let Anishelf find a suitable resource source and maintain its subscription, then automatically download new episodes through qBittorrent and verify their ingestion into the local library. Users configure resource sites, release preferences, destination and automation scope once; routine additions to Watching should not require finding and entering a per-anime RSS URL or approving every episode.

Manual and automatic subscriptions have independent management behavior. Watching is a default-off automatic group with an explicit activation
preview, account binding, a group switch and per-work exclusions. Manual subscriptions
take precedence; saving an automatic subscription in the explicitly labeled work editor
converts it to manual ownership. Manual pause, resume and cancellation remain independent.
Disabling the group, excluding a work or leaving Watching stops automatic discovery,
refresh and new download submissions; submitted transfers/imports continue. List outages
retain records and suspend automatic acquisition until a fresh complete snapshot returns.
The starting episode freezes at creation; progress changes never reset it. Account,
source/target scope changes and late responses must not exceed the user’s
accepted scope. Unsubscribe records automatic-recreation exclusions. Empty or ambiguous source
results retain intent without authorizing guessed downloads.

Both management types complete when every episode in the saved range through a known
total is locally available. Completion preserves records and stops source polling; it does
not follow tracking progress or pending downloads. Explicit resume overrides the completed
range, while a larger metadata total rechecks coverage and may reopen acquisition subject
to the manual pause and automatic group settings. Unknown totals never auto-complete.

Users configure global defaults in Settings and manage individual subscriptions
from work details, with activity, history and diagnostics available on demand. No source-search/resource-sample step is required before
subscribing. The user marked this iteration complete on 2026-10-24. See the
[archived requirements and design](history.md#automatic-acquisition-archive-notes)
and the maintained [UI conventions](development/design-system.md#automatic-acquisition).

Background subscription updates preserve an open editor's inputs and detect conflicting changes before saving.
Check now retries pending discovery without its local scheduling delay. Diagnostics
retains the latest site attempts across restart. Once refreshed detail data includes
local resources, the page automatically opens local episodes and preserves the
library's return filters.

Full season-pack ingestion is not currently supported.

### 2.6 Downloads and Automatic Ingestion

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| D01 | Connect to qBittorrent and validate configuration and download-path mappings | Complete | — | [Private client settings and validated path mapping](#delivery-notes-d) | 1.0.0 |
| D02 | Submit releases, persist task associations, and prevent duplicate submissions | Complete | — | [Durable requests, deduplication and submission recovery](#delivery-notes-d) | 1.0.0 |
| D03 | Display acquisition state, progress and errors | Complete | — | [Detail Activity; transfer details in qBittorrent WebUI](#delivery-notes-d) | 1.0.0 |
| D04 | Manage downloads and recover acquisitions | Complete | — | [WebUI transfer controls; Anishelf acquisition recovery](#delivery-notes-d) | 1.0.0 |
| D05 | Check completed files, scan them, and associate them with episodes | Complete | — | [File verification, association/Review and import retry](#delivery-notes-d) | 1.0.0 |
| D06 | Recover from disconnections, externally removed tasks, and server restarts | Complete | — | [Restart reconciliation and external-removal suppression](#delivery-notes-d) | 1.0.0 |
| D07 | Distinguish task cancellation, downloaded-data deletion, and library-record removal | Complete | — | [Separate WebUI task/data deletion and Catalog actions](#delivery-notes-d) | 1.0.0 |
| D09 | Download an individual episode without creating a subscription | Complete | — | [Single-episode automatic acquisition](#delivery-notes-d) | 1.4.0 |
| D10 | Obtain and display download progress from the download client | Complete | — | [Compact episode progress and scoped task details](#delivery-notes-d) | 1.4.0 |
| D14 | Reuse verified acquisition targets during ingestion | Complete | — | [Accepted download targets](#accepted-download-targets-d14) | 1.6.1 |

#### Delivery Notes (D)

- **D01:** Private connection settings, connection test and one root/path mapping with incomplete-directory validation; actual shared visibility verified during import.
- **D02:** Saved acquisition requests, duplicate prevention, per-anime placement and recovery from uncertain submissions.
- **D03:** Compact episode status and scoped task details; real percentage and import states; speed/seeding details in WebUI.
- **D04:** Transfer pause/resume/removal delegated to WebUI; scoped acquisition/import retries in Anishelf.
- **D05:** Safe file verification, library refresh, episode association/Review and independent import retry. Since 1.6.1, verified single-video tasks reuse their accepted download target. **Release record:** 1.0.0; 1.6.1 (accepted-target reuse).
- **D06:** Stale observations, durable bindings, restart reconciliation and external-removal suppression.
- **D07:** Task/data deletion in WebUI, Catalog decisions in existing local workflows; deletion never triggers automatic re-adding.
- **D09:** Missing regular episodes expose a direct Download action. One explicit request uses global release preferences without waiting, persists independently of subscriptions, and follows verified ingestion. Empty or failed discovery requires explicit retry through episode task details.
- **D10:** Episode rows show actual reported download percentages and compact acquisition states. Scoped task details retain verification/import stages, errors and recovery; subscription details retain discovery and configuration diagnostics.

Users manage transfer pause, resume and removal in qBittorrent WebUI. Anishelf
provides acquisition status, recovery and verified library ingestion from work
details. A global download-management page is outside the delivered scope.

#### Individual episode downloads and progress (D09–D10)

Missing regular episodes expose a direct **Download** action. Accept and persist
the request before background [resource discovery](#resource-search-and-release-selection-s09).
The download request is independent of subscriptions. If discovery ends without
a usable release, show an actionable reason and offer an explicit episode-task
retry. Downloads use the existing submission reconciliation and verified-ingestion
workflow.

Local and remote details share an aired-episode timeline. Preserve playable local
files, including specials, but hide other episode placeholders unless metadata or
broadcast records establish that they have aired. Unknown totals use the confirmed
aired range; unknown broadcast progress does not create empty slots.

The broadcast plan follows [M02 / WI11](#delivery-notes-m). Stale or failed
refreshes preserve confirmed episode rows without advancing them, and open details
refresh at known airtimes. Available local episodes hide the acquisition command.

Obtain progress from the download client and keep the displayed information updated
while downloads are active. Show actual reported progress rather than inferring it
from elapsed time or acquisition state. If progress is unavailable or the client
cannot be reached, distinguish unknown or stale information from current progress.
Distinguish a completed transfer from subsequent verification and library ingestion;
a completed download alone does not mean the resource is available in the library.

#### Accepted Download Targets (D14)

A subscription reservation or individual episode selection stores the accepted work,
episode, release and metadata snapshot on the download task. Once client task ownership,
completion, confined file access, file size and source version are verified, a task
with exactly one selected video is associated with that target without another metadata
search. Filename title and episode evidence is advisory: missing, unparseable or
contradictory names produce a non-blocking hint instead of blocking ingestion, and an
accepted target can correct an association explicitly created by automatic
identification. Manual confirmations and rejections, conflicting download targets,
legacy decisions of unknown origin and ambiguous multi-file layouts remain protected
and require Review or retry as before.

Migration `0023_accepted_acquisition_targets` adds accepted targets to download tasks
and decision provenance to local Review; existing decisions are conservatively marked
legacy. Older tasks fill their accepted target from cached metadata where possible,
otherwise by fetching the already-known work ID, and a pending system Review caused
only by the former filename rule is retried once when it has no manual decision.
Retries, restarts and concurrent scans stay idempotent. Local Review shows the accepted
episode, release and any filename hint. Snapshot pins are released when task history is
pruned while Catalog retains its confirmed decisions. **Release record:** 1.6.1.

### 2.7 Desktop and Other Clients

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| C01 | Generate a transferable original-media URL or single-file M3U playlist for manual opening in an external player | Complete | — | [—](#delivery-notes-c) | 0.2.0 |
| C02 | Invoke platform-compatible external players through browser protocol links; manage browser-local custom URL templates in Settings | Complete | — | — | 0.2.1 |
| C05 | Continue viewing between Web and desktop using saved positions | Complete | — | [Resume on the same Anishelf server](#shared-playback-history-and-resume-w06-c05) | 2.0.0 |
| C07 | Desktop app for Linux, Windows and macOS with a bundled backend or external server connection | Complete | — | [Desktop host and platform integration](#desktop-application-and-web-fullscreen-c07-c16) | 2.0.0 |
| C10 | Prefer a ready prepared copy by default when one is available | Complete | — | [Default asset and explicit version choice](#playback-version-selection-c10) | 1.6.0 |
| C15 | Desktop offline caching and viewing | Complete | — | [Local video cache, subtitles and resume](#desktop-offline-caching-c15) | 2.2.0 |
| C16 | Keep Web player controls usable in fullscreen on iPhone | Complete | — | [Page fullscreen fallback](#desktop-application-and-web-fullscreen-c07-c16) | 2.1.0 |

#### Delivery Notes (C)

- **C01:** **Release record:** 0.2.0 (media URL); 0.2.1 (M3U).

#### Playback Version Selection (C10)

An explicit version selection binds that asset. Automatic selection opens the
newest ready prepared copy for the current source version that can supply the
requested audio track. When no such copy is available, it opens the original.
The default uses server inventory without probing client compatibility or trying
the original first. See the [manual preparation guide](guide/manual-preparation.md).

#### External-Player Media Links (C01)

See the [archived V2 requirements and design](history.md#v2-requirements).

#### Desktop Application and Web Fullscreen (C07, C16)

Desktop uses the shared library, acquisition and playback UI with a bundled
backend or a connection to an external server. Linux, Windows and macOS
packages were introduced in 2.0.0. The app provides native external-player
commands, a directory picker, window persistence, tray and background
operation, and launch at login. The Linux Electron suite covers the external
server connection, playback, window and tray workflows.

During built-in playback, desktop keeps the display and system awake until
playback stops or the playback window closes or hides. A system sleep or
supported lock event pauses playback and saves its position. On wake, desktop
revalidates the backend session and refreshes subscription and download status.
See the [desktop guide](../apps/desktop/README.md).

Since 2.1.0, the Web player uses a page fullscreen fallback when element
fullscreen is unavailable, including on iPhone. The fallback fills the
viewport and keeps the player's touch controls available in the page.

#### Desktop Offline Caching (C15)

Desktop can save originals and supported external subtitles to its profile,
show transfer progress, retry failures, and manage cached files. Cached playback
is available without a server connection and resumes from a local position.
Linux Electron end-to-end coverage includes playback with a cached sidecar after
restarting with the server stopped, then reopening at the saved position.
See the [desktop guide](../apps/desktop/README.md).

### 2.8 External Tracking Services

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| T01 | Authorize AniList, display the connected account, check connectivity, and disconnect | Complete | — | [Account confirmation, private credentials and reconnection](#delivery-notes-t) | 0.4.0 |
| T02 | Read, cache and refresh the connected account's AniList lists and viewing state | Complete | — | [Account-scoped snapshots and unified Library state](#delivery-notes-t) | 0.4.0 |
| T03 | Reuse existing work/episode mappings to submit viewing progress and tracking-status updates to AniList | Complete | — | Manual updates and mapped automatic episode completion | 0.4.0 |
| T04 | Persist pending updates, coalesce superseded updates, retry failures, report expired authorization, and show results | Complete | — | Manual and playback updates retained across failures and restart | 0.4.0 |
| T05 | Detect remote changes before retrying pending updates and resolve conflicts without silently overwriting newer state | Complete | — | [Conflict checks; upstream read/write race remains](#delivery-notes-t) | 0.4.0 |
| T08 | Track viewing status and episode progress with a Bangumi account | Complete | — | [Bangumi tracking](#bangumi-tracking-t08) | 1.7.0 |
| WI01 | Review tracking-service completion error feedback | Complete | — | Tracking completion errors are displayed with retry controls. | 1.5.1 |

#### Delivery Notes (T)

- **T01:** Verify the token before connecting. Confirm a switch to a different account. Store credentials privately and support reconnection.
- **T02:** Complete account-scoped snapshots, stale/error feedback, unified local/remote Library and viewing-state details.
- **T05:** For manual and playback commands; upstream read/write race remains.

#### Bangumi Tracking (T08)

Users can connect a Bangumi account with a personal access token, read animation
collections, and submit viewing status, manual progress, and eligible playback
completion updates. Tracking uses confirmed Bangumi work and episode associations
and preserves pending updates across authorization failures and account switches.
The account settings offer a connection for the default metadata source. Automatic
updates advance through a continuous sequence of main episodes; manual progress
edits set the main-episode range without changing special-episode marks. One AniList
or Bangumi account can be connected at a time.

#### AniList Accounts: Delivered Scope

AniList is the viewing-state authority while AniList is selected. The delivered scope includes account connection, cached list access, progress/status submissions, durable retries and remote-conflict handling. It reuses existing work/episode mappings and keeps local playback history independent.

[Archived AniList accounts requirements](history.md#anilist-accounts-requirements) retain the completed scope and consistency rules. Current implementation ownership is maintained in [Architecture](development/architecture.md).

### 2.9 Interface, Settings, and Maintenance

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| O04 | Unified settings for directories and integrations | Complete | — | [Shared Settings for resources, playback and integrations](#delivery-notes-o) | 1.0.3 |
| O07 | LAN access, single-user authentication, and credential protection | Complete | — | [Password access, protected sessions and media links](#single-user-authentication-o07) | 0.3.3 |
| O08 | In-app completion and failure feedback | Complete | — | Scan result Toasts and preparation results in the floating task monitor | 0.2.0 |
| O11 | Log rotation and retention | Complete | — | Size/time rotation and archive retention; live file reopening excluded | 0.2.6 |
| O12 | Configure diagnostic log output destinations | Complete | — | [stdout, file or both; automatic recovery excluded](#delivery-notes-o) | 0.2.6 |
| O13 | Write diagnostic logs and close output on shutdown | Complete | — | [Diagnostic output closed on normal shutdown](#delivery-notes-o) | 0.2.6 |
| O14 | Interface localization and language preferences | Complete | — | [English/Chinese UI with browser-local language preference](#delivery-notes-o) | 0.2.0 |
| O15 | Keep displayed server data responsive and consistent | Complete | — | — | 0.2.0 |
| O17 | Unified configuration | Complete | — | Consistent defaults and validated user overrides | 0.2.0 |
| O18 | User-editable prepared-media cache budget | Removed | — | Preparation uses available disk space with a system reserve | 0.2.6 |
| O19 | In-app YAML editor for custom profiles | Complete | — | [Configuration file editor](#configuration-file-editor-o19) | 3.0.0 |
| O21 | Remote deployment without a repository checkout | Complete | — | [Flag-driven Docker/Podman deployment without checkout](#delivery-notes-o) | 1.0.0 |
| O22 | View the changelog within the application | Complete | — | [Offline bundled release notes](#in-app-changelog-o22) | 1.4.2 |
| O24 | Separate disposable cache from persistent application data | Complete | — | [Disposable cache and persistent data](#disposable-cache-and-persistent-data-o24) | 3.0.0 |
| WI06 | Show qBittorrent and Jackett connection status below section titles | Complete | — | [Connection status placement](#connection-status-placement-wi06) | 1.4.2 |

#### Connection Status Placement (WI06)

The qBittorrent and Jackett sources settings cards show their saved connection status
as a badge below the section title. The connection disclosure retains the endpoint and
edit actions without repeating the status line. The badge reflects saved configuration,
not live service availability. **Release record:** 1.4.2.

#### In-app Changelog (O22)

Users can open release notes grouped by version in Settings, including the installed
web version and earlier bundled releases. The display identifies the web version and
indicates when its notes are unavailable. The project's changelog is bundled with
the web build and available offline. The existing update check discovers newer releases.
**Release record:** 1.4.2.

#### Disposable Cache and Persistent Data (O24)

After Backend stops, operators can clear its dedicated cache directory independently.
The next startup recreates the cache database and regenerates artwork and media
inspections on demand. Configuration, credentials, catalog associations, playback
history, pending operations and prepared copies live in persistent storage.
The Desktop renderer retains its preferences and offline downloads in the profile.
See [Persistent Data and Cache Architecture](development/persistent-data.md) and
[SQLite maintenance](guide/operations.md#disposable-cache-and-sqlite-maintenance).

#### Delivery Notes (O)

- **O04:** Shared Settings sections for resource roots, playback/manual preparation, external players, acquisition services, tracking account, security and About. **Release record:** 1.0.3 (settings scope); 1.5.0 (immediate single-value saves).
- **O07:** Single-password access, persistent sign-in, protected mutations, login limits, local recovery and 24-hour file-specific media links; secure sessions through an HTTPS proxy. **Release record:** 0.3.3; 1.0.1 (secure proxy sessions).
- **O12:** **Delivered:** stdout/file/both routing. **Excluded:** automatic log-output fallback and destination recovery after failure; these are outside the current scope, not planned remainder. **Release record:** 0.2.6; 1.0.0 (simplified).
- **O13:** **Delivered:** diagnostic log output with normal-shutdown closure. **Excluded:** guaranteed bounded buffering and loss accounting; these are outside the current scope, not planned remainder. **Release record:** 0.2.6; 1.0.0 (simplified; partial).
- **O14:** English and Simplified Chinese, browser language detection, language selection and browser-local preference. **Release record:** 0.2.0 (English foundation); 1.2.0 (Simplified Chinese and selection).
- **O21:** Non-interactive flag-driven Docker/Podman deployment, optional services and advanced settings, generated configuration and health feedback. **Release record:** 1.0.0; 1.1.0 (deployment refactor).

#### Immediate Single-value Settings Saves (O04)

Single-value settings save when changed and report success or failure through a toast.
Failed drafts remain editable for correction and retry. Forms whose values must be
saved together keep an explicit Save action. **Release record:** 1.5.0.

#### Prepared Copy Storage (O18)

The former cache budget setting is retired in 1.6.3. Preparation checks available disk
space before processing and publication. Existing copies remain available for manual cleanup.

#### Unified Configuration (O17)

See the [archived V2 requirements and design](history.md#v2-requirements).

#### Interface Localization (O14)

- Introduce translation resources for interface labels, status messages, and user-facing errors, with English as the default and fallback language.
- Allow users to select a supported language and persist that preference.
- Keep API field names, error codes, resource IDs, and original filenames unchanged across languages.

The Web interface supports English and Simplified Chinese. A saved browser-local preference takes precedence; otherwise the browser's preferred languages select a supported language, with English as the fallback. Users can change the language from the header. The completed anime-library iteration separately delivers program metadata (M07): preserve available language-tagged titles, aliases and descriptions, original language and stable IDs, using exact locale, base language, original language and deterministic available-value fallback.

#### Frontend State and Caching (O15)

Keep resource listings, scan status and settings responsive and consistent after
changes. Reuse available data where appropriate while showing loading, refresh and
error feedback. A failed refresh must not present cached data as current. Navigation
and background refresh must not discard local input or disrupt playback. Cache
libraries, keys and invalidation mechanisms belong in
[frontend architecture](development/architecture.md#frontend-and-desktop-ownership).

#### Notification Delivery Boundary (O08)

Provide in-app feedback for scan completion/failure, successful actions and failed
requests. Preparation work exposes progress and completion/failure results. Feedback
must remain discoverable without requiring duplicate notifications for one result.
Presentation follows the [design system](development/design-system.md).

#### Configuration File Editor (O19)

In the acquisition and playback settings, **Edit custom profiles** opens the
current YAML for that catalog. The CodeMirror editor provides syntax highlighting,
line numbers, schema-based completion and inline diagnostics. It also provides an
example, field guidance, draft validation and explicit discard. **Save and apply** validates the draft,
checks its disk revision, writes the YAML atomically and publishes the catalog
to the running Backend. Saving preserves comments and formatting. Validation
errors include field paths and line/column locations when available. A conflict
preserves the draft and lets users inspect the disk version before replacing it.

Built-in profiles are read-only. The updated definitions apply to new decisions.
Reserved downloads and queued or running transcodes keep their execution
snapshots. A removed selected profile remains unavailable until the user selects
an available one. See [Configuration File Loading](requirements.md#configuration-file-loading).

#### Logging Maintenance (O11–O13)

Support stdout, file or simultaneous output with configurable log levels, timestamps,
structured diagnostic context and secret redaction. File output supports rotation
and retention. Failures must produce an actionable diagnostic. Automatic destination
recovery, record fallback and guaranteed loss accounting are outside the current scope.
Library selection, buffering and shutdown behavior belong in
[development logging](development/README.md#logging-choice); configuration and recovery
instructions belong in [Operations](guide/operations.md#operational-log-levels).

#### Single-user authentication (O07)

Authentication is enabled for every deployment. First-time setup provides a random
initial password once, without requiring an immediate change. Existing credentials
are preserved. Invalid credentials or unavailable credential storage fail closed. Users can sign in/out and change the
password with their current password; local CLI or manual credential replacement
provides recovery without Web access. All sessions and media links become invalid
after password change, or after restart for manual edits. Plaintext passwords do
not enter persistent application logging or settings APIs.

Application data and media require authorization, including partial media access.
State-changing actions must be protected against cross-site request forgery. External-player and M3U links authorize only one
original file version for 24 hours and survive restart. Invalid, expired,
wrong-file or changed-source links are rejected. Browser logout/expiry clears
private browser data and exits playback. HTTPS deployment must preserve authentication
for media access. Technical authentication and proxy design belong in
[Architecture](development/architecture.md#authentication-boundary).

#### Embedded fonts (P15)

P15 delivered embedded TTF/OTF fonts for ASS/SSA. The 1.6.2 JASSUB integration
restored on-demand server extraction after the 1.6.0 renderer transition. As of
2.1.0, the player reads fonts directly from the active media file. See the
[subtitle design](development/playback.md#subtitles).

## Resolved Bugs

| ID | Item | Delivery | Status | Details | First release |
| --- | --- | --- | --- | --- | --- |
| B01 | Active embedded subtitle cue missing after resume and track selection | Complete | — | [Embedded Matroska text cue recovery](#missing-embedded-subtitle-after-resume-b01) | 2.3.2 |

### Missing Embedded Subtitle After Resume (B01)

The original report described a missing active cue after resuming playback and
selecting an embedded subtitle track. Anishelf 2.3.2 adopted
libmedia-react-player 1.7.0, which restores active embedded Matroska text cues
when seeking or opening at a saved position. Player regression tests cover
SubRip cues that start in an earlier cluster, resuming inside an unread cue,
and paused seeking. The basic ASS/SSA path after an explicit track switch
remains outside that recorded coverage. See the [2.3.2 release notes](../CHANGELOG.md#232).

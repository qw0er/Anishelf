# Acquisition design

[Architecture](architecture.md) · [Watching automation](../guide/watching-automation.md) · [Acquisition profiles](../guide/acquisition-profiles.md) · [Jackett setup](../guide/jackett-setup.md)

The [backend refactoring plan](anime-module-refactor.md#jackett-and-qbittorrent-migration-contracts)
records the extraction of Jackett and qBittorrent into `integrations/`.
[Composition](../../apps/server/src/app/composition/sources.ts) passes the
Sources request budget and a public torrent reader factory to Jackett. Each
connection closes its own reader. Redirects share origin and indexer limits
with the original request. Shared HTTP helpers live in `platform/network/`.

## Acquisition business ownership

| Owner | Responsibility |
| --- | --- |
| Watching | Opt-in automatic subscription group, current Watching membership, account-bound permissions and exclusions |
| Subscriptions | Saved intent, pending discovery, pinned site/feed, starting episode, profile, accepted scope and candidate selection |
| Sources | RSS, request admission, cached evidence, backoff, opaque download references |
| Downloads | Destination, stable directories, reservations, submission, observation, recovery, completion policy and verified import |
| TorrentClients | Provider-neutral torrent contracts, connection generations, client acquisition/probing and shutdown |
| Jackett | Private connection settings, provisioning, Torznab transport, provider cache and content resolution |
| qBittorrent | Private account configuration and storage, SDK authentication, protocol translation and HTTP configuration endpoints |

```mermaid
flowchart LR
    Watching[Watching opt-in] -->|create missing| Sub[Subscriptions]
    Manual[Manual subscribe] --> Sub
    Sub -->|discover / collect| Sources[Sources]
    Sources -->|search| Jackett[Jackett adapter]
    Sources -->|release evidence| Assess[Identification]
    Assess --> Select[Acquisition profile selection]
    Select -->|atomic source/candidate publication| Sub
    Sub -->|selection and accepted permission| Downloads[Downloads]
    Sources -->|opaque content reference| Downloads
    Downloads --> Clients[TorrentClients]
    Clients --> QB[qBittorrent adapter]
    QB -->|normalized task and files| Downloads
    Downloads -->|completed files| Verify[Resources verification]
    Verify --> Ingest[Download ingestion and Catalog association]
    Ingest --> Library[Local Library or Review]
```

## Torrent client boundary

`torrent-clients/public.ts` owns `TorrentClient`, `TorrentConnection` and the
provider-neutral task/file/submission/probe models from `torrent-clients/domain/model.ts`.
Downloads imports only this public contract. TorrentClients never imports Downloads,
Subscriptions, Sources, Identification, Catalog or Resources. Its `ownerKey` is opaque; it knows nothing
about subscription permissions, episode reservations or download intent state.

`app/composition/torrent-clients.ts` selects the provider and binds its configuration
to the neutral connection factory. Application composition registers private
settings routes and supplies the normalized API to Acquisition.
The qBittorrent implementation lives in `integrations/qbittorrent/`.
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
reconcile their accepted identity. `downloads/transfers/` is isolated from Identification, Catalog,
Resources and Subscriptions and manages torrent submission, reconciliation and
selective file transfers. Downloads retains planning, admission, reservations,
episode claims, uncertain submission recovery, completion policy
(`downloads/domain/completion.ts`) and verified ingestion. Changing an
account/client generation still fences old tasks and requires explicit recovery.

## Selective season-pack downloads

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
  size/version before handing off to the download ingestion workflow.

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

## Subscription Ownership and Completion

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
information (`airing-schedule.ts`). A known airing schedules a check after 15
minutes and, after a complete miss, one bound-source follow-up at 30 minutes.
That follow-up bypasses Jackett first-page caches within the ordinary transport
budget. Regular checks cover missing or unreliable airing times. Due new releases
are queued ahead of historical scans.
Both ownership types become completed after full verified local coverage of their known
episode range. Completed records retain history and stop source polling; metadata checks
can reopen expanded ranges, while explicit resume overrides completion of the same range. [Operator behavior](../guide/watching-automation.md)
and [selection profiles](../guide/acquisition-profiles.md) cover configuration.

## Sources API and lifecycle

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

Sources owns RSS, raw evidence and scheduling. The adapter in
`integrations/jackett/` owns credentials and resolves private locators. Downloads and Subscriptions share one `SourcesApi`. Connector
changes fence old search bindings and unsent references. Existing submitted tasks
can reconcile without a live source service.

## Outbound collection budgets and reuse

Sources uses the platform outbound scheduler (`p-queue`) with two global network
slots, bounded waiting and keyed serialization. RSS uses a five-second minimum
dispatch interval per origin. Jackett uses a ten-second connection and site budget
across search, capability probes, torrent retrieval and bundled management. Redirects
are admitted independently; public torrent redirects retain their Jackett budgets.
A permit covers the response body, not merely its headers. Queued requests recheck
cancellation and remote cooldown before dispatch. AniList retains its separate SDK
limiter and service-specific response-header policy.

HTTP 429, retryable 503 and Torznab XML throttle responses apply `Retry-After`
cooldown to the applicable buckets in memory inside `SourceRequestGate`, with
expired entries pruned automatically. Local queue pressure and consumer assessment failures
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
five for empty pages, at most 128 pages / 10 MiB); capability results last six hours.
Identical in-flight requests coalesce, and canceling one reader leaves other
readers running. All consumers search each configured title keyword and merge
results by release ID before business assessment. Eligible results never stop later
keywords or pages. Pagination and item limits still bound collection and expose
partial coverage. Subscriptions with aired gaps check every 15 minutes while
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

## Task execution and recovery

| Stage | Required guarantee |
| --- | --- |
| Reserve | Durable episode/hash identities prevent duplicate work across restart |
| Submit | Persist submitting state before remote add; recheck permission, source, destination and local availability |
| Own | Adapter-verified `ownerKey` identifies the durable intent; a matching hash alone is insufficient |
| Reconcile | Unknown submissions are queried before action; absence does not cause automatic resend |
| Observe | Outages mean stale status; external pauses/removals require respecting user actions |
| Import | Require safe completed files, targeted Resources refresh, matching size/version and verified Catalog association |
| Retry | Import retry never resubmits or transcodes; revision/command checks fence late results |

Task submission, transfer and import states remain separate. A global destination
maps a downloader POSIX prefix to a Resources root; incomplete files stay outside
watched roots. Work directories retain stable identities when titles change.
Activity exposes status/recovery; qBittorrent owns transfer controls and deletion.

## Bundled Jackett initialization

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

## Acquisition search title selection

Release assessment prepares `AcquisitionTarget.searchTitles` from typed metadata names.
Subscription discovery and one-off downloads use this list rather than the first four
arbitrary aliases. Selection orders romaji, English, native and Chinese names, skips
missing categories, prefers Simplified Chinese, rejects invalid queries and deduplicates
normalized case-insensitive values. Verified supplemental names from the optional
cross-provider name merge can supply these categories; that merge remains names-only
evidence and never establishes cross-source identity. The full title list continues to
drive release identity assessment. Confirmed subscription source definitions retain
their captured keywords until the user rediscovers and confirms a source.

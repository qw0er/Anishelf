# Subscriptions and Watching

Subscribe manually from a work's details, or opt into automatic creation from
the connected account’s Watching entries, including Rewatching where supported. Manual subscriptions are independent; Watching subscriptions belong to an automatic group. Both share source selection, download and import processing.

## Setup

1. In **Settings → Downloads**, configure [Sources](jackett-setup.md), their order,
   the downloader, a validated destination and subscription defaults.
2. On a work, choose **Subscribe**, review the starting episode and save.
3. For Watching automation, choose progress plus one or episode 1 and select
   **Enable**. Review the work count, starting policy and
   download destination in the confirmation dialog. Expand **Work details** to see
   the starting episode and status of each work. Confirm within five minutes in
   the same login session.

Watching automation appears first in Downloads. Select **Save** to review and
confirm changes to an enabled setup.
Use **Subscriptions** in the main navigation, or under **Manage** on narrow
screens, for the subscription inventory and per-work inclusion or exclusion.
Work subscription states open structured details. The activation preview uses the
current global release profile in **Subscription defaults**. Every automatic
subscription follows that default, including subscriptions created before an upgrade.
Changing it re-evaluates unreserved choices without another activation preview;
existing previews remain valid and confirmation uses the current default. Reserved
and submitted downloads retain their selection. An unavailable default blocks new
choices; choose an available profile in Settings to recover. Manual subscriptions
retain their explicit profile or follow-default behavior.

Watching is off by default. Its preview creates no subscriptions/downloads. Changed
account/site/target scope requires a new preview. Invalid or fractional progress,
or progress of at least 10000, cannot create a progress-based subscription.

Watching and Rewatching share active membership, including previews and the 500-work
limit. Library’s Watching filter includes both; the Rewatching filter stays exact.
Progress belongs to the current viewing pass: progress 3 selects episode 4 next,
subject to local availability and version selection. Progress-only synchronization
preserves Rewatching and never resets progress automatically. Local playback positions
and history remain independent. Existing files are reused under the usual coverage
and duplicate-acquisition checks.

## Everyday behavior

| Action / state | Result |
| --- | --- |
| Subscribe | Save intent immediately; no preliminary search needed |
| More options | Override profile, use an explicit RSS feed or edit the source |
| No eligible releases | Retain intent and retry discovery; distinguish empty results from service failures |
| Successful discovery | Compare verified coverage across configured sites and pin the selected site |
| Starting episode | Fixed at creation, even while waiting for discovery |
| Manual pause/resume/edit | Independent controls; manual pause survives edits |
| Automatic subscription | Managed on the Subscriptions page or cancelled directly from the work; excluding or cancelling while Watching or Rewatching cancels the subscription, releases its slot, and records a per-work exclusion until included again |
| Convert to manual | Review and save the work editor; automatic management ends and the saved settings take precedence |
| Unsubscribe | Cancel the subscription and release its slot; record a Watching recreation exclusion when the work is still Watching or Rewatching (or status cannot be confirmed); submitted transfers/imports continue and local files are retained |
| Disable Watching | Stop automatic creation, discovery, refresh and new submissions; manual subscriptions and submitted downloads/imports continue |
| Leave Watching or Rewatching | Confirmed by a fresh, complete list from the owning connected account: cancel the automatic subscription, release its slot, stop discovery and new download submissions, retain submitted downloads/imports and local files, and leave the work eligible for future automatic creation |
| Return to Watching or Rewatching | Create a fresh automatic subscription using the current starting-episode policy and progress |
| Progress changes or switch between Watching and Rewatching | Keep the same automatic subscription, starting episode and source configuration |
| Account or accepted scope changes | Stop automatic acquisition until a fresh preview is confirmed; never adopt another account’s subscriptions |
| Select Local tracking | Pause cloud Watching automation. Reconfirm Watching after returning to a cloud service. |
| Full local coverage | Mark completed and stop acquisition for either subscription type; keep configuration and history |

Watching reconciles on startup and every 15 minutes while enabled and authorized.
Opening a tracking view can refresh stale tracking data even when Watching is off.
Pending-source discovery checks for due work every 30 seconds, at most five works
per pass. A complete miss retries after 30 minutes. **Check updates** can request
an earlier check within the transport limits. Limits are 64 subscriptions and
500 current Watching or Rewatching works.

When aired episodes are missing and a Jackett search has more pages, the
subscription checks every 15 minutes. Each check reads the newest page for
each title and continues from its saved position in the older results. Releases
from earlier checks remain available for selection, up to 2,000 per source.
Pending discovery saves progress for each site it checks, and a restart resumes
from the last saved position. Ordinary refresh resumes when the scan ends or
the aired gaps are covered. Source cooldowns still apply.

## Viewing-list lifecycle

Automatic subscriptions follow the connected account's Watching and Rewatching
list:

| Event | Behavior |
| --- | --- |
| A work enters Watching or Rewatching | When automation is enabled, create a subscription using the current starting-episode policy unless the work is excluded or already has a subscription. An existing manual subscription stays under manual control. |
| Progress changes, or the work switches between Watching and Rewatching | Keep the same subscription and starting episode so progress updates do not skip missing episodes. |
| A work moves to another status or leaves the list | Cancel its automatic subscription, release its slot, and stop discovery and new download submissions. Submitted downloads and imports continue, and local files are retained. Leave the work eligible for future automatic creation. |
| A work returns after leaving | Create a fresh subscription using the current policy and progress. With progress at episode 8 and the next-episode policy selected, start at episode 9. |
| The user cancels or excludes an automatic subscription while the work is still Watching or Rewatching | Cancel directly, release the slot, and record a per-work exclusion. Keep that exclusion until the user explicitly includes the work again. |

Confirm departures using a fresh, complete list from the same connected
account. On a failed or partial sync, disconnection, or account mismatch,
defer cleanup until the owning account provides a reliable list.

Apply these rules to existing automatic subscriptions on the first complete
sync after upgrade. Release slots for departed works before admitting new ones
under the shared subscription limit. Viewing-list cleanup applies only to
automatically managed subscriptions.

## One-time downloads

Select **Download** on an episode to search for that episode. Use **Download…**
above the episode list to select several aired missing episodes and search once.
Anishelf can combine single releases and files from packs to cover the selection.
Episodes with local files or active tasks are skipped.

When a search covers part of the selection, downloads for matching episodes start
and the panel lists the remaining episodes. An incomplete search is reported
separately from a completed search with no match. Retry the remaining episodes
or choose **Provide torrent…** to paste a magnet link or upload a torrent file.
You can also provide a torrent before searching. Review the suggested file
mappings, enter or correct episode numbers, and leave unwanted files blank.

One-time searches finish after the discovery pass. A subscription keeps checking
its configured range. Its details offer **Provide torrent…** for episodes still
missing after a check. **Check now** in the subscription menu checks the same
configured range immediately, subject to source limits.

## Selective season packs

For initial automatic discovery, Anishelf compares the requested episodes that
each configured site can supply. The chosen site remains pinned for future
refreshes. Saved search sites and explicit RSS feeds continue to use their
selected source.

For a finished season missing all episodes, Anishelf prefers a verified
complete pack among equally ranked releases. Partial packs and single-episode
releases can fill remaining gaps in the same planning pass. A pack may also
fill gaps in an airing season or a season with an unknown total. Completion
requires a known total and verified local coverage of the subscription range.

Anishelf selects videos and matching external subtitles for missing episodes
at or after the starting episode. For example, a subscription starting at
episode 9 can select episodes 9–12 from a 12-episode pack. An existing managed
torrent can receive additional selections when its owner, destination and file
priorities still match. An indivisible video covering episodes 3–4 can serve a
request that includes both episodes. A one-off request prefers a single at the
same eligible profile level.

Selective packs require a qBittorrent connection with metadata preview and
file priorities at add time. Use qBittorrent 5.2.0 or later. Missing metadata,
incompatible tasks and unsupported selection leave other releases available
for planning. Diagnostics shows coverage and skip reasons. Activity shows
selected files, shared torrent tasks and the affected episode when an import
needs attention.

## Airing-aware searches

Manual and Watching subscriptions both wait when fresh, consistent metadata shows
that the first missing episode in their accepted range has not aired. With a precise
airing instant, the planned resource check is 15 minutes after that instant. There
are no periodic pre-airing resource searches when the expected time is known.
A complete miss can schedule one follow-up on the bound source 30 minutes after
airing. Jackett refreshes the first page against the indexer for that follow-up.
If airtime is unknown, subscriptions use ordinary resource polling. A calendar date
never becomes an assumed broadcast time. For a subscription waiting on an expected
episode, airing metadata is checked daily, or every six hours within 24 hours of
airing. A temporary metadata failure preserves the last known release deadline.

**Check updates** can search before airing and bypasses ordinary collection-cache
reuse. Source cooldowns, rate limits, coalescing and download authorization still
apply. Source evidence refreshed for another consumer can supply eligible early
resources without an extra request. Airing timing never authorizes or rejects a
release by itself, and reserved or submitted downloads retain their choices.

Already aired gaps continue normal discovery or source polling even if a later
episode is upcoming. Only verified local episodes cover a gap; tracking progress,
reservations and incomplete downloads do not. An accepted starting episode beyond
the known next episode does not acquire an extrapolated broadcast time.

Ordinary polling covers episodes without a usable airtime. Diagnostics distinguish
ordinary polling from a scheduled release check.
Changes to the airing time replan the deadline; restarts do not add another delay.
All instants are compared as epoch milliseconds and displayed in the browser's local
IANA time zone, including the zone label and daylight-saving offset.

Completion requires every episode from the saved starting episode through a known
integer total to be verified and locally available. Unknown totals, tracking progress,
downloading and pending imports do not establish completion. Completed subscriptions
are not recreated or reopened merely by entering Rewatching. **Resume subscription**
explicitly resumes acquisition without immediately completing the same range again. A later increase in the metadata
episode total rechecks coverage and can reopen acquisition, subject to manual pause
and automatic-group controls. Removing files alone does not resume a completed subscription.
Coverage is checked every 30 seconds using metadata and local availability; completed
subscriptions stop source polling, not metadata checks.

Use **Activity** for active tasks and recovery, **History** for past work, and
**Diagnostics** for the latest source attempts, results and skip reasons. Transfer
controls and seeding stay in qBittorrent WebUI. Imported files appear in the local
episode view after verification.

## Recovery and upgrade

| State | Action |
| --- | --- |
| Waiting for releases | Wait for retry, or use Check updates |
| Discovery unavailable | Check service/site connectivity; intent is retained |
| Source/target changed | Review and save against current configuration |
| Global default profile unavailable | Choose an available release profile in Settings |
| Pinned source unavailable | Repair it or explicitly edit the source |
| Download/import failure | Use Activity's retry, Review or Settings action |
| Automatic creation excluded | Include the work again on the Subscriptions page |
| Capacity reached | Free subscription capacity or reduce Watching scope |
| Automatic subscription paused before migration | Confirm Watching settings and explicitly include the excluded work again |

Migration `0010_unified_subscriptions` retains pins, starting bounds, candidates,
manual permissions and task history. Old automation grants are disabled and formerly
managed subscriptions require review. See [History](../history.md#automatic-acquisition-archive-notes)
for archived design and acceptance evidence.

Migration `0012_subscription_lifecycle` moves Watching-created records into the automatic
group, preserves manual subscriptions and maps old automatic pauses to exclusions.
Ambiguous account ownership stays stopped until an explicit activation preview binds
an unowned record; known ownership is never reassigned across accounts. Review automatic
settings after upgrade, especially if an old automatically created record was edited
manually without changing its creation marker.

Migration `0021_watching_default_profile` removes saved automatic profile bindings
without changing account ownership, accepted starting episodes, sources, exclusions,
pauses, completion, authorizations or history. Manual profile overrides are retained.
Default changes invalidate old unreserved choices immediately. The 30-second
subscription cycle re-evaluates cached source entries and retries pending discovery;
it does not silently switch an already selected source or broaden accepted scope.

Migration `0022_subscription_airing_schedule` adds nullable advisory search timing.
Existing subscriptions are evaluated lazily without changing their revision, accepted
starting episode, ownership, pause/completion state, authorization or candidate history.

## Accepted download targets

Anishelf keeps the work, episode and metadata snapshot accepted when a subscription
release is reserved or an individual episode's release is selected. After verifying
client task ownership, completion, confined file access, size and source version,
Anishelf associates the selected video with its accepted target. A manifest-backed
transfer verifies each planned video and its matching subtitles independently.
The Catalog can confirm several accepted episodes for one indivisible video.
File-name hints are advisory once the target is accepted. The retained snapshot supports ingestion
without another metadata request, including after restart or cache pruning.

Routine scans reuse confirmed download associations for the same source version.
An accepted download can correct an association explicitly created by automatic
identification. Manual confirmations and rejections, conflicting download targets,
and legacy decisions whose origin is unknown remain protected. A failed video or
subtitle can be repaired and retried from Activity while successful imports remain
available. Transfer completion and verified library availability are shown
separately.

Local Review diagnostics show the accepted episode, release and any filename hint.
Catalog contention retries with backoff. Changed files or failed ownership and path
checks retain their verification/recovery behavior. Editing a confirmed association
is a manual decision that takes precedence over subsequent download retries.

Migration `0023_accepted_acquisition_targets` adds accepted targets to download tasks
and decision provenance to local Review. Existing decisions are conservatively
marked as legacy. Older tasks fill their accepted target from cached metadata where
possible, otherwise by fetching the already-known work ID rather than searching by
filename. A pending system review caused only by the old filename-target rule is
retried once if it has no manual decision or associations. Other reviews keep their
existing recovery controls. Task snapshot pins are released when task history is
pruned; Catalog retains its own confirmed-decision references independently.

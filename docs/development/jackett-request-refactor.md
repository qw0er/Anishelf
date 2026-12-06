# Jackett and subscription request refactor plan

**Status:** Proposed, December 6, 2026. The baseline is commit `3bebf90c`, which already gives each Torznab search request 90 seconds after dispatch. Production validation of that change is pending.

The goal is to reduce repeated searches per missing episode and shorten the time from finding an eligible release to confirming its download. Deliver the ownership changes separately from changes to search and recovery behavior so each release can be evaluated against the previous one. The existing [acquisition design](acquisition.md) defines authorization, selection and download ownership.

## Evidence and baseline

| Observation from the incident logs | Engineering implication |
| --- | --- |
| The backend recorded 117 search failures, including 111 timeouts. The Jackett excerpt contained 14 successful searches taking 32–74 seconds and eight gateway timeouts. In one overlapping case, Jackett returned 75 releases 36 seconds after the backend timed out. | Measure slow successes after deploying the 90-second timeout. Track a local deadline and a remote failure separately. The two logs cover different windows and cannot supply a combined failure rate. |
| All six completed backend searches reported four keywords, four pages and `missing_pagination`. Each yielded 75–136 releases. | Preserve usable entries even when the indexer omits its total. Record whether further collection is possible. |
| Of 1,731 skipped candidate evaluations, 1,594 included `already_available`. | Count outcomes per work and requested episode. A release can be evaluated repeatedly, and an episode already in the library is a satisfied target. |
| All 120 qBittorrent failures were task or file reads. One intent recorded `submission_unconfirmed`. | Recover download observation by reconciling the existing intent. A new search cannot establish whether the downloader accepted a previous submission. |

## Proposed ownership

Paths below are relative to [the acquisition module](../../apps/server/src/modules/acquisition/).

| Owner | Responsibility after the refactor |
| --- | --- |
| `sources/jackett/policy.ts` (new) | Own Jackett request spacing (10 s), search and other Torznab timeouts (90 s and 30 s), slow-search logging threshold (30 s), capabilities/page cache lifetimes (15 min, 10 min for results, 5 min for empty pages), keyword and pagination budgets, and history continuation interval (5 min). |
| `sources/domain` and `sources/application` | Own shared snapshot freshness, item limits, source failure counts and next retry time. Ordinary and historical searches should read the same per-round item limit. |
| `sources/jackett/client.ts` | Own caches, coalescing and query orchestration. A cache miss calls transport. Ordinary page traversal moves to a proposed `jackett/search.ts`; `jackett/history.ts` owns resumable traversal. Both consume the same page reader. |
| `sources/jackett/transport.ts` | Own HTTP dispatch, cancellation, timing and protocol error translation. Submit every actual exchange to the injected gate. Detect HTTP and Torznab XML throttling while the request still holds its budget. |
| `sources/infrastructure/request-gate.ts` | Apply the shared scheduler's concurrency, spacing and cooldown rules. Register a throttle once before releasing the slot. Production and tests inject the gate at the same transport boundary. |
| `subscriptions` | Own airing and missing-episode decisions, candidate evaluation and authorized fallback. Keep revision, policy, reservation and ownership checks together at atomic publication. |
| `downloads` and `torrent-clients` | Own reservations, submission, task observation and reconciliation. Correlate a selected candidate with its existing intent and transfer identity. |

## Delivery sequence

### 1. Establish a production baseline and consolidate request policy

Give each actual source refresh an `attemptId`. A shared refresh has one attempt and can serve several subscriptions. Link each owner's work and target episode to the attempt and, when admitted, to the download intent. Distinguish scheduler wakeup, cache reuse, cooldown and HTTP dispatch. Today the subscription worker can record an attempt before Sources checks its persisted retry deadline.

Emit one refresh summary with trigger, target episodes, page requests, cache hits, queue wait, HTTP duration, coverage, selections, outcome and next eligible check. Keep per-page diagnostics at debug and slow successful pages at info. Use opaque identifiers and omit query strings, private URLs and credentials.

Move Jackett defaults to the policy owner, remove the client's fallback queue path, and let the request gate record cooldowns. Preserve the existing 10-second start spacing, per-connection serialization, global Sources concurrency of two and per-source exponential backoff.

**Acceptance.** A cache hit takes zero queue slots. One HTTP exchange acquires the gate once. HTTP 429 and HTTP 200 with a Torznab 429 both stop the next queued request before dispatch. A 60-second fixture response reaches candidate evaluation. Queue wait is excluded from its HTTP duration. A production summary can explain why one target episode did or did not reach Downloads.

### 2. Separate traversal from subscription publication

Extract ordinary keyword/page traversal from the client. Share page decoding and coverage terminology with history collection, preserving each algorithm's stop rules, priority for fresh pages and cursor overlap. Extract the worker's final revalidation and transaction into one publication operation. Keep the existing source snapshot and candidate update in the same transaction.

**Acceptance.** Replay the acquisition discovery corpus before and after extraction. Compare queries, offsets, returned identities, coverage reasons and selected episodes. Rerun the generation-rotation, paused-owner and reservation-conflict tests. This stage should produce equivalent outcomes on the same input.

### 3. Recover partial searches and make fallback decisions explicit

Extend the source result to carry collected entries, completed work, continuation position, coverage reason and the failure that interrupted collection. Keep the last successful snapshot when a round obtains no new evidence. Persist successful pages and continuation progress consistently. A retry resumes the failed position while refreshing already collected pages according to freshness policy.

| Situation | Subscription behavior |
| --- | --- |
| First page times out and no new evidence exists | Retain the previous snapshot, record source unavailability and apply backoff. |
| Keyword A succeeds and B times out | Publish A as partial evidence and retain B as pending. Evaluate A under the existing selection policy. Defer choices that require comparison with the missing evidence. |
| A valid page has entries but no pagination metadata | Evaluate its entries, mark further paging for that keyword unavailable and stop paging it. |
| Primary coverage ends with the target still missing | Distinguish a resumable scan from an indexer that cannot paginate. Permit an already authorized fallback provider where the latter would otherwise block progress. Preserve unresolved season-pack and unknown downloader-state protections. |
| Connection generation, subscription revision, profile or reservation changes mid-search | Revalidate before publication. Discard stale results and preserve existing claims. |

**Acceptance.** A disk-backed fixture returns 75 entries for A, a 504 for B, then succeeds for B after restart. Verify A remains assessable, B resumes, and at most one download intent owns the episode. Also cover a snapshot written before the new fields existed, missing totals, cancellation and a profile change during collection. Follow the [database migration guidance](database-design.md) if persisted schema changes are required.

### 4. Isolate failing indexers and keep independent sources moving

Replace the scheduler's fixed pairs of due sources with bounded dispatch that fills a free slot as soon as a source finishes. Recheck ownership immediately before dispatch, coalesce duplicate work, and pass overdue startup tasks through the same scheduler. A manual check during cooldown should expose the eligible retry time.

Keep isolated query failures on per-source backoff. If the production summaries show consecutive failures across different works on one indexer, introduce an indexer-scoped cooldown followed by one recovery probe. Choose the threshold and interval from those measurements. Honor explicit retry deadlines. Reserve connection-wide handling for evidence such as failed authentication or an unreachable Jackett instance. A generic HTTP 400 alone cannot identify a rate limit.

**Acceptance.** With three due subscriptions on one slow Jackett connection and an independent RSS feed, the RSS request can start when capacity is available. A cooling indexer sends at most one recovery probe when eligible. Pausing an owner or shutting down cancels queued work cleanly.

### 5. Audit the remaining outbound services and download recovery

| Service | Follow-up |
| --- | --- |
| AniList and Bangumi | Record the trigger, cache hit and upstream call for tracking, metadata and airing reads. Inspect the target reads before search and before evaluation. Reuse fresh metadata where possible and recheck mutable inventory and reservations before submission. |
| RSS, artwork and GitHub Releases | Document each adapter's destination, trigger, timeout, caching, pacing and retry behavior. Preserve conditional feed reads, artwork caching and user-triggered update checks. |
| qBittorrent | Exercise task/file read failures independently from add failures. Simulate an accepted add with a lost response, then recover by intent and torrent identity. Assert exactly one add and successful import after observation resumes. |

## Rollout and verification

1. Capture a comparable VPS observation window on the 90-second build. Record the build, active subscriptions, missing episodes and indexers so changes in workload remain visible.
2. Land the structural stages before enabling partial-result recovery. Run the focused Sources, Subscriptions and Downloads suites and the offline [discovery corpus](../../apps/server/test/fixtures/acquisition-discovery/README.md). Run `npm run check` and `npm run build` for structural changes.
3. Compare actual Jackett page requests per missing episode and elapsed time from first eligible evidence to downloader confirmation. Report partial rounds, upstream failures, local timeouts, confirmed downloads and already-satisfied episodes separately. Include targets still pending at the end of the window.
4. Release scheduler changes separately. Check independent-source wait time, recovery after restart and duplicate-add counts alongside the two primary measures.

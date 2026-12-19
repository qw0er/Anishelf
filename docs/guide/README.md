# Using Anishelf

| Task | Guide |
| --- | --- |
| Deploy, maintain, update or uninstall | [Deployment](deployment.md) |
| Configure paths, preparation, logs and startup options | [Configuration](operations.md) |
| Connect Jackett and order sites | [Jackett setup](jackett-setup.md) |
| Subscribe, enable Watching or recover downloads | [Subscriptions and Watching](watching-automation.md) |
| Set release preferences | [Acquisition profiles](acquisition-profiles.md) |
| Customize preparation output | [Transcode profiles](transcode-profiles.md) |
| Play files and select subtitles | [Playback](#playback) |
| Browse upcoming broadcasts | [Airing schedule](#airing-schedule) |
| Configure Web URL templates and desktop command players | [External players](external-players.md) |

## First use

| Step | Action |
| --- | --- |
| 1. Sign in | Read the initial password from Backend logs |
| 2. Add media | Configure Settings resource roots; containers initially use `/data/media` |
| 3. Review Library | Browse posters/files and resolve uncertain matches in Review |
| 4. Set up tracking (optional) | In Account settings, choose Local or connect a cloud tracking account. See [Tracking](#tracking). |
| 5. Add downloads | Configure Sources, qBittorrent and a validated destination; Subscribe on a work |
| 6. Follow progress | Use Activity/Diagnostics; manage transfers in qBittorrent WebUI |

You can browse local library works without setting up tracking. Watching automation is
optional and off by default. Viewing progress and download state are independent.
See [Development](../development/README.md) for contributor
work, [Requirements](../requirements.md) for scope and [History](../history.md) for
completed iterations.

## Library actions

Right-click a Library poster to open its actions. On supported rows in episode
lists, Files, Subscriptions, Prepared copies and desktop offline cache, use
right-click, **Shift+F10**, or the **Context Menu** key. Where a row menu button
is shown, it opens the same actions. Library posters also show a playback
shortcut when a saved position can be resumed or rewatched.

Anime details show episode titles when metadata is available for a matching
regular episode, including aired episodes without local files. For AniList
works, Anishelf can use Bangumi titles after verifying the work and episode
numbering. Custom episode labels take priority.

Choose AniList, Bangumi or MyAnimeList as the default metadata source in
**Settings → Library**. Automatic identification searches the selected default.
MyAnimeList metadata comes from Jikan and is available without signing in to
MyAnimeList. Choose your tracking service separately in Account settings.

## Navigation

Use **Browse** to open Library, History and Schedule. On narrow screens, open
**Manage** to reach Subscriptions, Files, Review and Prepared copies. Desktop
offline cache appears there when available. On wider screens, open Files for
prepared copies and offline cache. Subscriptions, Files and Review are available
from the main navigation.

## Airing schedule

Open **Schedule** to see broadcasts for the next 14 days, starting today in
your local time zone. The schedule includes works in Watching or Rewatching.
Select a broadcast to open its work details. A play button appears when the
matching local episode is available.

Use the refresh button to request updated times. Broadcasts whose scheduled
time has passed can appear under **Awaiting confirmation** until the provider
confirms them. Cached or partially refreshed times may be outdated. Local
tracking uses cached metadata. Jikan does not supply precise broadcast times
for MyAnimeList works.

## Review

Use **Needs review** to resolve uncertain matches for available files. The
**Associated** and **Rejected** lists show available resources by default. Turn
on **Show unavailable items** in either list to inspect past decisions for
resources whose files are currently unavailable.

## Playback

Anishelf uses libmedia-react-player on Web and desktop. It includes a
WebAssembly SIMD software decoding fallback for codecs such as H.264, HEVC
and AV1. Playback depends on the file's container and codec profile, the
browser or desktop runtime, and the device.

Use the player settings to select an audio track, select a subtitle track or
adjust subtitle timing. Open the time display when it shows a chevron to jump
to a chapter. The player can render styled ASS/SSA with fonts attached to the
selected Matroska file and embedded PGS, VobSub and DVB bitmap subtitles.
Matching SRT, WebVTT, ASS and SSA sidecars are also available. If styled
rendering fails, playback continues with basic subtitles for that track.

Use **Settings → Skip interval** in the player to choose 5, 10, 15, or 30
seconds for the skip buttons and arrow keys. Anishelf remembers the choice in
the current browser or desktop profile. Streamed and cached videos use the same
interval in the desktop app.

In supported browsers, system media controls show the current video title and
artwork. They can play, pause, or seek when the browser and operating system
expose those actions.

Playback prefers a ready prepared copy for the current file and uses the original
when no suitable copy is available. Use **Playback options → Playback version** to
choose a specific version or [prepare a compatible copy](manual-preparation.md)
from **Playback options**. You can also [open the original in an external player](external-players.md).
In the desktop app, **Download video** saves the original and shows progress in
the playback menu. You can also cache episodes or videos for offline playback;
see the [desktop guide](../../apps/desktop/README.md).

In **History**, choose **Resume** to continue from a saved position or
**Rewatch** to start a completed video from the beginning. Use the page controls
to browse older entries. Each page shows up to 20 available entries, with the
most recently viewed first. The server keeps saved positions for the 10,000 most
recently viewed sources across all library roots.

**Continue Watching** shows unfinished videos with a saved position. The Library
resume shortcut appears when your most recent playback record can be resumed.

## Tracking

In **Settings → Account → Tracking service**, select **Local** and choose
**Use local tracking**. Local tracks all works on the Anishelf server without a
third-party account. Use **Edit progress** on a work to set its status and the
number of episodes watched. You can mark an episode watched from the player.
When you finish an untracked work's first eligible episode, review the prompt
to choose whether to start tracking it.

For AniList or Bangumi, paste the access token and connect. For MyAnimeList,
follow the [personal app setup](operations.md#myanimelist) and authorize in your
browser. MyAnimeList metadata and local tracking require no registration.

While Local is active,
the saved cloud connection is suspended. Select it and choose **Resume** to
use it again. Both services keep their own records. Cloud Watching automation
pauses while Local is active. To resume it, confirm the Watching setup after
returning to a cloud service.

### Bangumi viewing progress

Set Bangumi as the default metadata source in Library settings, then create a
[personal access token](https://next.bgm.tv/demo/access-token) and connect it in
Account settings. The existing account stays active until a replacement is confirmed
or the account is disconnected.

Use Bangumi work associations for playback updates. Automatic tracking advances
to the next main episode when the watched episodes form a continuous sequence.
A confirmed manual progress edit sets the main-episode range and clears watched
marks beyond it. Special episodes keep their existing marks.

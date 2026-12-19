# Changelog

## 3.4.0

### Added

- Search and identify anime with MyAnimeList metadata from Jikan. Select
  MyAnimeList as the default metadata source in Library settings. Metadata
  lookup works without a MyAnimeList account.
- Connect MyAnimeList in Account settings to sync viewing status and episode
  progress through the official API. Register a personal MyAnimeList app and
  authorize it in your browser. Web and Desktop can receive the authorization
  result automatically on supported setups, with a manual return option.
  See the [MyAnimeList setup guide](docs/guide/operations.md#myanimelist).

### Fixed

- Update `libmedia-react-player` to `1.7.5` for playback fixes.

## 3.3.1

### Fixed

- Update `libmedia-react-player` to `1.7.4` to fix touch controls after rotation,
  high-bit-depth WebGL rendering and recovery from interrupted HTTP playback.

## 3.3.0

### Added

- Browse a rolling 14-day airing schedule for works in Watching or Rewatching.
  Times use your local time zone, and available local episodes can be opened
  directly from the schedule.
- Add a **Manage** page on narrow screens for subscriptions, files, Review,
  prepared copies and desktop offline cache.

### Changed

- Simplify navigation around **Browse** and **Manage**, with Schedule available
  alongside Library and History.
- Reorganize backend modules and separate Library, Schedule and work detail
  queries. Update Web, Desktop and Backend together for the new schedule and
  explicit episode targets in tracking commands.
- Open Library poster action menus with a right-click. Keep the poster's
  playback shortcut available when applicable.

### Fixed

- Preserve work details when cross-source titles exceed provider search limits.
- Verify the intended work and episode when applying viewing updates, including
  updates through cross-provider bindings.

## 3.2.1

### Fixed

- Prevent intermittent playback startup timeouts in Web end-to-end tests by
  using fixed responses for background ID mapping downloads.

## 3.2.0

### Added

- Track viewing status and cumulative episode progress directly on the Anishelf
  server with **Local** in Account settings. Switch between Local and a saved
  AniList or Bangumi connection while keeping each service's records.
- Show episode titles on anime details when available, including for aired
  episodes without local files. AniList works can use Bangumi episode titles
  when the work and episode numbering match.
- Open row and card actions with a right-click or the keyboard context-menu
  shortcut in the Library, episode lists, Files, Subscriptions, Prepared
  copies, and desktop offline cache.

### Changed

- Use verified cross-source metadata to fill missing work titles and episode
  titles while preserving each work's primary metadata source.
- Keep Library controls and tracking status inline.

### Fixed

- Let the deployment installer finish after starting services instead of
  waiting for an HTTP health probe.

## 3.1.2

### Fixed

- Fix an intermittent Web end-to-end test failure by checking the selected seek
  position and verifying that playback continues afterward.
- Wait until the metadata provider's rate-limit cooldown expires before
  automatically retrying a request on the anime details page.

## 3.1.1

### Fixed

- Prevent Web end-to-end test timeouts after confirming an episode association
  by opening the anime from the saved association in the review page.

## 3.1.0

### Added

- Support cross-provider tracking bindings: select your tracking service in
  Account settings independently of the default metadata source, resolve
  cross-provider works automatically through verified correspondence or manually
  bind works with an optional episode offset from anime details.
- Integrate offline cross-database ID mapping datasets (`anibridge-mappings` and
  `BangumiExtLinker`) into `cache.sqlite` to accelerate cross-source
  correspondence alongside bidirectional metadata verification.
- Show relative timestamps with live minute updates and full-date tooltips in
  schedules, download activity, playback history, airing status, tracking refresh
  hints, and version details.

### Changed

- Generalize external work source registration and switch cross-source metadata
  enrichment to request-driven short-circuiting when required titles are already
  present.
- Unify persisted and API timestamps to epoch milliseconds and centralize
  client-side date and time formatting.
- Extend the `builtin:efficient` acquisition profile wait windows to 240, 480,
  and 720 minutes.
- Compact centered pagination controls with an inline page input and Next/Go
  toggle.
- Upgrade `libmedia-react-player` to `1.7.3` to fix iOS PWA playback issues, and
  remove the iOS PWA `theme-color` workaround.

### Fixed

- Exclude unavailable works from the local library and purge orphaned catalog
  records when deleting library resources.
- Show aired broadcast history when no upcoming broadcasts are scheduled.

## 3.0.7

### Changed

- Upgrade `libmedia-react-player` to `1.7.2` to display the loading spinner
  during player startup and guard styled subtitle loading.

### Removed

- Retire remaining v2.x legacy compatibility shims for v1 preparation snapshots,
  session records without a generation, pre-manifest review download records,
  legacy `waiting` Jackett bootstrap phases, and desktop `tray.json` migration.

## 3.0.6

### Fixed

- Ensure the mobile PWA service worker registers even when the document is
  already loaded, disables HTTP script caching, checks for updates when
  resuming or reconnecting, and reloads cleanly on subsequent updates.
- Make the mobile PWA status bar follow the system and selected theme by using
  `prefers-color-scheme` `theme-color` metadata, replacing meta tags on theme
  changes, and enabling `viewport-fit=cover`.

## 3.0.5

### Added

- Show total page counts in paginated views and add direct page jump controls.

### Changed

- Separate disposable caches and ephemeral state from the durable database into
  `cache.sqlite`, and automatically rebuild the cache database on schema
  changes.
- Persist tracking snapshots in `cache.sqlite` with 15-minute freshness and
  extend refresh intervals for low-churn metadata, Jackett capabilities, and
  update checks.

## 3.0.4

### Changed

- Show playback history in pages of up to 20 available entries. The server keeps
  saved playback positions for the 10,000 most recently viewed sources across
  all library roots.
- Show a status message when a manual magnet preview is still waiting for
  torrent metadata, and let users cancel an in-progress preview.
- Report a slow server response separately from an unreachable server when
  checking a connection in the desktop app.

### Fixed

- Give slow acquisition requests more time to complete, including Jackett
  searches, RSS refreshes and qBittorrent requests.
- Improve loading over slow connections for provider artwork, system media
  artwork, external subtitles and desktop offline downloads.

See [Upgrading to 3.0.4](docs/guide/deployment.md#upgrading-to-304) for the
playback history retention change and backup instructions.

## 3.0.3

### Changed

- Hide unavailable resources by default in the **Associated** and **Rejected**
  Review lists. Turn on **Show unavailable items** to see their past decisions.
- Improve keyboard navigation between work detail tabs on small screens and
  preserve a draft rejection reason when Review evidence is collapsed.

### Fixed

- Keep manual download previews running long enough to resolve magnet links or
  torrent files for single episodes and batches.
- Fix internal navigation in the desktop app from download activity,
  subscription setup, Watching settings, and the external player menu.

## 3.0.2

### Changed

- Fade content below the desktop title bar as the page scrolls.

### Fixed

- Use saved playback completion to choose **Resume** or **Rewatch** in History
  and keep completed videos out of **Continue Watching** and the Library resume
  shortcut.
- Restore download and tracking actions on detail pages when using the Web
  client over HTTP on a local network.
- Keep mobile navigation links visible above the translucent tab bar on iOS.
- Prevent a white flash when the desktop app starts in dark mode.

The backend migrates the playback database automatically on startup. Back up
your app data before updating and use matching Web and Backend versions.

## 3.0.1

### Changed

- Cache anime banners as WebP at up to 1,440 pixels wide. Refresh previously
  cached banners from the provider on demand.
- Refine the desktop app's main scrollbar for light and dark themes and keep
  the vertical scrollbar clear of the title bar.

## 3.0.0

See [Upgrading from 2.3.3 to 3.0.0](docs/guide/deployment.md#upgrading-from-233-to-300)
for backup, migration and rollback instructions.

### Added

- Resume playback directly from a library poster. In Review, group unmatched
  files, choose a work once and preview episode-number offsets before applying
  the associations.
- Search for several missing episodes in one request and combine individual
  releases with files from season packs. Supply a magnet link or torrent file
  and review its episode mappings to fill gaps in one-time downloads or
  subscriptions. See [One-time downloads](docs/guide/watching-automation.md#one-time-downloads).
- Edit custom acquisition and transcode profile YAML in Settings, validate it
  before saving and apply it without restarting the server. See
  [Acquisition profiles](docs/guide/acquisition-profiles.md) and
  [Transcode profiles](docs/guide/transcode-profiles.md).

### Changed

- Refresh the Web and desktop interface with a neutral palette and updated
  layouts for the library, work details, Review and Settings.
- Prefer a ready prepared copy for built-in playback when one is available.
  Use **Playback version** to select the original. Upgrade
  `libmedia-react-player` to `1.7.1`.
- Use consistent release selection for search and subscriptions. When a
  completed search confirms gaps on the bound Jackett site, check other
  configured sites for eligible releases while keeping the original binding.
- Cancel automatic subscriptions and free their slots when a complete sync
  confirms that a work has left Watching or Rewatching. Submitted downloads
  and imports continue. A returning work can receive a new subscription.
- Move rebuildable artwork and media inspection data to a disposable cache.
  Migrate registered prepared copies to durable storage and retain desktop
  offline downloads in the desktop profile.

### Fixed

- Keep partial Jackett search results across restarts, isolate cooldowns by
  indexer where possible and time automatic checks around known airing times.

### Removed

- Remove the optional Jackett and qBittorrent WebUI links from Anishelf.
  Their service connection settings remain available.
- Remove unused backend API endpoints. Update Web and Backend together.

## 2.3.3

### Fixed

- Allow more time for the desktop app to connect at startup and automatically
  retry temporary connection failures. If the server responds during a retry,
  the app continues loading without a manual reload.

## 2.3.2

### Added

- Show the current video title and artwork in system media controls on
  supported browsers. Use those controls to play, pause, or seek when the
  browser and operating system expose those actions.
- Set how far the built-in player skips with its skip buttons and arrow keys.
  Anishelf remembers the interval on the current browser or desktop profile.
  Desktop uses the same setting for streamed and cached videos.

### Changed

- Provide separate desktop switches for showing the tray icon, keeping Anishelf
  running after closing its window, and starting with the window hidden at
  sign-in. Existing close-to-tray preferences are migrated automatically.
  See the [desktop guide](https://github.com/qw0er/Anishelf/blob/main/apps/desktop/README.md).
- Upgrade `libmedia-react-player` to `1.7.0`.

### Fixed

- Restore active embedded Matroska subtitles after seeking or resuming inside
  a cue. Improve recovery from interrupted HTTP reads and WebCodecs failures,
  and apply the configured volume when Media Source Extensions playback starts.
  See the [player changelog](https://github.com/qw0er/libmedia-react-player/blob/v1.7.0/CHANGELOG.md).
- Use a combined sun and moon icon for the **Follow system** theme setting.
- Enlarge the Anishelf icon in the macOS menu bar.

## 2.3.1

### Changed

- Upgrade `libmedia-react-player` to `1.6.3` to fix playback bugs.

## 2.3.0

### Added

- Integrate desktop system media controls to display the current title and
  artwork and control playback for streamed and cached videos, including while
  the window is hidden in the tray. See the
  [desktop guide](https://github.com/qw0er/Anishelf/blob/main/apps/desktop/README.md).
- Keep the display and system awake during built-in desktop playback (including
  offline playback), pause playback and save position on system sleep and
  supported lock events, and revalidate the backend session and refresh
  subscription and download status on wake.
- Add quick-navigation items (**Library**, **History**, **Offline Cache**,
  **Review**, and **Subscriptions**) to the desktop tray menu and macOS Dock
  menu, with the pending review count shown in the menus and on the native app
  badge on macOS and Linux.
- Show active video download and offline cache transfer progress on the desktop
  taskbar.
- Persist an explicit **Follow system** theme preference (`system`, `light`, or
  `dark`) and watch system color-scheme changes globally during client
  initialization.

### Changed

- Upgrade `libmedia-react-player` to `1.6.2`, adding session-scoped playback
  state and progress events (`onReady`, `onPlaybackStateChange`,
  `onTimeUpdate`, `onSeeked`), reporting `initialPositionResult` on `onReady`,
  and emitting initial active tracks in `onTrackChange` to support system media
  controls and sleep/resume handling.

### Fixed

- Prevent the player ready handler from reverting an earlier audio track
  selection.
- Sample the live player snapshot when saving or disposing a playback session.

## 2.2.0

### Added

- Add offline video caching and playback in the desktop app. Cache episodes or
  videos (along with supported external subtitles) to the desktop profile, track
  progress, retry interrupted transfers, and resume from saved local positions
  under **Files → Offline cache**, media action menus, and login or connection
  error screens. See the [desktop guide](https://github.com/qw0er/Anishelf/blob/main/apps/desktop/README.md).
- Support selective season-pack downloads in subscriptions and acquisition.
  Anishelf inspects torrent manifests, selects missing episodes and matching
  external subtitles at or after the starting episode, extends compatible
  managed torrents, and imports season-pack files independently. Requires
  qBittorrent 5.2.0 or later with metadata preview and file priorities at add
  time; single-episode downloads reject suspected packs. See
  [Subscriptions and Watching](https://github.com/qw0er/Anishelf/blob/main/docs/guide/watching-automation.md#selective-season-packs).
- Load and link related anime works on detail pages.
- Resume Jackett search pagination across subscription checks every five minutes
  when aired episodes are missing and more pages are available, persisting
  progress across restarts. See
  [Subscriptions and Watching](https://github.com/qw0er/Anishelf/blob/main/docs/guide/watching-automation.md#everyday-behavior).
- Expand desktop external player discovery across macOS, Linux, and Windows,
  including user shell `PATH`, app bundles, Homebrew/MacPorts, WinGet, and
  Scoop locations. See [External players](https://github.com/qw0er/Anishelf/blob/main/docs/guide/external-players.md#desktop).

### Changed

- Upgrade `libmedia-react-player` to `1.5.0`, adding support for external bitmap
  subtitles (PGS, VobSub, `.mks`, and DVB-SUB) and persisted playback
  preferences (audio, subtitle, and playback rate).
- Consolidate resource identification into `@anishelf/anime-identification` and
  extract the FFmpeg/FFprobe wrapper into `@anishelf/media-tools`.

### Fixed

- Lower the playback auto-completion threshold to 87%.
- Load page content reliably after navigation in the UI.

## 2.1.0

### Added

- Show video download progress in the desktop playback menu. When a video is
  saved, the notification can reveal it in its folder. Failed downloads can
  be retried from the notification.

### Changed

- Switch Web and desktop playback to libmedia-react-player with a bundled
  WebAssembly SIMD decoding fallback. The player handles audio and chapter
  selection, styled ASS/SSA with attached fonts, and embedded PGS, VobSub
  and DVB subtitles in Matroska. Playback support depends on the file and client.
  See the [playback guide](https://github.com/qw0er/Anishelf/blob/main/docs/guide/README.md#playback).
- Load embedded subtitles and attached fonts in the player from the selected
  media file. The backend continues to serve matching text sidecars.
- Store development data per checkout in `.temp/backend/` for standalone backend
  and Web development and `.temp/desktop/` for desktop development.

### Fixed

- Enable Chromium's NVIDIA VA-API feature by default in the Linux desktop app.
  Hardware decoding depends on the driver and media format.
- Guard Web session updates against concurrent changes and session deletion.

## 2.0.1

### Changed

- Integrate the desktop app header and window controls into the title bar.

### Fixed

- Allow browsing local library works and their details without a tracking account,
  including when the account connection cannot be loaded. Viewing-status filters
  become available when an account is connected.
- Install the Linux desktop icon at a supported size.

## 2.0.0

### Added

- Introduce the Electron desktop application with the shared library, acquisition,
  settings and playback interface. Run the bundled local backend by default or
  connect to an external Anishelf server. Remote connections require HTTPS; local
  loopback connections can use HTTP. The desktop app uses device sessions for
  external servers and an in-memory session for the bundled backend.
- Add desktop command-based external players, a native directory picker for local
  resource roots, native downloads, saved window state, optional close to tray and
  launch at login. Desktop player settings are stored locally.
- Package desktop builds for Linux, Windows and macOS. FFmpeg and FFprobe are
  installed separately; see the [desktop guide](https://github.com/qw0er/Anishelf/blob/main/apps/desktop/README.md)
  for setup and platform limitations. Windows and macOS behavior still needs
  verification on those platforms.
- Add an installer `--no-web` option for backend-only deployments, including
  generated Compose and Quadlet configurations. Protect a remotely accessible
  backend with HTTPS; see the [deployment guide](https://github.com/qw0er/Anishelf/blob/main/docs/guide/deployment.md).

### Changed

- Run the backend API independently of the Web application. Existing Web and
  backend deployments should continue to use matching release versions.
- On Windows, discover external resource changes through a scheduled refresh
  every 60 minutes. Linux and macOS use filesystem events. Startup and manual
  scans remain available on all platforms.
- Use Node.js 26 for development and build workflows.

### Fixed

- Improve Windows handling of resource paths, download ingestion and media
  publication. Improve resource monitor recovery when a root changes or becomes
  unavailable, and preserve existing entries when a refresh fails.
- Publish bundled Jackett availability after connection import, avoiding an
  activation race when its connection changes.

## 1.7.0

### Added

- Connect a Bangumi account with a personal access token to read animation
  collections and synchronize viewing status and episode progress. Manual edits
  and eligible playback completions use confirmed Bangumi work and episode
  associations. Automatic updates advance through a continuous sequence of main
  episodes; manual progress edits set the main-episode range while preserving
  special-episode marks. See the [Bangumi guide](https://github.com/qw0er/Anishelf/blob/main/docs/guide/README.md#bangumi-viewing-progress).
- Use the connected account's Watching entries for optional subscription automation.
  One AniList or Bangumi account can be connected at a time.

## 1.6.3

### Changed

- Use `/var/lib/anishelf` for container application state. Existing deployments
  mounted at `/data/app` must update the mount and any explicit
  `ANISHELF_DATA_DIR` together, or retain both the old mount and
  `ANISHELF_DATA_DIR=/data/app`. Preserve the existing volume; see the
  [upgrade guidance](https://github.com/qw0er/Anishelf/blob/main/docs/guide/operations.md#deployment-configuration).
- Simplify AniList account connection and require confirmation when switching
  accounts. Simplify Watching automation activation while retaining its scope
  preview and confirmation.
- Show video and audio formats on transcode profile cards and show validation
  badges for unsupported profiles. Move Jackett WebUI settings below resource
  sites and hide the empty site list message.
- Use a fixed 30-minute source refresh interval instead of a Web setting. Manual
  subscription checks remain available.

### Removed

- Remove the prepared-copy storage quota and its setting. Preparation uses
  available disk space with a free-space reserve; existing copies are retained
  and can be deleted manually.
- Remove automatic next-episode playback and its settings. The next-episode
  button remains available for manual playback.

## 1.6.2

### Added

- Render embedded and external ASS/SSA subtitles with styles, positioning, drawings
  and effects using JASSUB. Selected embedded tracks and eligible font attachments
  are extracted on demand from the active original or prepared copy. If styled
  rendering fails, playback falls back to Movi's basic subtitle rendering.

### Fixed

- Show playback and playback-option errors with retry actions while keeping the
  player controls stable. Keep tracking feedback and automatic next-episode
  countdown controls in place instead of shifting the playback layout.
- Show an active embedded ASS/SSA cue when selecting its track after resuming
  playback through the JASSUB renderer. Other embedded subtitle formats and the
  Movi fallback can still miss the active cue after resume; see
  [B01](https://github.com/qw0er/Anishelf/blob/main/docs/requirements.md#missing-embedded-subtitle-after-resume-b01).

## 1.6.1

### Changed

- Reuse the work, episode and release accepted when a download was submitted to ingest
  the completed file. After task ownership and the file version are verified, a
  single-video task no longer needs another metadata search or a matching filename;
  filename evidence becomes a non-blocking hint. An accepted target can replace an
  association created by automatic identification, while manual decisions,
  conflicting targets and ambiguous multi-file layouts still require Review.
- Schedule manual and automatic subscription searches around airing information. A
  known airing time plans the next resource check 15 minutes later instead of repeated
  searching during the pre-airing window; subscriptions show the pending check and why
  they are waiting. Check updates still searches immediately, and missing, stale or
  unreliable airing data falls back to bounded regular retries.
- Make Watching-created subscriptions follow the current global default release
  profile instead of the profile saved at creation. Changing the default re-evaluates
  unreserved choices without another activation preview; reserved and submitted
  downloads keep their selection, and an unavailable default blocks new selections
  with an actionable message.

### Fixed

- Hand fullscreen playback to Movi Player instead of taking over the application
  surface, and remove the duplicate fullscreen exit button.

## 1.6.0

### Changed

- Replace the Web playback engine with Movi Player, including its playback,
  audio, subtitle and chapter controls. Existing viewing history and progress
  remain shared across original files and prepared copies.
- Make media preparation an explicit action. Playback no longer predicts browser
  compatibility, automatically starts preparation or selects a prepared copy;
  choose the original or a completed copy in playback options.
- Use a Matroska H.264/AAC profile by default for new manual preparations,
  preserving embedded subtitles, font attachments and chapters. Existing profiles
  and completed copies remain available; older copies do not gain missing tracks.
- Align resource directory actions with the rest of the interface.

### Removed

- Remove automatic preparation and its presets and settings. Unfinished legacy
  automatic tasks are cancelled during migration; interrupted commands can be
  retried manually. Legacy automatic preparation settings are ignored and removed
  on the next settings save.
- Remove server-side embedded subtitle and font extraction. Movi renders embedded
  subtitles and supports external subtitles, but full ASS/SSA styling, effects and
  embedded fonts are unavailable. External ASS/SSA retains text and timing only.
  Use an external player when full subtitle fidelity is required.

Browser, device, codec and subtitle support varies; playback of every file is not
guaranteed. See the [manual preparation guide](https://github.com/qw0er/Anishelf/blob/main/docs/guide/manual-preparation.md).

## 1.5.1

### Added

- Add v2 runtime transcode profiles with open encoder options, scoped FFmpeg
  parameters, audio/video filter chains and runtime capability diagnostics.

### Changed

- Load configuration files only at Backend startup; restart after external edits.
  Remove the manual profile reload API and Settings action.

- Copy streams already matching the target codec and explicitly configured output
  constraints independently of browser compatibility. Remux matching H.264/AAC MKV
  files into MP4 and encode only nonmatching tracks; omitted constraints do not
  require matching. All encoder options, including profile and level, apply only
  when encoding. Automatic preparation falls back to encoding when a copied stream
  would fail preset acceptance or its acceptance is unknown; forced copying blocks.

- Let transcode profiles control stream copying directly and remove the global
  preparation mode. Keep queued/running execution snapshots and completed copies
  valid after configuration changes. Custom profile files now require v2.
- Allow manual preparation when predicted browser support is unknown; validate
  actual output before publication and negotiate playback against the finished copy.

- Standardize typography, icons, action feedback and inventory layouts across the
  Web interface. Improve empty states and recovery in library, subscription,
  prepared-media and review views.
- Manage installer-generated deployments with native Docker Compose or systemd and
  Podman commands. Generated Compose files contain only selected services; use the
  latest installer to reconfigure older deployments and adopt the new layout.

### Fixed

- Preserve interface state during refreshes and make loading and operation errors
  actionable across settings, tracking, playback, subtitles and other views.
- Show tracking completion errors with retry controls where they occur.

## 1.5.0

### Added

- Manage prepared copies under Files with filename/path search, availability filters,
  sorting, pagination, storage usage, playback and original-file location links.
- Delete individual or selected prepared copies with a space estimate, in-use
  protection, partial-failure reporting and retry. Preserve originals, viewing
  history and retryable metadata when a filesystem deletion fails.
- Browse all manual and automatic subscriptions on a dedicated Subscriptions page with
  search, management and attention filters, status, last check and per-work
  include/exclude controls.
- Add a [custom transcode profiles guide](https://github.com/qw0er/Anishelf/blob/main/docs/guide/transcode-profiles.md)
  covering profile structure, codec and quality options, and selection.

### Changed

- Show every active preparation task in the monitor and load inactive history in
  batches of ten. Reflect the active task in the file preparation action and allow
  cancelling it there.
- Group media-link actions in a submenu and compact the player action bar on narrow
  screens. Size the player from the source video's aspect ratio, reducing width
  rather than cropping the frame when viewport height is limiting.
- Save single-value settings immediately and report success or failure with a toast.
  Keep explicit Save actions for forms that submit several values together.
- Improve matching between AniList and Bangumi titles when a work's names differ
  between sources, including title variants, season and part scope, and missing or
  conflicting dates and episode counts. Ambiguous candidates remain unmatched.

### Fixed

- Replace a stale preparation task when retrying after its preparation profile
  changed, instead of rejecting the retry while the matching task still exists.

## 1.4.3

### Added

- Reuse saved installation choices when reconfiguring a deployment; explicitly
  supplied flags still override them.
- Add start, stop and update actions to the generated management helper. Updates pull
  selected images before replacing running services, retain the configured image tag
  and preserve volumes and media.

### Changed

- Shorten broadcast-plan status labels.

## 1.4.2

### Added

- Save a global title display preference in Settings: Chinese, original, English or
  romaji. Pages use the preferred available title and fall back to the original
  or another available title without changing matching evidence.
- Open the changelog in Settings, including the installed Web version and earlier
  releases. The changelog is bundled with the Web build for offline use.
- Search torrents with prepared romaji, English, original and Chinese titles instead of
  the first four arbitrary aliases. Chinese titles now participate when available.
- Collect additional English, romaji and Bangumi infobox aliases, and use conservatively
  verified names from the other metadata source as matching evidence without changing
  work identity, primary titles or episode mappings.

### Changed

- Isolate AniList and Bangumi metadata sources. Each work belongs to one source,
  automatic identification uses the selected default source, and existing cross-source
  groups are split while retaining the primary identity and local confirmations.
- Choose the default metadata source in Settings.
- Show qBittorrent and Jackett connection status below their settings section titles.
- Show only the primary title and source in work headers; alternative titles remain
  internal search evidence.

### Fixed

- Resolve poster titles through the same Metadata cache for local and Tracking-only
  works. Visible works missing the preferred title trigger bounded background name
  enrichment and update automatically without opening their detail page.
- Verify cross-source names using shared explicit original, English or romaji titles,
  including sources whose original-title languages differ; retain premiere-date,
  format, episode-count and unique-match checks.
- Merge results from all selected search keywords before assessment, so a matching
  keyword no longer stops collection.
- Refresh cached pages after a deployment and check for an updated service worker on
  load and when returning to the page.

## 1.4.1

### Added

- Re-identify an individual pending resource or all pending resources from Review.
  Directory-wide identification refreshes suggestions while preserving confirmed and
  rejected decisions; the bulk action runs in the background and reports outcomes.
- Add a compatibility-first acquisition profile that prefers H.264 and VP9 releases.

### Changed

- Prioritize announced upcoming broadcasts on work details, highlight the next
  broadcast and collapse aired history.
- Accept 10-bit SDR H.264 and VP9 video in the automatic preparation Web preset.

### Fixed

- Improve metadata title matching using the same filename parser used for resources.
- Exclude unavailable resources from pending Review while preserving their history.

## 1.4.0

### Added

- Automatically prepare browser-compatible media in the background using configurable
  presets and filters. Monitor preparation tasks and reuse completed files. See the
  [automatic preparation guide](https://github.com/qw0er/Anishelf/blob/main/docs/guide/automatic-preparation.md).
- Download individual missing episodes without creating a subscription. Follow search,
  download and import progress from the episode row and retry failed requests.
- Configure the backend log level with the installer `--log-level` option.

### Changed

- Show aired episodes on anime detail pages, keeping playable local episodes visible.
  Episode rows now show compact download progress and provide scoped task details.
- Show all works by default in the library.
- Add a separate Jackett WebUI settings section and move search diagnostics into a
  test dialog beside resource sites.

### Fixed

- Align connection controls with their endpoint and hide empty Jackett action menus.
- Request sudo when the installer needs access to the Docker socket.
- Improve the preparation monitor layout on narrow screens.

## 1.3.1

### Added

- Treat AniList Rewatching as active viewing in the library and Watching automation.
  Switching between Watching and Rewatching preserves automatic subscription settings
  and reuses available local episodes.
- Add a [cross-platform external player guide](https://github.com/qw0er/Anishelf/blob/main/docs/guide/external-players.md).

### Changed

- Replace the interactive Bash installer with a non-interactive Python CLI. The new
  installer requires Python 3.9 or later and uses command-line options for installation,
  reconfiguration and removal. See the [deployment guide](https://github.com/qw0er/Anishelf/blob/main/docs/guide/deployment.md)
  for updated commands.
- Remove the unsupported mpv external-player preset. A custom integration can still
  be configured when a suitable URL handler is available.

### Fixed

- Fix Podman Quadlet volume rendering for host paths.
- Fix the Outplayer preset URL and the link to external player settings.

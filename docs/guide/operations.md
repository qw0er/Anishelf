# Configuration and Operations

[Deploy, maintain, update or uninstall](deployment.md) · [First use](README.md#first-use)

## Deployment configuration

| Configuration | Where | Takes effect |
| --- | --- | --- |
| Container images, ports, mounts | Compose `.env`/YAML or installed Quadlet units | Recreate containers / reload and restart Quadlet |
| Backend startup options | Environment variables below | Backend restart |
| Media roots, preparation mode/cache, subscription defaults | Anishelf Settings | On save; active tasks retain their initial limits |
| Custom acquisition and transcode profiles | Settings YAML editor or YAML in the app data directory | Save and apply in Settings, or restart Backend after an external edit |

Containers use `/var/lib/anishelf` for state and `/data/media` for initial media. Source
installations default to the OS user data directory. On Linux, a systemd service
in `system.slice` defaults to `/var/lib/anishelf` instead; user services retain
the user directory. The service account must have access to its directories.
Set `ANISHELF_DATA_DIR` to keep an existing location, especially when upgrading
an existing system service. Paths must be absolute. Existing `settings.json` takes
precedence over initializers; malformed settings block startup without replacement.
External edits to `settings.json` also require a Backend restart; Settings saves
continue to update disk and memory immediately. There is no configuration file
watcher.

When upgrading a container deployment that mounted `anishelf-app` at `/data/app`,
update the mount to `/var/lib/anishelf` and any explicit `ANISHELF_DATA_DIR` to the
same path before starting the new image. Keep the existing volume: changing its
mount point does not move or erase its contents. Alternatively, retain the old
mount and explicitly set `ANISHELF_DATA_DIR=/data/app`. Apply both settings together
when recreating the backend so it does not start against an empty directory.

### Environment variables

Compose's host `ANISHELF_PORT` controls Web publication; Backend's environment
variable of the same name controls its own listener. Use the canonical deployment
templates for container wiring.

| Variable | Backend default | Purpose |
| --- | --- | --- |
| `ANISHELF_HOST` / `ANISHELF_PORT` | `127.0.0.1` / `3000` | Listener; image uses `0.0.0.0` |
| `ANISHELF_PUBLIC_ORIGIN` | Unset | Optional fixed external HTTP(S) address; standard HTTPS proxy mode; passed to both Web and Backend |
| `ANISHELF_ALLOWED_HOSTS` | Unset | Optional Backend exact hostname/IP allowlist, comma-separated, without ports or wildcards; blank accepts any valid Host |
| `ANISHELF_WEB_TRUSTED_PROXIES` | `127.0.0.1/32 ::1/128` | Advanced automatic/multi-origin HTTPS or original client IP: Web external proxy IPs/CIDRs, space-separated; use the source address seen by Web |
| `ANISHELF_TRUSTED_PROXIES` | `loopback` | Trusted proxy IPs/CIDRs; packaged containers also trust `uniquelocal` |
| `ANISHELF_CACHE_DIR` | OS user cache directory or `/var/cache/anishelf` for containers and Linux system services | Dedicated disposable cache directory. Stop Backend before clearing it. |
| `ANISHELF_DATA_DIR` | OS user data directory; `/var/lib/anishelf` for a Linux systemd system service in `system.slice` | Persistent app state |
| `ANISHELF_INITIAL_RESOURCE_ROOTS` | Unset | Up to 64 media paths separated by the host path delimiter. Initializes missing settings only. |
| `ANISHELF_JIKAN_BASE_URL` | `https://api.jikan.moe/v4` | Optional Jikan v4 endpoint for MyAnimeList metadata |
| `ANISHELF_QBITTORRENT_API_URL` | Unset | API form hint; does not save credentials or connect |
| `ANISHELF_BUNDLED_QBITTORRENT_CONNECTION_FILE` | Unset | Initial deployment credentials; manual connection/disconnect takes precedence |
| `ANISHELF_BUNDLED_JACKETT_CONFIG_FILE` | Unset | Read-only native Jackett config for bundled connection import |
| `ANISHELF_LOG_LEVEL` | `info` | `trace`, `debug`, `info`, `warn`, `error`, `fatal`, `silent` |
| `ANISHELF_LOG_DESTINATION` | `stdout` | `stdout`, `file`, `both` |
| `ANISHELF_LOG_PATH` | OS user log directory + `anishelf.log`; `/var/log/anishelf/anishelf.log` for a Linux systemd system service in `system.slice` | Absolute override for file/both output |
| `ANISHELF_LOG_MAX_SIZE_BYTES` | `10485760` | File rotation size (10 MiB) |
| `ANISHELF_LOG_MAX_FILES` | `7` | Retained archives, excluding the active file |
| `ANISHELF_LOG_ROTATE_INTERVAL` | `1d` | `1h` or `1d` |
| `ANISHELF_FFMPEG_PATH` / `ANISHELF_FFPROBE_PATH` | Executables from PATH | Optional absolute executable paths |
| `ANISHELF_FRONTEND_DIR` | Unset | Enable Backend Web hosting from an absolute directory containing a prebuilt `index.html` |
| `NODE_ENV` | Unset | `development` enables local Vite Origin exceptions |

System service detection requires systemd's `INVOCATION_ID` and an accessible
`/proc/self/cgroup` entry under `system.slice`, outside `user.slice`. Services in
custom slices or restricted cgroup namespaces should set the paths explicitly.
File logging remains disabled by default. Invalid startup options fail with a terminal diagnostic. Log path/rotation options
require file/both output. Legacy TOML is no longer read: unset `ANISHELF_CONFIG`,
keep its former data directory through `ANISHELF_DATA_DIR`, and translate listener/log
options to environment variables.

## Resource settings and startup

In **Settings**, add absolute paths visible **inside Backend**, then save directories.
Container mounts and Settings must refer to the same files.

| Action / condition | Result |
| --- | --- |
| Save roots | Validate, persist and scan automatically |
| Empty list | Setup mode; no scan |
| Duplicate, nested or symlink-aliased roots | Rejected, as is overlap with app data |
| Add a container media root | Mount it read-write for Move/Delete, then add its container path in Settings |
| Root unavailable | Preserve its previous index; healthy roots still update |
| Remove a root | Hide its resources; preserve associations/history and original files |
| Files missing after mount/network changes | Check access and run a manual scan to reconcile |

Startup `ANISHELF_INITIAL_RESOURCE_ROOTS` only seeds missing settings. Separate
paths with a colon on Linux and macOS (`/media/anime:/media/movies`) or a
semicolon on Windows (`C:\Anime;D:\Movies`). Use Settings for later edits.
Direct settings-file edits require a restart. Network filesystems need
deployment-specific watcher checks. See
[monitoring architecture](../development/architecture.md#resource-directory-isolation).

On Windows, external file changes are discovered by a scheduled refresh every
60 minutes. Startup scans, manual scans, and imports apply through their usual
paths. Linux and macOS use filesystem events. On Windows, logs include
`library.refresh_scheduled` when refresh is enabled and
`library.refresh_degraded` or `library.refresh_recovered` when a directory's
refresh status changes.

## Preparation profiles

Choose a built-in or [custom v2 transcode profile](transcode-profiles.md) under
Settings → Playback. The profile owns stream copying, encoding parameters and
filters; there is no global compatibility/fast mode. Streams matching the target
codec and explicitly configured output constraints can be copied independently of
container and profile constraints. Built-ins disable browser-based copying, but still reuse
matching streams. Encoding parameters apply only to streams that need encoding.
Choose **Save and apply** in the YAML editor to activate changes immediately.
Invalid custom files report a startup issue and fall back to built-ins.

Playable originals use direct playback. New requests use the active profile;
queued/running tasks retain their execution snapshot, and completed copies remain
available. Browser playback checks actual output descriptions. Preparation uses available
disk space and reserves 1 GiB for other writes. Manage existing copies on the
Prepared copies page. Audio selection and playback-version selection remain
independent of the default encoding profile.

## Subscription settings

| Setting | Behavior |
| --- | --- |
| Source refresh interval | RSS and Jackett normally refresh every 30 minutes. Jackett subscriptions with aired gaps and older search results still to scan continue every 15 minutes. A complete miss on a newly aired episode can trigger one follow-up 30 minutes after airing. Use **Check now** in a subscription's actions to request an immediate check. |
| Failed-source retries | Follow source backoff and rate limits |
| Default selection profile | Global choice with optional per-subscription override |
| Watching creation | Optional, default off; creates ordinary subscriptions |

Use [Jackett setup](jackett-setup.md), [subscription controls](watching-automation.md)
and [selection profiles](acquisition-profiles.md) for these workflows.

## Operational log levels

| Level | Use |
| --- | --- |
| `info` | Startup, login/account lifecycle, saved settings, scans and task completion |
| `warn` / `error` | Authorization, storage, provider, tool and task failures |
| `debug` | Workflow decisions, cache reuse and media-tool lifecycle |
| `trace` | Requests, polling, progress and Range delivery |

Read container logs with the [maintenance commands](deployment.md#maintenance).
For persistent file logs, set `ANISHELF_LOG_DESTINATION=both` and
`ANISHELF_LOG_PATH=/var/lib/anishelf/anishelf.log`. Default rotation is daily or at 10 MiB,
with seven archives. File-output failures emit stderr diagnostics.

Use request IDs and event names to correlate failures. Do not share initial-password
log lines, credentials, session cookies or CSRF tokens in reports.

## Database migrations and backups

Startup migrates `<dataDir>/anishelf.sqlite`. A failure preserves data and blocks
startup. Stop Backend and back up the complete app data before upgrading; include
optional service state for a full-stack backup. Copy SQLite WAL files too; protect
credentials and ownership.

[Deployment storage/recovery](deployment.md#backup-and-recovery) lists volumes
and password reset commands. Restore matching app/database versions for rollback;
reverting an image alone does not undo migrations.

### Disposable cache and SQLite maintenance

Stop Backend before clearing `ANISHELF_CACHE_DIR`. Startup logs report the resolved
`cacheDir` and `dataDir`. The next startup recreates the cache database and the
application rebuilds artwork and inspection results on demand. Include
`<dataDir>/prepared-media/` in backups that should retain prepared copies.
For rollback, restore the matching app data backup together with the older executable.

New main databases use SQLite incremental auto-vacuum. For an existing main
database that reports `PRAGMA auto_vacuum = 0`, schedule an offline maintenance
window and back up the app data first. Confirm enough free space for the rebuild,
then run `PRAGMA auto_vacuum = INCREMENTAL; VACUUM;` on `anishelf.sqlite` using
the SQLite CLI. Verify that `PRAGMA auto_vacuum` now reports `2` before restarting.

## Troubleshooting

| Symptom | Next step |
| --- | --- |
| Startup fails | Read Backend diagnostic; check data permissions, migrations and executable paths |
| Login fails behind HTTPS | Standard mode: match `PUBLIC_ORIGIN` in Web/Backend; automatic mode: verify Web external proxy trust; Backend must trust the private Web hop |
| Access address rejected | Check explicit `ANISHELF_ALLOWED_HOSTS`; domains/IPs work automatically when unset; `http.host_rejected` identifies this check |
| Request origin rejected | Match the browser address and trusted protocol; inspect proxy configuration and `http.origin_rejected` |
| Forgotten Anishelf password | Use [password recovery](deployment.md#maintenance), then restart Backend |
| Files absent | Check mounted paths, Settings roots, access and scan state |
| Acquisition stalled | Open work Activity and Diagnostics for selected files, verified coverage and failure reasons. Use the [recovery table](watching-automation.md#recovery-and-upgrade). |
| Jackett lists sites but finds no releases | Run title-search diagnostics; connection/capability checks alone do not prove results |
| Download complete but unavailable | Check shared destination mapping and import/Review outcome |
| Playback fails | Check actual browser/codecs and preparation output; discovery does not establish playability |

## Move and delete originals

Files menus offer Move and Delete for media files and folders. Move keeps the name
and uses an existing destination on the same filesystem (including another root).
Delete permanently removes every descendant, including unlisted non-media files;
there is no recycle bin. Select the destination and confirm Move, or confirm Delete
in its dialog; there is no preview step. History, Catalog
records, settings and prepared media are retained. Moved paths are identified again;
manual associations are not automatically transferred to a new source identity.

Stop active downloading/seeding in qBittorrent before changing its files. These
commands do not pause or remove remote tasks, and active clients may recreate files.
Hard links, snapshots or open file handles can retain disk space after deletion. If an operation or reconciliation fails, refresh Files and run
a manual scan; inspect `resources.command_*` logs. A partial deletion can leave a
remaining subtree at its original location.

Backend needs directory write/search permissions. Read-only mounts remain usable
for browsing/playback but reject mutation commands. Move/Delete uses Node filesystem APIs and requires no external filesystem tools.
An existing move destination is rejected before the operation. Avoid concurrent
changes to the same paths from other applications during these commands.

## Playback and preparation

`libmedia-react-player` handles playback and subtitle selection. It reads embedded
ASS/SSA tracks and their attached fonts from the selected file and renders them
with JASSUB. Preparation is manual.
See [manual preparation](manual-preparation.md). The default Matroska profile preserves
subtitles, fonts and chapters.

## MyAnimeList

MyAnimeList metadata uses the unofficial Jikan v4 service. Searches and work IDs
go to the configured Jikan endpoint. Local tracking works without an account.
Public results can lag behind MAL and do not predict precise airing times.

For cloud tracking, select MyAnimeList in tracking settings. Register a personal
[MyAnimeList application](https://myanimelist.net/apiconfig) of type **other**.
Use the exact App Redirect URL shown in settings and enter the issued Client ID
in Anishelf. Authorize in the browser and confirm any account switch. No client
secret is needed. Anishelf sends the authorization grant to the connected
Anishelf backend, which exchanges it directly with MAL and stores the client ID
and tokens in its private tracking credential directory. Use a trusted backend
and HTTPS for remote access. Protect backups and exclude callback query strings
from reverse proxy access logs.

- Web uses `/mal-callback.html` on the current HTTPS origin or localhost.
  Keep the settings tab open in the same browser profile.
- Desktop listens on `http://127.0.0.1:38471/mal-callback.html` during authorization.
- For non-loopback HTTP or browsers without BroadcastChannel, Web defaults to
  [manual return via GitHub Pages](https://qw0er.github.io/Anishelf/mal-callback.html).
  GitHub receives the authorization code and may log the request. Copy the
  result back to the original settings tab. HTTP does not protect the grant
  in transit to your server. Prefer HTTPS.
- In **Advanced settings**, select manual return for a different browser or
  an unavailable Desktop port. Update the registered URL before authorizing.
  To use a custom URL, select **Custom redirect URL** and host the two files `mal-callback.html`
  and `mal-callback.js` from the Web build together on a trusted HTTPS origin.
  Enter the same page URL in MAL and Anishelf, then paste the returned result
  into settings within five minutes. Never share this result.

Anishelf renews expiring tokens on access. Reconnect after a revoked or expired
grant. Disconnecting removes local credentials. Revoke access on MAL separately.

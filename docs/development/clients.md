# Desktop and Mobile Client Design

This document describes the implemented desktop host and proposed mobile and
future playback work in [Desktop and Other Clients](../requirements.md#27-desktop-and-other-clients).
It is not a committed release schedule. A TV application is out of scope.

## Shared application available today

Use [the Web entry](../../apps/web/src/main.tsx) as the reference host. It calls
`initializeClient` with a server connection, build information, changelog,
`ClientPlatform` implementation and navigation callbacks. Once initialization
completes, the host passes its sign-in page to
`createClientRoutes({ loginElement })` and mounts `ClientApp` with the resulting
routes. Hosts can compose their sign-in pages with the shared `SignInPanel` and
`PasswordSignInForm`. Import `@anishelf/client-ui/styles.css` through
the host's build pipeline. The public entry and stylesheet are the supported
imports for application hosts.

Supply a `ClientAuthentication` from `@anishelf/client-core/authentication`
alongside the connection. Its `signIn`, `getSession` and `signOut` methods
drive the shared password form, route guard, foreground session checks and logout.
The session result exposes authentication status without credentials. The
optional `changePassword` method controls whether the settings page offers
password changes. Web uses `createCookieConnection` to supply both the
connection and this adapter. A device host can implement the same interface
through its own authentication bridge.

There is one active client runtime per renderer. Dispose it before initializing
another connection and recreate the router with the new runtime. Disposal
cancels requests and playback and clears the session and query cache. The host
owns the authentication transition. Web keeps same-origin cookies and CSRF,
and reloads the page on login, logout or session loss. The desktop host provides
its own authentication adapter and authenticated transport.

Implement clipboard access, downloads, external links, preference storage and
lifecycle events at the host boundary. React DOM layout and libmedia-react-player
remain in the shared renderer. The Web host also owns service worker
registration and browser build configuration.

## Device session API

Use a native HTTP transport with HTTPS for remote requests. Local clients can
connect directly using HTTP at `127.0.0.1`, `localhost` or `[::1]`. Send only
the device credential on authenticated requests. Web uses its same-origin
proxy for cookie login and CSRF.
The server applies the same login limits across both entry points.

| Method and path | Behavior |
| --- | --- |
| `POST /api/auth/device-sessions` | Send `{ name, password }`. Returns `201` with the bearer token and device metadata. |
| `GET /api/auth/device-sessions/current` | Return the authenticated device's metadata. |
| `DELETE /api/auth/device-sessions/current` | Revoke the calling device. |
| `PUT /api/auth/password` | Send `{ currentPassword, password }` with an authenticated session. Revokes all sessions and media links. Browser callers must supply CSRF. |

Send `Authorization: Bearer <token>` on device API requests. A token lasts 30
days and is bound to the current server password. Changing or resetting the
password invalidates all device sessions. Store the token per server in the
host's credential storage. On expiry or revocation, discard it and sign in
again. Never put it in a URL or a log.

Bearer authentication also works for protected media requests and byte ranges.
Both authenticated browser and device sessions can issue an expiring link to
original media. External players can use that link without a device token.

## Responsibilities

| Component | Proposed responsibility |
| --- | --- |
| Server | Existing Fastify business services, media access, library, acquisition and playback/history APIs |
| Shared Web UI | Library, detail, search, history and settings, adapted for desktop and touch layouts |
| Desktop | Electron application with a bundled backend or an external server connection |
| Mobile | Remote-server client; no bundled server required |
| Player adapter | Translate common playback commands and events to the active Web or native player |

Keep host-specific APIs behind interfaces so React pages and server contracts do not
rely directly on a particular desktop or mobile framework. Player adapters should
cover media selection, play/pause, seeking, tracks, subtitles, position, completion
and errors, while exposing unsupported capabilities explicitly. Existing APIs and
browser-oriented playback assumptions need review before they can support native
clients; this document does not assume those interfaces already exist.

## Desktop

The [desktop workspace guide](../../apps/desktop/README.md) describes how to run
the shared interface in Electron and connect it to a server.

The desktop client uses Electron with the shared React UI and player, including
track and subtitle selection, resume and progress reporting. It starts a bundled
backend by default and can instead connect to a separately running server over
HTTPS or loopback HTTP. The [desktop guide](../../apps/desktop/README.md) covers
platform integration and packaging. The Linux Electron suite covers playback,
offline cache and window workflows. See [C07](../implemented-requirements.md#desktop-application-and-web-fullscreen-c07-c16)
for the delivered desktop scope.

## Mobile

The preferred starting point is Capacitor with the React UI in a WebView, connecting
to a remote server. Begin by validating the existing Web player on real Android and
iOS devices. For native playback, use a platform bridge and a separate full-screen
player view. Evaluate Android Media3/ExoPlayer and iOS AVPlayer first; evaluate
LibVLC and MobileVLCKit if real media tests show insufficient compatibility.
Existing player plugins should be assessed against the required events, track and
subtitle behavior, maintenance and licensing before adoption. Picture-in-picture,
background playback and offline viewing remain optional later work.

On iOS home-screen standalone PWAs, WebKit caches the native status bar appearance
at launch and does not reliably repaint the status bar when the system light or
dark appearance changes while the app is running (force-closing and reopening the
PWA picks up the new system appearance). Anishelf intentionally uses standard
in-place `meta[name="theme-color"]` updates without iOS-specific meta-replacement
workarounds or `black-translucent` status bar overrides.

## Playback and server integration

Clients should report or otherwise establish actual player capabilities and prefer
original media when feasible. Where a compatible prepared version exists, offer it
when needed; remuxing or conversion should preserve streams where possible. Network
limits, runtime failures and unsupported subtitles can change the appropriate choice.
Do not assume every native player can decode a particular codec, render styled ASS
subtitles or use every server preparation path. More granular conversion and
network-aware selection require separate design and implementation; current
full-file preparation does not imply adaptive streaming or playback during conversion.

Design authenticated media and subtitle access for native players explicitly:
WebView cookies cannot be assumed to transfer to a native engine. Preserve access
control, HTTPS, range requests, source identity and expiry across player requests;
avoid exposing credentials in player arguments or logs. Define lifecycle and error
handling for cancellation, expired authentication, player exit and server changes.
Log useful lifecycle and failure events without media URLs, tokens or other secrets.

Progress events must use shared playback semantics, including resume, end and
track changes. Web and desktop share server progress with session and sequence
checks for duplicates and stale writes
([W06 and C05](../implemented-requirements.md#shared-playback-history-and-resume-w06-c05)).
Dedicated mobile clients need to use the same protocol. External player
integrations require progress reporting before they can participate. Refresh
the UI after native playback and keep unconfirmed positions distinct from
server-saved positions.

## Proposed stages and validation

1. Deliver mobile remote connection and Web playback; validate touch layouts,
   authentication, lifecycle and real media on Android and iOS.
2. Add mobile native playback after validating
   authentication, range requests, subtitle and audio tracks, seeking, errors,
   background transitions and progress reporting with representative media.
3. Validate cross-client conflict handling and continuation with the dedicated
   mobile clients, then consider optional mobile system integration and offline
   viewing.

The ordering is a proposal rather than a release commitment. Test original and
prepared media, MKV, multiple audio tracks, external and embedded subtitles, styled
ASS fonts, network interruption and authentication expiry on actual devices. Record
observed limitations per platform and player; successful Web playback does not prove
native playback compatibility.

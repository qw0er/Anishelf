# Anishelf Design System

This document owns design principles and the reasoning behind interface decisions.
[Requirements](../requirements.md) owns product behavior and scope;
[Architecture](architecture.md#frontend-and-desktop-ownership) owns data and module boundaries;
[History](../history.md) records delivered iterations. This document defines semantic
roles, usage rules and baseline visual scales. Component APIs, library wiring and
exact responsive layout values belong in implementation.

## UI principles

- **Content first.** Let artwork, titles and playable episodes lead. Use clear
  alignment, restrained decoration and enough space to understand related content.
- **One clear next action.** Make primary actions apparent. Disclose secondary
  commands and diagnostics when relevant without hiding consequential information.
- **Consistent meaning.** Give equivalent states, actions and fields consistent
  meaning across the application, while allowing each task an appropriate density.
- **Continuity.** Background work must preserve usable content, input, focus,
  navigation context and playback. Feedback must preserve the page structure and
  control positions, avoiding abrupt layout changes as messages appear or disappear.

## Visual and interaction conventions

Establish a readable hierarchy between page identity, content, actions and supporting
information. Group related controls closely and separate unrelated tasks. Use space
purposefully; avoid decorative metrics, repeated headings and unnecessary containers.

Keep visual foundations consistent across pages. Use neutral surfaces and restrained
emphasis so artwork and actionable feedback remain prominent. Support both light and
dark themes. Communicate state through text or recognizable shapes as well as color.

Prefer shared UI primitives and their paired subcomponents from
`packages/client-ui/src/shared/components/ui/` (for example `NativeSelect` with
`NativeSelectOption`, `Field` with `FieldLabel`/`FieldDescription`, `Button`,
and `Dialog`) over raw HTML controls or one-off styled elements so theme tokens,
dark-mode rendering, focus rings and accessibility remain consistent across pages.

Use concise action verbs and make consequences understandable before activation.
Secondary actions may become more compact when space is limited, but must remain
identifiable and accessible. Show activity at its initiating action without redundant
feedback or layout shifts.

Keep button labels and compact status text short enough to scan at a glance. Avoid
repeating the surrounding context, management mode or full explanations in every row.
Use a brief action verb or state label; put detailed causes, timing and consequences
in the associated details or help. Preserve meaningful distinctions between states
and keep actionable failures discoverable. Do not rely on truncation to make verbose
copy fit, and account for longer translations when reviewing labels.

### Typography and text roles

Choose typography by information role, not by individual page. Shared styles own
the scale; equivalent roles must use the same size, weight and color treatment.
The following values are project design baselines, not accessibility requirements.
Implement font sizes in relative units and preserve browser text scaling.

| Role | Baseline size / line height | Weight | Use |
| --- | --- | --- | --- |
| Page title | 24 / 32 px | 600 | Management page identity |
| Work title | 24–36 px / 1.25 | 600 | Artwork-led work details; responsive sizing |
| Section title | 16 / 24 px | 600 | Task panels, settings groups and inventory sections |
| List primary text | 14 / 20 px | 500 | Filenames and work names in management rows |
| Interface body | 14 / 20 px | 400 | Menus, fields and ordinary list content |
| Reading body | 16 / 26 px | 400 | Synopses and extended explanations |
| Supporting text | 14 / 20 px | 400 | Field descriptions and failure reasons |
| Compact metadata | 12 / 16 px | 400 | Short timestamps, sizes, counts and states |
| Control label | 14 / 20 px | 500 | Buttons and field labels |

Use one section-title treatment throughout management pages. A larger section title
may distinguish major sections on artwork-led detail pages, but must not become an
alternative chosen arbitrarily for ordinary panels. Keep HTML heading levels tied
to document structure independently of visual size.

Use normal foreground text for primary content, a shared secondary foreground for
supporting information, and semantic colors for feedback. Do not create hierarchy
by repeatedly reducing font size or opacity. Compact metadata must not carry primary
actions, essential instructions or failure explanations. Use normal letter spacing
for Chinese body text and comfortable line heights for multiline content.

Allow filenames and paths to wrap where useful. When a title is visually shortened,
provide an accessible way to inspect its complete value, including on touch devices.
Do not truncate essential recovery instructions or action labels.

### Interface language

Use a stable vocabulary across pages and translations. Distinguish deleting a file,
removing a configured directory and cancelling a subscription; these actions have
different consequences and must not share an ambiguous generic label.

| Copy role | Rule | Examples |
| --- | --- | --- |
| Name | Use a concise noun or noun phrase | Download directory, Prepared copies |
| Action | Use a verb, adding an object when needed | Refresh, Add directory, Retry download |
| State | Report a short factual condition | Waiting, Preparing, Failed |
| Explanation | Describe the cause, consequence or next step | This file is playing and cannot be deleted yet. |

Omit an action's object only when the surrounding context makes it unambiguous.
Keep distinctions such as Refresh metadata and Re-identify when they explain what
will happen. Show consequential information beside the affected content or in the
confirmation flow; tooltips must not be its only presentation. Keep terminology
consistent without forcing all languages into identical sentence structures.

### Icon roles and action presentation

Use the shared Lucide icon family with consistent stroke treatment. Select icons by
meaning and reuse that mapping across pages. Standardize icon sizing to four explicit
tiers owned by shared components rather than arbitrary per-page pixel values:

| Tier | Size | Use |
| --- | --- | --- |
| Compact control | 14 px (`size-3.5`) | Small (`sm`, `h-8`) buttons and compact inline pills |
| Standard control | 16 px (`size-4`) | Default (`h-9`) and icon (`icon`) buttons, menu items, search fields, and row icon wells |
| Primary navigation | 20 px (`size-5`) | Sidebar, medium rail, and mobile bottom tab bar destinations |
| Empty-state illustration | 24 px (`size-6`) | Centered empty-state containers and onboarding anchors |

Exceptions belong strictly to micro inline glyphs (such as 12 px poster overlay badges
or removable filter chips) or distinct playback chrome, rather than ad-hoc 13 / 15 / 17 / 19 px
overrides. Shared `Button` and `ActionButton` primitives own default SVG sizing so
callers do not pass one-off sizes.

Keep common action mappings and glyph treatments stable: `RefreshCw` for refresh,
`Search` for search, solid filled `Play` (`fill-current`) for all playback triggers,
`Trash2` for deletion, and `Ellipsis` / `MoreHorizontal` for overflow menus. Related
but different operations must retain explicit labels when the icon alone is ambiguous.

Add icons when they improve recognition or scanning. Do not decorate every heading,
metadata value, form submit button, or explanation. Plain state text is sufficient when
an additional icon or colored badge would not help users understand or act.

| Presentation | Use when | Examples |
| --- | --- | --- |
| Text only | Form commits, modal footer actions, and clear standalone verbs where a generic icon (such as a floppy disk) adds noise; show a leading spinner only while busy | Save, Cancel, Close, Apply, Confirm, Clear filters, Change password |
| Icon and text | Frequent media actions, creation/discovery actions, and domain-specific operations where a recognizable icon speeds scanning | Play, Resume, Scan library, Add directory, Download, Retry, Re-identify |
| Icon only | Familiar, unambiguous utilities in compact toolbars or rows (always paired with `aria-label` and `Tooltip`) | Refresh, Close (`X`), More actions (`…`), Reorder arrows, Compact back circle |

Keep visible labels for primary actions and unfamiliar domain operations such as
Re-identify and Prepare copy. Only collapse text labels to icon-only on compact widths
(`< 640px`) when the icon is universally recognizable in context (such as `Filters`,
`Sort`, `Play`/`Resume` in list rows, or `Quick reject` beside a labeled primary button).
Never convert domain-specific `ActionButton` commands or touch navigation bars into
unlabeled icons.

Icon-only controls need an accessible name and a tooltip available on hover and
keyboard focus. Touch users must still be able to identify the action through its
context or an accessible labeled alternative. Hide decorative icons from assistive
technology when adjacent text already names the action.

Size the interaction target independently of the glyph. A 16 px icon normally sits
inside a 36 px control; prefer targets of at least 44 px for touch interaction.
Preserve sufficient spacing and visible keyboard focus in compact toolbars.

### Action emphasis and busy feedback

Use a strict four-tier action prominence ladder so every screen passes the one-second visual hierarchy check—the strongest visual weight must belong strictly to the user's primary task, never to background maintenance:

| Tier | Presentation | Permitted uses | Forbidden uses |
| --- | --- | --- | --- |
| Primary (`default`) | Solid `--primary` accent fill | At most one focal action per screen: Work Detail Hero playback/resume, Review Inspector final association confirmation, Sign in, modal commit, or a multi-field Settings form with unsaved edits | Background maintenance (`Scan library`, `Refresh`, `Re-identify all`), repeated list-row actions, or passive browse headers |
| Row primary (`accent-soft`, `danger-soft`, or `tonal`) | Soft accent tint, soft danger tint for inline recovery, or elevated neutral fill | The main action inside multi-item lists and queues so actionable items stand out without flooding the screen: Library poster quick-play, Detail "Next up" episode row, History unfinished `Resume`, Review Queue pending `Inspect`, failed Subscription inline `Retry`, Files video `Play`, Offline Cache ready `Play` | Secondary overflow or routine passive metadata |
| Secondary utility (`outline`) | Neutral surface with subtle border | Occasional toolbar and optional controls: `Scan library`, `Re-identify all`, `Filters`, `Sort`, `Configure`, `Select`, `Download`, completed-history `Rewatch`, untouched `Save` | Competing visually with the page's primary action |
| Quiet / overflow (`ghost`) | Transparent until hover | Low-frequency utilities and contextual controls: `Back`, `More` menus, `Refresh`, healthy Subscription `Activity`, post-video `Tracks`, `Cancel` | Hiding a screen's main actionable task |

Keep destructive actions explicit in menus and confirmations without making every inventory row visually alarming (avoid inline red delete icons on every routine list row; reserve destructive styling for active batch confirmation bars, explicit remove menus, or failed-item recovery).

Use the same busy behavior for equivalent actions. Ordinary asynchronous buttons show a spinner in the icon position while retaining their label and width. Refresh controls rotate the refresh icon consistently. Respect reduced-motion preferences, expose busy state accessibly, and prevent conflicting or duplicate activation. Do not rely on animation alone to communicate ongoing work.

### Surface hierarchy and neutral color discipline

Follow a **90 / 8 / 2 neutral-first color discipline** (synthesizing Apple HIG neutral grays, Material Design 3 tonal surface elevation, and mature media/productivity tools): roughly 90% of the interface stays pure neutral grayscale, 8% uses subtle neutral fills for active navigation, chips, inputs, and icon wells, and 2% deploys a single restrained accent (`#0071E3` in light mode, `#0A84FF` in dark mode) strictly for primary focal actions, active mobile tab / desktop icon tint, thin active progress tracks, enabled switches, and focus indicators.

| Surface role | Light | Dark | Purpose |
| --- | --- | --- | --- |
| Page canvas (`--background`) | `#F5F5F7` | `#0E0E10` | Pure neutral page backdrop providing clean lift beneath grouped task panels |
| Navigation chrome (`--surface-chrome`) | `#EFEFF2` | `#141416` | Desktop sidebar, tablet navigation rail, frosted mobile top/bottom bars |
| Recessed supporting well (`--surface-container-low`) | `#F7F7F9` | `#17171A` | Secondary inspector panes, grouped status docks, embedded previews |
| Task panel (`--card`) | `#FFFFFF` | `#1C1C1F` | Primary task panels, grouped Settings cards, inventory lists |
| Elevated control fill (`--secondary` / `--muted`) | `#E8E8ED` | `#27272B` | Input fills, segmented tracks, neutral icon wells, tonal buttons |
| Active navigation fill (`--nav-active`) | `rgba(0,0,0,0.065)` | `rgba(255,255,255,0.085)` | Selected sidebar/settings item background (neutral; tint only the icon in `--primary`) |
| Monochrome active ink (`--ink-button`) | `#18181B` | `#F4F4F6` | High-contrast monochrome active filter chips and step indicators |
| Floating overlay (`--popover`) | `rgba(255,255,255,0.95)` | `rgba(28,28,31,0.95)` | Dialogs, bottom sheets, popovers, and toasts with backdrop blur |

Use concentric corner radii across the hierarchy (`16px` outer task panels and hero frames, `22px` top corners on mobile bottom sheets, `12px` posters and nested items, `10px` controls/inputs/buttons, `9999px` chips and pills). Keep elevation restrained: use subtle hairlines and whisper-light `Level 1` shadows on cards and media frames, reserving deeper shadows strictly for floating overlays and elevated poster hover states.

Progress indicators follow a **partial-progress-only rule**: render slim accent progress tracks strictly for active partial progress (`0 < progress < 100`). Omit progress bars entirely on completed (`100%`) works and history entries—communicate completion calmly through muted text or a neutral checkmark rather than full-width green progress bars.

Give surfaces consistent meaning across pages. Choose a surface according to the task it contains, and use shared theme roles rather than page-specific neutral colors or arbitrary opacity variations.

- **Page background.** Provides the canvas for page identity, navigation and layout. Keep page titles and page-wide actions outside task panels.
- **Task panel.** Groups an independently understandable management task or form. Distinguish it from the page background with `--card` elevation, a light hairline border and consistent `16px` corner treatment in both light and dark themes.
- **Supporting region.** Holds secondary explanations, previews or supplementary details within a task. Prefer spacing and dividers; use `--surface-container-low` only when the additional grouping helps comprehension.

Keep search, filters, list-scoped commands, results and pagination for one inventory
within one continuous task panel. Use spacing or dividers between these parts so
the relationship between controls and affected content remains clear. Ordinary rows
share the panel surface; avoid giving every row its own card or nesting panels for
routine field groups. Preserve the task's surface and control placement across
loading, empty and error states, while hiding commands that do not apply.

Use hover, selection, focus and semantic feedback colors to express interaction or
state. Keep these meanings distinct from structural surface grouping. Emphasize the
primary action through its control rather than coloring the entire task region.
Surface tones should remain restrained, with sufficient contrast for text, controls
and focus indicators; grouping must also remain understandable through layout and
boundaries.

Artwork-led browsing can sit directly on the page background. Apply task panels
where they clarify an independent operation, preserving a consistent surface
hierarchy without forcing every page into the same layout.

## Reuse and consistency

Reuse established visual and interaction patterns so users can transfer what they
learn between pages. Shared patterns should carry consistent focus, disabled, busy
and feedback behavior. Extract stable repetition without forcing unrelated tasks
into the same presentation.

Match the interaction to the decision. Simple choices should be quick to scan;
choices with meaningful consequences need visible explanations. Independent filters
must remain independently adjustable and work together. Secondary details may be
revealed on demand while preserving editable content. Keep overlays usable within
the available viewport.

## Feedback and interface states

Use one application-wide presentation scheme: operation results go to toasts,
input errors stay beside fields, and current state updates in its existing place.
Pages must follow these roles rather than choose their own feedback surfaces.

| Information | Presentation | Layout rule |
| --- | --- | --- |
| Operation success, failure, partial success or background failure notification | Global toast | Overlay the page without moving content |
| Input validation error | Error area beside the affected field | Reserve space for ordinary validation feedback and preserve the draft |
| Current loading, task, connection, authorization or content availability state | Existing button, status area or content container | Update in place; do not insert a new banner or panel |

### Toast behavior

- Place the global toast viewport along the **top edge** (top-center on compact viewports, top-right on wide viewports) so notifications never collide with mobile bottom tab bars, bottom sheets, or docked activity controls.
- Report an operation's result once, through one toast. Update that toast as the
  operation's state changes; do not repeat its result in an inline summary or dialog.
  Input validation stays beside the field instead of producing a duplicate toast.
- Dismiss success after six seconds. Failure and partial-success toasts remain until
  dismissed or the issue is resolved. Offer one Retry action when retry is possible.
- State the result and the necessary reason concisely. Reveal lengthy batch failure
  details on demand, and keep technical diagnostics in logs.
- Deduplicate repeated background failures across refreshes and navigation. Allow
  failures to be reported again after recovery. Close scope-specific notifications
  when leaving their resource scope; navigation alone must not repeat a global error.

### Stable state and recovery

Show ordinary activity at the initiating button using the shared busy behavior.
Long-running work uses the existing task list or status area, without adding a
temporary progress panel or inventing percentages. Current object or page state may
remain visible in its designated area; operation result messages belong in toasts.
Keep unresolved setup, authorization and connection states discoverable there, with
the relevant recovery action.

Keep the task container and toolbar placement stable across initial loading, empty
results and read failures. Show initial loading or failure inside that container;
distinguish a failure from an empty result and provide Retry. Empty results explain
the situation and offer a useful next action. Background refresh retains existing
content, drafts, focus and scroll; report refresh failure through a toast rather
than replacing usable content or adding a banner.

Reserve dialogs for decisions that require confirmation before an operation, with
its scope and consequences explained. Do not open a dialog just to report a result.

## Page patterns

### Navigation and Library

Keep page identity and navigation consistent and accessible across three adaptive window classes, banning unlabeled icon-only navigation bars on touch screens:

- **Expanded (`>= 1024px`, Desktop / Electron):** Fixed `232px` neutral `--surface-chrome` left sidebar with explicit **Browse** (`Library`, `History`, `Schedule`) and **Manage** (`Subscriptions`, `Review`, `Files`) groups. The active destination uses a neutral `--nav-active` pill with only the leading icon tinted in `--primary`. Dock `Settings`, background preparation activity, and theme/language controls inside a flex-anchored footer (never `position: absolute`).
- **Medium (`768–1023px`, Tablet):** Fixed `80px` left navigation rail displaying icon + visible short label beneath each destination, freeing top vertical space.
- **Compact (`< 768px`, Mobile):** Compact sticky `52px` frosted top bar showing current page identity and a trailing `Settings` gear (plus active preparation dot when running), paired with a fixed translucent **4-item labeled Bottom Tab Bar** (`Library`, `History`, `Schedule`, `Manage`) respecting bottom safe-area insets. Keep Manage selected across Subscriptions, Review, Files, prepared copies and supported offline cache views. Show identification activity on Manage. Move appearance and language controls into `Settings` on compact screens. Hide the Bottom Tab Bar during immersive playback (`/files/:id`, `/offline-cache/:id`) to maximize video area and prevent accidental tab taps.

Preserve URL context, focus and scroll during browsing.

Library browsing is poster- and search-led—do not insert an oversized "Continue watching" banner that pushes the poster wall below the fold. Place the tracker sync status in the header trailing slot rather than inside the filter bar. Keep search, scope toggle, monochrome filter chips, and filter/sort controls (opening in a responsive Dialog on desktop or Bottom Sheet on mobile) in one compact control dock. Give artwork room, keep titles to two lines with one concise metadata row below, expose direct quick-play on locally playable posters (visible upfront on in-progress works and on hover for other local works) without nested interactive targets, distinguish viewing progress from local availability, render the `2.5px` bottom accent progress bar only for partial progress (`0 < progress < 100`), and omit unknown counts rather than inventing values.

Place the poster grid directly on the page background, using artwork and spacing to organize browsing without an enclosing task panel.

### Work details

Prioritize the work's identity, playback and episodes. Place contextual Back and Refresh controls cleanly inside the Hero top edge (moving metadata update timestamps into secondary work info or tooltips rather than a standalone top utility bar). Use an atmospheric banner scrim fading smoothly into `--card`, paired with an elevated `2:3` poster.

Use CSS Container Queries (`@container`) on the Hero action dock so portrait and narrow split windows automatically switch from the horizontal desktop dock (separate Play + Tracking pill on the left and Subscription pill on the right) to a full-width primary CTA (`Play` / `Resume`, or `Subscribe` when no local files exist) stacked above a unified two-row grouped status panel (Row 1: viewing status + non-wrapping `watched / total` counter; Row 2: subscription status + disclosure chevron). Keep the Hero CTA as the sole solid Tier-1 primary button on the page; house the Episodes heading and kind segmented switcher (`Regular` / `Specials`) inside the episode card header so its top edge aligns flush with the adjacent broadcast schedule card; highlight the "Next up" episode row below with a whisper tint, a `2.5px` leading accent bar, and a Tier-2 soft-accent `Play` button placed on the trailing edge after any overflow/more button (`[More] [Play]`) so two solid primary fills never compete in the same viewport. Dim already-watched episode rows quietly with a neutral checkmark.

On compact widths (`< 768px`), organize Episodes, Schedule & Info, and Related works behind a segmented tab strip below the Hero so users reach episodes immediately without scrolling past synopsis and broadcast tables; retain the spacious two-column layout on wide screens. Reveal secondary metadata and diagnostics when needed, keep version-specific actions and recovery beside their content, and preserve the Library context when navigating to details.

Make the next announced broadcast easy to find. Separate future plans from aired history, show time-zone context and distinguish cached or unverified information. Do not imply availability or announce dates without evidence.

### Files, Review and History

Favor efficient scanning and consistent action placement. Keep full names accessible when visually shortened. Make correction and recovery specific to the affected resource, and clearly communicate the scope of destructive operations before confirmation. Preserve retryable input when an operation fails.

Use a continuous `--card` task panel for file browsing and history inventories, grouping their search, filters, rows and pagination. Apply the same structure to original files, prepared-copy management, and offline cache.

- **Files top-down hierarchy:** Render the `Files` page header (title, storage/directory summary, and a **Tier-3 neutral `Scan library` button**—never a solid primary fill) *above* the segmented sub-view bar (`Original files` | `Prepared copies` | `Offline cache`). Show clickable ancestor breadcrumbs inside original directory browsing, give folders and video files uniform neutral icon wells, expose direct Tier-2 `Play` buttons on video rows and ready prepared copies, and elevate ready offline-cache `Play` actions to Tier-2 soft-accent.
- **History:** Group entries chronologically (**Today**, **Yesterday**, **Earlier**), anchor each row with artwork and resolved work/episode identity instead of raw filenames, render a slim `4px` accent progress bar strictly on unfinished (`0 < progress < 100`) rows with a Tier-2 soft-accent `Resume` button, and omit progress bars on completed (`100%`) entries with a quiet neutral `Rewatch` button.
- **Review:** Use a segmented queue control, keep `Re-identify all` as a quiet neutral utility, elevate pending rows' `Inspect` action to a Tier-2 soft-accent button, and provide both a one-click **Quick reject** entry and an expandable **Reject with reason** input for unassociated items (retaining explicit reason + confirmation when removing existing associations). On the Review Inspector (`?item=...`), elevate the inspected filename to the page `H1`, collapse file evidence into a compact top toggle on narrow screens so Step 1 (`Choose the anime`) sits immediately above the fold, and reserve the sole Tier-1 solid primary fill for final association confirmation.

Distinguish actionable review work from historical decisions. Explain the scope and consequences of re-identification before it starts. Keep background operations nonblocking, prevent conflicting changes and report meaningful outcomes without replacing the user's current context.

Files keeps original browsing and prepared-copy storage management in adjacent views with a shared navigation context. Keep storage usage as subdued supporting text beside page identity. Use compact search/filter controls consistent with original file browsing. Distinguish no copies from no matching copies: provide a route to original files for the former and a filter-reset action for the latter. Empty results should not show selection commands or pagination. Manage actual copies independently of the background task monitor. Show unfiltered storage totals and make unverified availability explicit; a listing must not silently invalidate or clean up copies.

Keep prepared-copy selection and refresh visually secondary within the search and filter toolbar. Use a quiet selection toggle and an accessible refresh icon with in-place busy feedback. Let controls reflow on narrow screens while keeping search and filter labels readable; avoid a separate row of prominent routine commands.

Use compact prepared-copy rows with filename and supporting size, configuration and availability; reveal the full source path and generation time on demand. Keep common actions compact and accessible. Hide checkboxes and batch commands until users enter selection mode (displaying a floating contextual batch bar once active), and clear selection when they leave it. Selection is limited to the current page and resets when search, filters or pagination change. Before cleanup, show the selected count and estimated space, preserve originals, and explain possible automatic regeneration. Deletion feedback follows the global feedback rules, retaining access to per-copy failure reasons. Active preparation and readers must explain why removal is blocked.

### Settings

Organize settings by user intent, with readable explanations and clear relationships between choices. Keep navigation usable on narrow screens and preserve drafts when changing categories. Avoid explanations that merely repeat labels.

Use one elevated `--card` task panel (`rounded-2xl`, subtle border) per independent configuration task—do not strip card surfaces into flat divider-only stacks. Place explanations about the section or relationships between options directly below the section title. Keep validation and help for an individual field beside that field. Separate internal field groups with spacing or dividers.

- **Expanded (`>= 1024px`):** Sticky labeled left category rail (`220px`) using the same neutral `--nav-active` pill + accent icon tint treatment as the main sidebar, paired with a focused column of grouped task panels.
- **Compact (`< 768px`) — Grouped List Drill-Down:** Never collapse settings categories into a row of unlabeled icons. Present a compact Appearance & Language card above a grouped Settings Index listing every category with a neutral icon tile, title, concise summary, and disclosure chevron; tapping a category drills into its focused panel with a clear `< Settings` back button while preserving mounted category drafts.

Use a switch for each independent on/off setting that takes effect when changed. Align its label on the left and the switch on the right. Use radio controls or a select for one choice among mutually exclusive values, and checkboxes for selecting items that can be combined.

Keep primary actions together and secondary commands discoverable. Distinguish saved configuration from verified connectivity, and keep unresolved setup failures visible.

Persist single-value choices immediately; feedback follows the global feedback rules. Keep failed drafts editable so users can correct and retry without re-entering them. Reserve explicit Save actions for forms whose values must be submitted together, such as connection credentials, download destinations and resource directories whose save starts a library scan.

Keep every Settings card action row consistent using one four-role left-to-right grammar, with all labeled buttons rendered as clean **text-only** controls (showing a leading spinner only while busy) so icons never compete visually across adjacent actions:

| Slot & Role | Variant | Placement | Icon rule | Examples |
| --- | --- | --- | --- | --- |
| Primary form commit | `secondary` (tonal neutral at rest) → `default` (solid `--primary` when dirty/ready) | Leading (left-most) | Text only (+ busy spinner) | `Save`, `Connect AniList`, `Change password`, `Enable`, `Add` |
| Secondary utility | `outline` | Immediately after primary | Text only (+ busy spinner) | `Test`, `Validate`, `Check`, `Load sites`, `Retry`, row `Add` |
| Navigation / Cancel | `ghost` | After secondary utilities | Text only, or trailing `14 px` `ExternalLink` on external URLs | `Authorize ↗`, `Open ↗`, `Manage`, `Cancel` |
| Destructive / Disconnect | `ghost` with danger text (`text-destructive hover:bg-destructive-soft`) or overflow `⋯` menu | Trailing right edge (`sm:ml-auto`) separated from constructive actions | Text only (or icon-only `⋯` trigger) | `Disconnect`, `Sign out`, `Disable`, `Remove` |

Icon-only controls inside Settings are restricted strictly to compact, unambiguous utilities (`FolderOpen` directory/executable pickers, `MoreHorizontal` overflow menus, and `ArrowUp` / `ArrowDown` priority reorder controls).

## Player layout

Keep the picture primary and playback interaction calm and unobtrusive. Present the video stage inside a dedicated dark theater container (`#07080C`) across both light and dark themes, framed on desktop with `16px` corners, a subtle `1px` `--border` hairline, and a whisper-light `Level 1` shadow—never heavy blurred drop shadows (`shadow-2xl`) that create a muddy halo around the video. Size the player from the source video's aspect ratio, and reduce its width when viewport height is the limiting dimension instead of cropping the frame.

Keep post-video controls flush and borderless on the page canvas rather than enclosing them in heavy boxed toolbars that compete with the video:
- **Desktop & Tablet:** Quiet ghost `← Work Title` top strip; below the frame, a single flush row pairing episode title and inline stream/watched metadata on the left with ghost `Tracks` / `More` triggers and a calm tonal `Up next` continuation action on the right.
- **Mobile (`< 768px`):** Hide the Bottom Tab Bar and global header; render an edge-to-edge cinema stage above a flush title, a lightweight borderless 4-column icon-over-label strip (`Watched`, `Tracks`, `Offline`, `External`) bounded only by subtle hairlines, and a natural flush `Up Next` continuation row.

Keep playback and audio choices usable with keyboard and touch (opening options in a Bottom Sheet on mobile). Long labels must not crowd actions. Preserve playback and navigation context, including in fullscreen. Logs must not contain media URLs or credentials. See [playback requirements](../requirements.md#23-web-playback-and-subtitles) and [viewing requirements](../requirements.md#24-viewing-history-and-tracking).

## Automatic acquisition

Make each episode's identity, primary action and acquisition state easy to scan.
Keep action placement stable when secondary commands appear or disappear. Avoid
repeating information that is better understood at work level.

Distinguish download completion from playback availability. Preserve playback when
another version is being acquired. Report real acquisition state and keep recovery
specific to the affected episode. Preserve existing content during refreshes and
never imply progress or availability without evidence.

Keep subscription intent near work-level actions. Separate subscription discovery,
configuration and source diagnostics from episode transfer and import recovery.
Keep actionable failures visible and preserve editor input during background updates.
See [subscription requirements](../requirements.md#25-subscriptions-and-resource-discovery).

### Subscription presentation and management

Present one understandable subscription summary per work. Prioritize actionable
failures and stopped states over management metadata. Make details and secondary
commands discoverable without competing with the work's main actions.

Keep the work title and subscription scope together. Use short, specific state labels
and an explicitly labeled details action; status text should remain readable without
being the only way to discover details. Show the affected work in detail and editing
views. Place exclusion and other secondary management commands in the affected row's
menu, with a discoverable restoration route. Distinguish temporary source failures
from configuration blockers without making routine waiting states look like errors.

Treat search and filters as one coherent way to narrow the inventory. Keep their
relationship clear, allow independent conditions to combine and make resetting them
easy. Distinguish an empty inventory from a search with no matches, offering a useful
next action in each case.

Group subscription search, filters, list-scoped commands, rows and pagination in
one continuous task panel, following the same inventory pattern as Files and
History. Ordinary subscription rows share the panel surface.

Keep one inventory for manual and automatic subscriptions, with exclusions and restore
actions associated with the affected work. Keep automation health visible in a calm
neutral status strip with a single quiet link to Settings (avoid duplicating the same
configuration button in the page header). Keep healthy subscription rows quiet with
ghost detail triggers while surfacing a direct Tier-2 inline `Retry` control on failed
subscriptions so issues draw attention immediately. Automation policy and connection
setup belong in Settings.

Explain the consequences of starting-episode policies before users choose. Activation
previews should remain bounded and preserve policy input when cancelled. Background
refreshes should preserve content and ongoing interaction.

## Accessibility and responsive layouts

Support keyboard operation, visible focus, accessible names, sufficient contrast and
non-color status cues. Provide labels, useful units, visible validation and accessible
help. Supplemental hints must not replace essential recovery information, and help
must work with keyboard and touch.

Use [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/) as the accessibility target.
Normal text, including secondary text, needs at least 4.5:1 contrast; large text as
defined by WCAG needs at least 3:1. Necessary non-text control and state indicators
need at least 3:1 against adjacent colors. Check both light and dark themes.
Pointer targets must meet the 24 by 24 CSS px minimum or a documented exception
under [Target Size (Minimum)](https://www.w3.org/TR/WCAG22/#target-size-minimum);
the larger touch-target baseline above is a project usability preference.

Adapt grouping and density to available space while preserving reading order and
relationships. Use CSS Container Queries (`@container`) on multi-control hero docks so
split views never wrap counters vertically, and adapt filter, sort, and media option
overlays into Bottom Sheets on compact touch screens (`< 768px`) with safe-area insets.
Keep touch targets usable, avoid overlapping controls and prevent page-wide horizontal
overflow.

Localize labels and feedback while preserving original filenames. Do not present
placeholder metadata, invented artwork, nonfunctional controls or incomplete
integrations as completed functionality.

## Maintenance and acceptance

Validate shared patterns in representative contexts before broad adoption. Review
light and dark themes across mobile, tablet and desktop sizes, including long titles,
Chinese filenames, empty/loading/error states and keyboard focus. Automated checks
alone do not establish visual acceptance.
Verify text resizing to 200%, complete long-title access, icon-only accessible names,
reduced-motion busy feedback and consistent typography roles across these contexts.
Keep text roles, icon mappings and action behavior in shared styles and components;
validate Files and Subscriptions as the initial examples before broader adoption.
These rules are acceptance targets, not a claim that existing pages already comply.

Verify that operation results use one toast, validation preserves drafts, and state
changes keep the task container, toolbar and unrelated controls in place. Check
success expiry, persistent failures, retry and background-error deduplication.

Review Files and Subscriptions together as representative management inventories
before extending the surface pattern to other pages. Verify that equivalent tasks
use the same surface roles, controls remain visibly associated with their content,
and supporting regions remain distinct from hover, selection and feedback states.

Preserve navigation context, cancellation, drafts and accessibility. Follow
[frontend ownership](architecture.md#frontend-and-desktop-ownership) and
[logging conventions](README.md#logging-choice) for changed business behavior.
Visual-only changes must not add payload or credential logging.

Run Biome for code changes and appropriate interaction checks. Report browser
verification separately. Keep this English document focused on durable design intent.

## Work titles

Make the selected primary title and its source clear. Keep alternative titles as
internal matching and search evidence so they do not compete with the work's identity.

Title presentation follows the global Settings preference (Chinese, original,
English or romaji), independently of interface language. Default to original and
use the original or another available title when the preferred one is missing.
Apply the same choice to cards, details, search, related works and Review. Local
file availability must not determine whether a work can receive a preferred title.
When background enrichment finds a missing title, update the existing card without
resetting its loading state, navigation context or unrelated page controls.

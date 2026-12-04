# Anishelf UI/UX & Design System Redesign Proposal

> [!NOTE]
> **Scope & Grounding:** This proposal audits **all existing pages** in `packages/client-ui`, `apps/web`, and `apps/desktop` alongside current rendered screenshots ([baseline gallery](../design-review/baseline/README.md)), without modifying any existing UI code or `docs/design-review`. It synthesizes **Apple Human Interface Guidelines (HIG)**, **Material Design 3 (M3)**, and proven interaction patterns from mature products into a practical design-system upgrade tailored to Anishelf's artwork-led playback and library-management workflows.

---

## 1. Executive Diagnosis: Why the Current UI Feels "Functional, Not Polished"

Anishelf already has strong engineering discipline—semantic HTML, keyboard focus, WCAG AA intent, clean URL-persisted state, and unified toast/error rules. The gap between *"usable"* and *"genuinely refined"* comes from four structural issues visible across both code (`packages/client-ui/src/index.css`) and rendered screens:

### 1.1 Flat Surface Hierarchy (Lack of Visual Depth)
- **Near-zero tonal separation:** Light mode places `#ffffff` cards on a `#fafafa` canvas (1.5% lightness delta) separated only by `#e4e4e7` 1px borders. Dark mode uses `#171719` on `#0f0f10` with flat hairlines. Surfaces read as wireframes rather than layered spaces.
- **No intentional surface/emphasis contrast:** Primary controls are pure flat charcoal (`#27272a` in light, `#e8e8ea` in dark) with no elevated surface lift or surgical accent cues to distinguish primary actions, active navigation, and playback progress from surrounding neutral controls.
- **Conflicting container patterns on the same page:**
  - `Settings` strips `Card` backgrounds and borders entirely (`.settings-content .settings-section` overrides `border: 0; background: transparent`), contradicting [the design system](../development/design-system.md) ("Use one task panel per independent configuration task").
  - `AnimeDetail` mixes three container styles simultaneously: a borderless white Hero card, a transparent bordered Episode `<ul>`, and bordered `surface-panel` sidebar cards.
- **Inverted or bloated page headers:**
  - On `Files`, the sub-navigation (`Original files | Prepared copies`) renders *above* the parent `<h1>Files</h1>` heading.
  - On `AnimeDetail`, two utility rows (`Back` / `Refresh metadata` + a standalone `Metadata last updated: ...` line) consume ~120px before the poster and title even begin.
  - On `Review` Inspector (`?item=...`), the page header keeps the list-level title and 2-line description instead of elevating the inspected filename (`02.mkv`).

### 1.2 Mobile Interaction Anti-Patterns
- **Double-stacked icon-only top navigation (Critical):** Below `1024px`, `useCompactNavigation()` detects horizontal overflow and strips all text labels, producing a top row of 6 unlabeled icons (`Library`, `History`, `Files`, `Review`, `Subscriptions`, `Settings`). On `Settings` mobile, a *second* row of 5 unlabeled category icons (`Folder`, `Play`, `Download`, `User`, `Info`) stacks directly beneath it—11 mystery icons with no labels on touchscreens where hover tooltips do not exist.
- **Broken active indicator on mobile:** `.app-nav-active` applies `box-shadow: inset 2px 0 var(--muted-foreground)`—a desktop vertical sidebar bar that clips awkwardly into a gray curve on the left edge of mobile icon buttons.
- **Extreme top chrome bloat above the fold:** On a `390px` phone:
  - `Library` consumes **~420px** of vertical space (2-row header + H1 + subtitle + search + filter/sort row + full-width `Connect the tracking service in Settings` button) before the first poster appears.
  - `Files` consumes **~480px** before the first file row.
  - `Review` Inspector stacks the `SourceSummary` and `Reject resource` sidebar *above* Step 1 (`Choose the anime`), pushing the primary workflow off-screen.
- **Desktop modals & chrome on mobile:** Filters, sort controls, player options, and version pickers appear as centered popups or overflowing toolbars instead of thumb-reachable bottom sheets.
- **Non-immersive mobile player:** On `/files/:id`, the full 2-row app header remains pinned above the video, while the area below the player is a blank void containing a single lonely `...` button.
- **Floating chrome collisions:** `PreparationMonitor` (`fixed right-4 bottom-4 z-40`) and `ToastViewport` (`fixed inset-x-4 bottom-4 z-50`) share the bottom viewport edge without a unified z-layer/offset strategy (and will collide with any mobile bottom bar).
- **Squished mobile detail hero:** `.work-hero-content` shrinks the cover poster to `4.5rem` (`72px`), clipping fallback titles and leaving empty vertical space below the cover beside a tall text column.

### 1.3 Missed Scannability Opportunities in Core Data Views
- `EpisodeRows` receives `trackingProgress` as a prop (`episode-rows.tsx:25`) yet never renders watched/unwatched/current visual states on rows.
- `HistoryPage` headlines raw filenames (`01.mkv`) with no artwork anchor and no chronological grouping (`Today`, `Yesterday`, `Earlier`).
- `SubscriptionsPage` nests `<main>` inside `App.tsx`'s `<main>` (invalid landmark nesting) and displays automation health as unstyled floating prose.
- Desktop sidebar preferences (`LanguageToggle`, `ThemeToggle`) use `position: absolute; bottom: 1.25rem; left: 1.25rem`, risking overlap on shorter desktop windows.

---

## 2. Design Philosophy: Synthesizing Apple HIG × Material Design 3

Rather than mechanically copying one OS onto a cross-platform Web + Electron (Linux/Windows/macOS) + Mobile PWA app, Anishelf should combine the strongest structural primitives of both systems:

| Dimension | Adopted Standard | How Anishelf Applies It |
| :--- | :--- | :--- |
| **Surface & Elevation System** | **Material Design 3** (Tonal Surface Containers) + **Apple Neutral Grays** | Replace flat `#fafafa`/`#ffffff` + harsh 1px borders with a **pure neutral grayscale 5-tier surface scale** (`#F5F5F7` / `#FFFFFF` in light; `#0E0E10` / `#1C1C1F` in dark—zero blue/purple cast). Use subtle tonal lift for layout hierarchy and reserve shadows for artwork and floating overlays. |
| **Brand Accent & Semantics** | **Apple Music / Gmail / X** (`90 / 8 / 2` Restraint) | Follow the **90% pure neutral gray / 8% subtle neutral fills / 2% surgical accent** rule. Keep sidebar active pills, filter chips, metadata tags, secondary buttons, and icon wells calm neutral gray; reserve the single accent color strictly for primary focal CTAs, active mobile tab tint, thin playback progress bars, ON switches, and focus rings. |
| **Adaptive Navigation** | **Apple HIG** (Tab Bar ↔ Sidebar) + **M3** (Compact / Medium / Expanded Scaffolds) | **Compact (`<768px`):** Sticky minimal Top App Bar + fixed translucent **5-item Bottom Tab Bar** with visible labels.<br>**Medium (`768–1023px`):** 80px **Navigation Rail**.<br>**Expanded (`≥1024px`):** 232px **Neutral Sidebar** with grouped sections (`Browse` / `Manage`) and flex-anchored footer. |
| **Media Immersion & Depth** | **Apple TV / Infuse / Apple Music** | Atmospheric blurred banner scrim on Work Detail; dark cinema theater framing on the Video Player with a flush borderless footer; translucent frosted bars & sheets (`backdrop-filter: blur(20px)`). |
| **Mobile Ergonomics & Overlays** | **Apple HIG** (Sheets, Grouped Lists, Drill-Down) + **M3** (Modal Bottom Sheets, Filter Chips) | Transform filters, sort menus, player options, and version selectors into **Bottom Sheets** on mobile (`<768px`). Use **iOS-style Grouped List Drill-Down** for mobile Settings instead of icon rows. Keep 44–48px touch targets in the lower thumb zone. |
| **Motion & Micro-Feedback** | **Apple HIG** (Spring / Fluid Continuity) + **M3** (Emphasized Easing) | Use purposeful `cubic-bezier(0.2, 0.8, 0.2, 1)` transitions (`180–260ms`) for sheet entrances, hover lifts, and active pills; strictly respect `prefers-reduced-motion`. |

### 2.1 Mature Product Benchmark Matrix

To ensure Anishelf feels immediately familiar, calm, and enduring rather than experimental or over-styled, each subsystem benchmarks proven real-world products:

| Reference Product | What Makes It Work Visually & Ergonomically | Specific Pattern Adopted in Anishelf |
| :--- | :--- | :--- |
| **Apple Music / macOS Finder** | Pure neutral gray sidebar (`#EFEFF2` / `#141416`); active sidebar item uses a **neutral translucent gray pill** with **only the icon** tinted in the brand accent—never flooding whole navigation rows with saturated color. | Desktop Sidebar & Settings category rail use neutral `--nav-active` pills + accent icon tint only; monochrome brand mark; frosted iOS bottom tab bar with crisp tinted icon+label (no bulky colored pill blobs). |
| **Apple TV / Infuse** | Artwork carries the color while chrome stays near-monochrome graphite/white; frosted light quick-play overlays on posters; atmospheric banner-to-surface fade on detail pages; watched items quietly dim instead of shouting with green badges. | Library poster cards use frosted white hover quick-play pills + `2.5px` bottom progress line; Detail Hero fades cleanly into neutral container; Episode list highlights only the single "Next up" row with a whisper gray fill + `2.5px` leading accent bar. |
| **YouTube / X (Twitter)** | High-contrast **monochrome active filter chips** (`#18181B` on light, `#F4F4F6` on dark) keep browsing bars crisp without accent fatigue; mobile video player uses flush, borderless icon-over-label controls and a natural queue list below the frame. | Library filter chips (`All`, `Watching`, `Completed`, `Planned`) use crisp monochrome ink; mobile Video Player replaces boxed cards with a borderless 4-icon strip (`Watched`, `Tracks`, `Offline`, `External`) + flush `Up Next` row. |
| **Gmail / Linear** | Quiet-by-default lists: uniform neutral icon wells, generous padding, muted timestamps (`tabular-nums`), contextual batch action bars that appear only during multi-select, and semantic color reserved strictly for actionable warnings/errors. | Files, Prepared Copies, Review Queue, and Subscriptions use neutral gray icon wells, quiet neutral status pills for routine states (`Direct`, `Prepared`, `Waiting Ep 20`), and reserve amber/red strictly for `Needs review` and `Source error`. |
| **iOS / macOS System Settings** | Clear separation between neutral canvas (`#F5F5F7` / `#0E0E10`) and crisp elevated grouped cards (`#FFFFFF` / `#1C1C1F`); mobile uses grouped rows with uniform icon tiles, current-value subtitles, and `>` drill-down navigation. | Desktop Settings restores elevated grouped cards; Mobile Settings uses grouped list drill-down (eliminating stacked unlabeled icon rows) with clean uniform neutral icon tiles and accent-tinted switches. |
| **Plex / Jellyfin (Swiftfin)** | Cleanly separates *local file readiness* (`+3` subtle glass pill) from *remote watch progress* without stacking 5 lines of text under every poster; direct episode continuation from detail & player. | Poster cards limit captions to 2 lines (Title + concise `TV · 2024 · 19/28` + tiny status dot); Player deck pairs `Mark Watched` with one-tap `Up Next`. |

### 2.2 Responsive Navigation Architecture

```mermaid
flowchart LR
    subgraph Compact["Compact < 768px (Phone)"]
        C_Top["Compact Top Bar (Title + Contextual Action + Settings Gear)"]
        C_Body["Single-Column Content + Bottom Sheets"]
        C_Tab["Fixed Frosted Bottom Tab Bar (5 Labeled Tabs: Library, History, Subs, Review, Files)"]
        C_Top --> C_Body --> C_Tab
    end

    subgraph Medium["Medium 768-1023px (Tablet)"]
        M_Rail["Left Navigation Rail (80px, Icons + Labels)"]
        M_Body["Adaptive 1-2 Column Content"]
        M_Rail --> M_Body
    end

    subgraph Expanded["Expanded >= 1024px (Desktop / Electron)"]
        E_Side["Left Neutral Sidebar (232px: Browse / Manage / Pinned Footer)"]
        E_Body["Multi-Pane Content (Detail + Rail, Settings Split, Inspector Split)"]
        E_Side --> E_Body
    end
```

**Solving the 6-Destination Mobile Dilemma:**
Anishelf has 6 top-level sections (`Library`, `History`, `Files`, `Review`, `Subscriptions`, `Settings`). Both Apple HIG and M3 advise capping bottom tab bars at **5 destinations** with visible labels so labels never truncate or disappear:
- **Bottom Tab Bar (5 labeled tabs):** `Library`, `History`, `Subs` (attention indicator), `Review` (pending badge), `Files`.
- **Top App Bar trailing utility:** `Settings` gear icon on root pages (universally recognized across iOS, Android, and Web).
- **Theme & Language toggles:** Keep in the **Desktop Sidebar footer** for 1-click desktop switching; on **Mobile**, move them inside `Settings` (as a compact Appearance card at the top of Settings) rather than wasting 90px of header chrome on every mobile screen.
- **Immersive Child Routes (Player `/files/:id`):** Hide the mobile Bottom Tab Bar completely to maximize viewing space and prevent accidental tab taps during scrubbing.

---

## 3. Updated Design Foundations (Proposed Additions to `design-system.md`)

### 3.1 Tokenized Color & Surface System (Neutral-First `90 / 8 / 2` Discipline)

Avoid cool blue-navy dark backgrounds and widespread saturated fills that compete with colorful anime artwork. Base 90% of the interface on **pure neutral grays** (matching Apple HIG / Gmail / X), use subtle neutral fills for 8% of structural active/hover states, and deploy **one restrained accent color** on roughly 2% of pixels:

| Semantic Role | Light Theme | Dark Theme | Purpose |
| :--- | :--- | :--- | :--- |
| `--surface-canvas` | `#F5F5F7` | `#0E0E10` | Pure neutral canvas (Apple HIG neutral); clear lift behind elevated cards |
| `--surface-chrome` | `#EFEFF2` (or frosted `rgba(242,242,245,0.86)`) | `#141416` (or frosted `rgba(20,20,22,0.88)`) | Desktop sidebar, tablet rail, frosted mobile top/bottom bars |
| `--surface-container-low` | `#F7F7F9` | `#17171A` | Recessed wells, secondary inspector panes, grouped status docks |
| `--surface-container` | `#FFFFFF` | `#1C1C1F` | Primary task panels, grouped settings cards, list inventories |
| `--surface-container-high` | `#E8E8ED` | `#27272B` | Input fills, segmented tracks, neutral secondary buttons & icon wells |
| `--nav-active` | `rgba(0, 0, 0, 0.065)` | `rgba(255, 255, 255, 0.085)` | Active sidebar/settings pill & selected list tint (neutral, never loud color) |
| `--ink-button` / `--ink-fg` | `#18181B` / `#FFFFFF` | `#F4F4F6` / `#0E0E10` | High-contrast monochrome active filter chips, step markers & brand emblem |
| `--surface-overlay` | `rgba(255,255,255,0.94)` + `blur(24px)` | `rgba(28,28,31,0.94)` + `blur(24px)` | Dialogs, bottom sheets, popovers, toasts |
| `--border-subtle` | `rgba(0, 0, 0, 0.075)` | `rgba(255, 255, 255, 0.08)` | Hairline neutral structural separation |
| `--border-strong` | `rgba(0, 0, 0, 0.14)` | `rgba(255, 255, 255, 0.15)` | Interactive input outlines and secondary control borders |
| `--accent` (Recommended: **Apple Blue**) | `#0071E3` *(or Rose `#E02447` / Mono `#18181B`)* | `#0A84FF` *(or Rose `#FA2D48` / Mono `#F4F4F6`)* | Surgical accent: Primary Hero CTA, active nav icon tint, thin progress line, ON switches, focus ring |
| `--accent-foreground` | `#FFFFFF` | `#FFFFFF` *(or `#0E0E10` for Mono)* | Text/icons on `--accent` (`>= 4.5:1` WCAG AA) |
| `--text-primary` | `#111113` | `#F4F4F6` | Headings, work titles, primary list labels |
| `--text-secondary` | `#52525B` | `#A1A1AA` | Supporting descriptions, metadata (`>= 4.5:1` contrast) |
| `--text-tertiary` | `#71717A` | `#787882` | Timestamps, section micro-labels (AA-verified) |
| `--status-success` | `#15803D` | `#34D399` | Tiny status dots & confirmed/completed indicators only |
| `--status-warning` | `#B45309` | `#FBBF24` | Actionable review / unverified warnings only |
| `--status-danger` | `#DC2626` | `#F87171` | Failed, blocked, destructive confirmations only |

> [!TIP]
> **Accent Restraint Checklist (Comparing 3 Classic Options in the Demo):**
> - **Apple Blue (`#0071E3` / `#0A84FF`) — Recommended default:** Universally familiar (Apple HIG, Gmail, X), crisp contrast in both light and dark themes, never clashes with anime artwork.
> - **Apple Music Rose (`#E02447` / `#FA2D48`):** Warm editorial media personality when strictly limited to Play, active tab, and progress bars.
> - **Monochrome (`#18181B` / `#F4F4F6`):** Apple TV / X ultra-minimalist look where color appears solely inside anime artwork and semantic status dots.

### 3.2 Elevation, Radius & Spacing Scale
- **4-Level Elevation Discipline:**
  - `Level 0` (Canvas): Flat `--surface-canvas`.
  - `Level 1` (Content Panels): `--surface-container` + `1px solid var(--border-subtle)` + subtle light-mode ambient shadow (`0 1px 2px rgba(0,0,0,0.04), 0 3px 10px rgba(0,0,0,0.025)`); dark mode adds `inset 0 1px 0 rgba(255,255,255,0.045)` top-edge light catch.
  - `Level 2` (Artwork & Interactive Hover): Crisp poster shadow (`0 8px 24px rgba(0,0,0,0.11)`) lifting smoothly on hover (`translateY(-3px)`).
  - `Level 3` (Floating Overlays — Sheets, Popovers, Dialogs, Toasts): `--surface-overlay` + `backdrop-filter: blur(24px)` + deeper ambient shadow (`0 20px 50px rgba(0,0,0,0.16)`).
- **Coherent Corner Radii (Apple Concentric Geometry):**
  - Outer containers / task panels / hero: `16px` (`rounded-2xl`)
  - Bottom sheets (top corners): `22px` (`rounded-t-[22px]`)
  - Artwork posters & nested cards: `12px` (`rounded-xl`)
  - Controls, inputs, segmented tracks, buttons: `10px` (`rounded-[10px]`)
  - Chips, badges, active pills, search bar: `9999px` (`rounded-full`)
- **Typography Scale & Rhythm:**
  - Preserve existing semantic roles while sharpening contrast between levels:
    - **Work Hero Title:** `28–36px / 1.15`, weight `700`, tracking `-0.025em`
    - **Page Title (`H1`):** `24–28px / 1.2`, weight `700`, tracking `-0.02em` (compact `18px / 700` in sticky mobile bar)
    - **Sidebar / Section Micro-Overline:** `12px / 1.3`, weight `600`, wide-tracked for Latin or crisp medium for CJK to separate sidebar groups (`Browse` / `Manage`) and settings groups
    - **Numeric values (episode counts, timestamps, file sizes):** Always `font-variant-numeric: tabular-nums`

### 3.3 Visual Hierarchy & 4-Tier Action Prominence Ladder
A neutral grayscale canvas only works when **button weight mirrors task importance**. Passing the **1-second squint test** means the user's eye lands immediately on the page's real primary action—never on a background maintenance utility (such as `Scan library`, `Refresh`, `Re-identify all`, or an untouched `Save` button).

| Tier | Style Class | Strict Usage Rule | Forbidden Uses |
| :--- | :--- | :--- | :--- |
| **Tier 1 · Hero Primary** | Solid `--accent` fill (`ani-btn-primary`) | **At most ONE per screen**, strictly for a single focused playback entry, destructive/commit decision, or dirty-form save: Work Detail Hero (`Resume Ep 18`), Review Inspector (`Confirm association`), Sign In (`Sign in`), Modal commit (`Apply`), or dirty Settings (`Save & scan`). | **Never** on background maintenance (`Scan library`, `Refresh`, `Re-identify all`); **never** repeated on list rows; **never** on passive browse hubs where media/lists are the focal point. |
| **Tier 2 · Row / Actionable Primary** | Soft accent (`ani-btn-accent-soft`), soft danger (`ani-btn-danger-soft`), or crisp neutral tonal (`ani-btn-tonal`) | The #1 action inside multi-item lists and queues so actionable rows pop at first glance without filling the screen with solid accent blocks: Library poster quick-play (`▶ Ep 18`), Detail `Next up` episode row, History unfinished `Resume`, Review Queue pending `Inspect`, failed Subscription inline `Retry`, Files video `Play`, Offline Cache ready `Play`. | Never used for secondary overflow or passive metadata. |
| **Tier 3 · Secondary Utility** | Outlined surface (`ani-btn-neutral`) | Occasional toolbar tools & optional actions: `Scan library`, `Re-identify all`, `Filters`, `Sort`, `Configure`, `Select`, `Download` on missing episodes, `Rewatch` on completed history rows, untouched `Save`. | Must never visually outrank Tier 1 or Tier 2. |
| **Tier 4 · Quiet / Overflow** | Borderless (`ani-btn-ghost`) | Low-frequency utilities & contextual controls: `⋯` overflow menus, `Back`, `Refresh` on History, routine `Activity` on healthy Subscriptions, post-video `Tracks` / `More`, `Cancel`. | Never hide a page's primary action behind ghost text alone (e.g., pending Review rows). |

**Page-by-Page Primary Action Matrix (1-Second Squint Test):**

| Page | True Primary Action (First Glance) | Visual Weight | Demoted Maintenance / Secondary Actions |
| :--- | :--- | :--- | :--- |
| **Library (`/`)** | Browse posters + 1-tap direct play (`▶ Ep 18`) on in-progress works | Posters lead + visible frosted `▶` pill on active works (hover on other local works) | `AniList · Synced`, `Filters`, `Sort` → Tier 3 (`neutral`) |
| **Work Detail (`/anime/:id`)** | Hero `Resume Ep 18` / `Play Ep 1` | **Sole Tier 1 (`primary`)** on page | `Next up` row `Play` → Tier 2 (`accent-soft`, eliminating double blue); `+1` → `tonal`; `Refresh` → frosted overlay |
| **Video Player (`/files/:id`)** | Video stage & playback controls | Dark cinema stage dominates; zero solid accent buttons below video | `Tracks`, `⋯` → Tier 4 (`ghost`); `Up next` → calm `tonal` |
| **History (`/history`)** | `Resume` unfinished episodes | Tier 2 (`accent-soft`) on unfinished rows | Completed `100%` rows → quiet `neutral` `Rewatch`; `Refresh` → Tier 4 (`ghost`) |
| **Files — Originals (`/directories/:id`)** | Open folders (`›`) & `Play` video files | Direct Tier 2 (`tonal`) `Play` button on every video row | **`Scan library` → demoted from `primary` to Tier 3 (`neutral`)**; row menu → `ghost` |
| **Files — Prepared (`/prepared-media`)** | `Play` ready copies / batch cleanup via `Select` | Tier 2 (`tonal`) `Play` on ready rows; red danger reserved for batch confirmation bar | Inline per-row red trash removed → `⋯` menu (`ghost`) or `Select` (`neutral`) |
| **Files — Offline (`/offline-cache`)** | `Play` locally cached episodes | Tier 2 (`accent-soft`) `Play` on ready episodes | Active caching progress stays subtle inline bar |
| **Review Queue (`/review`)** | `Inspect` pending items | Tier 2 (`accent-soft`) `Inspect ›` button on pending rows | `Re-identify all` → Tier 3 (`neutral`); resolved rows → `ghost` `View ›` |
| **Review Inspector (`?item=...`)** | Choose anime → `Confirm association` | **Sole Tier 1 (`primary`)** on final confirm once work selected | `Re-identify` → `neutral`; `Reject` → `ghost` danger text |
| **Subscriptions (`/subscriptions`)** | Recover failed feeds (`Retry`) | Tier 2 (`danger-soft`) inline `Retry` directly on error rows | Duplicate header `Configure` removed; healthy row `Activity` → `ghost` |
| **Settings (`/settings`)** | Edit preferences (switches/selects auto-save) | `Save & scan` stays disabled `neutral` until dirty, promoting to **Tier 1 (`primary`)** only when edited | Login preview / Add path → Tier 3 (`neutral`) |
| **Sign In (`/login`)** | `Sign in` | **Sole Tier 1 (`primary`)** | `Offline cache` & theme toggle → quiet footer links |

### 3.4 Unified Overlay & Global Feedback Choreography
- **Toasts:** Move from bottom-left/bottom-center (where they collide with Bottom Tab Bars and Bottom Sheets) to **Top-Center / Top-Right pill below top edge**—matching Apple Notification Banner ergonomics while preserving Anishelf's 6s auto-dismiss for success and persistent retryable failure rules.
- **Preparation Task Monitor:**
  - **Desktop:** Dock as a sleek neutral **Activity Pill** in the bottom of the Sidebar, clicking opens an elevated Popover task queue.
  - **Mobile:** Integrate a compact Activity icon button with a tiny indicator dot in the Library Top Bar (or float cleanly above the Bottom Tab Bar), tapping opens a **Bottom Sheet** with the task list.

---

## 4. Page-by-Page Redesign Blueprint (All Pages)

### 4.1 App Shell & Navigation (`App.tsx`, `app-header.tsx`)
| Aspect | Current Implementation | Proposed Redesign |
| :--- | :--- | :--- |
| **Desktop Sidebar** | `176px` wide, identical `#fafafa` background to main content, no group headings, `position: absolute` footer toggles. | `232px` wide neutral `--surface-chrome` sidebar with subtle right hairline. Clear groups: **Browse** (`Library`, `History`) and **Manage** (`Subscriptions`, `Review`, `Files`). Active item uses a neutral `--nav-active` pill with **only the icon** tinted in `--accent` (Apple Music pattern). Flex-pushed bottom block: docked Activity Pill, `Settings`, and inline Theme + Language toggles. |
| **Tablet (`768–1023px`)** | Same cramped 2-row top header as phones. | **80px Left Navigation Rail** with icon + crisp `12px` caption underneath, freeing 100% of top vertical space. |
| **Mobile (`<768px`)** | 2-row top bar with 6 unlabeled icon buttons and broken vertical-left active stripe. | **Compact Sticky Top Bar (`52px`):** Current page title + Settings gear.<br>**Fixed Translucent Bottom Tab Bar (`60px` + safe area):** 5 labeled tabs (`Library`, `History`, `Subs`, `Review`, `Files`), cleanly tinting active icon + label without bulky colored pill blobs. |

### 4.2 Anime Library (`/`)
- **Problem:** Mobile spends 420px on chrome before the first poster; `Connect the tracking service in Settings` hijacks the search toolbar; poster cards stack up to 6 lines of gray metadata underneath while floating two tiny outline buttons on the top-right corner of the cover.
- **Redesign:**
  - **Streamlined Header:** Title `Library` + subtle work count (`24 works`). Move the Tracking status/sync action to the **Header trailing slot** as a quiet neutral pill (`AniList · Synced`)—never inside the filter toolbar.
  - **Single-Row Control Dock:** Rounded pill Search input + inline **Quick Scope Segmented Control** (`Local` | `All`) + horizontally scrollable **Monochrome Filter Chips** (`All`, `Watching`, `Completed`, `Planned`, following YouTube / X) + `Filters` button (opens clean dialog on desktop / **Bottom Sheet** on mobile) + `Sort` button.
  - **Refined Poster Cards:**
    - Crisp `2:3` poster frame (`rounded-xl`) with subtle `inset` hairline ring to prevent light posters from bleeding into the background.
    - **Built-in Progress Scrim (Partial Progress Only):** Works actively in progress (`0 < pct < 100`) show a thin `2.5px` `--accent` progress track along the bottom edge of the poster + subtle bottom gradient scrim for compact progress (`17/28`) and top-left `+2` local unwatched glass pill. **Omit progress bars on `100%` completed works**—never draw full-width green bars that clash with the neutral/blue palette; indicate completion quietly with a muted `✓` below the poster.
    - **Direct Quick-Play Without a Giant Resume Banner:** Keep the poster wall immediately above the fold (no oversized Continue Watching hero eating vertical space). Works with active resume progress expose a compact frosted-white pill (`▶ Ep 18` on desktop, circular `▶` on mobile) upfront at bottom-right of the poster so direct playback is visible at first glance; other locally playable works reveal a frosted `▶ Play` trigger on hover (desktop) or subtle translucent button (mobile).
    - **2-Tier Caption Below Poster:** Bold 1–2 line title (`14px`) + single concise metadata line (`TV · 2024 · 19/28`) with a subtle status dot.

### 4.3 Anime Detail (`/anime/:id`, `/anime/tracked/:mediaId`, `/anime/works/:metadataId`)
- **Problem:** Top 120px wasted on Back/Refresh buttons and dangling `Metadata last updated` text; flat white hero with no visual atmosphere; `72px` squished cover on mobile; unused `trackingProgress` in `EpisodeRows`; 3 inconsistent container treatments; right sidebar stacked at the very bottom of mobile.
- **Redesign:**
  - **Atmospheric Hero Header:**
    - Place `< Library` pill and quiet `Refresh` icon button **directly inside the top overlay edge** of the Hero banner (translucent dark glass pills over the banner). Move `Metadata updated` timestamp into the Refresh button tooltip / `Info` section.
    - **Visual Depth & Portrait Composition:** Soft gradient scrim fading the banner seamlessly into `--surface-container`, paired with an elevated `2:3` cover (`160px` desktop / `96px` mobile). In portrait (`<640px` or via `@container`), replace multi-row badge stacks with a single crisp dot-separated metadata line (`TV · 2024 · Bangumi`), keep the original title on its own clean line without clipped suffixes, and stack the full-width Play CTA above a **unified 2-row Apple HIG grouped status card** (Row 1: neutral Tracking pill with tiny status dot + non-wrapping `17 / 28` counter + neutral `+1`; Row 2: Subscription status + `›` chevron) so narrow widths never squeeze counters onto multiple vertical lines.
  - **Clear Primary Action Hierarchy:**
    - One unmistakable focal accent CTA: **`Play Episode 4`** (or **`Resume Ep 18 · 14:22`**) with `min-height: 44px` and `whitespace-nowrap`.
    - Use **CSS Container Queries (`@container`)** on the Hero action dock so split-screen tablets and narrow desktop windows automatically transition from the horizontal desktop dock to the stacked portrait grouped card without text collisions.
  - **Upgraded Episode List (Consistent Neutral Tonal Panel):**
    - Wrap episodes inside a proper `--surface-container` panel with clean segmented tabs when multiple kinds exist (`Regular (28)` | `Specials (2)`).
    - **Use `trackingProgress` visually with restraint:**
      - *Watched:* quiet neutral checkmark tile + subdued text opacity (`0.62`).
      - *Next Up (Current):* whisper `--nav-active` row tint + `2.5px` leading `--accent` bar + Tier-2 soft-accent (`ani-btn-accent-soft`) `Play` button so it highlights clearly without duplicating the Hero's sole Tier-1 solid primary CTA.
      - *Unwatched Local:* crisp default row with version count pill (`2 versions`) + quiet neutral gray `Play` button + `...` menu.
      - *Not Downloaded / Unaired:* subdued row with inline `Download` action or quiet `12/05` date label.
  - **Mobile Tabbed Content Organization:** Below the Hero on `<768px`, offer a clean 3-tab strip (`Episodes` | `Schedule & Info` | `Related`) so users jump straight to episodes without scrolling past broadcast tables, synopses, and collapsible metadata boxes—while Desktop (`≥1024px`) retains the spacious 2-column layout.

### 4.4 Video Player (`/files/:id`, `/offline-cache/:id`)
- **Problem:** Light mode surrounds the black 16:9 video with glaring `#fafafa` whitespace; mobile keeps the 2-row global navigation bar above the player; below the player sits an empty void with only a single `...` button—yet placing heavy bordered cards or rows of boxed buttons below the frame feels jarring and visually competes with the picture.
- **Redesign:**
  - **Cinema Stage Container:** Render the video frame inside a dedicated dark theater frame (`#07080C`) with crisp `16px` corners, a subtle `1px` `--border-subtle` hairline, and a whisper-light `Level 1` shadow (`--shadow-1`) on desktop (`0px` edge-to-edge on mobile)—**avoid heavy blurred drop shadows (`shadow-2xl`)** that create a muddy dark halo around the player. Pair it with a quiet, borderless top navigation strip (`← Work Title` ghost link on desktop; minimal fused dark header on mobile) so the picture stays dominant.
  - **Seamless, Borderless Post-Video Bar (Desktop & Tablet):** Sit directly on the page canvas (`mt-3.5`) with **no heavy outer card border** competing against the video:
    - **Left:** Clean Episode + Work title, with a quiet single-line inline strip underneath (`Original · HEVC 10-bit · FLAC ▾` clickable trigger · `✓ Mark Ep watched` inline text toggle).
    - **Right:** Restrained ghost utility controls (`Tracks` + `⋯` overflow popover for Offline Cache / External Player / Retry) alongside a calm neutral `Up next: Ep 19 ›` continuation button (avoiding loud color competing with the dark video).
  - **Chrome-Minimal Mobile Playback (`<768px`):** Hide the Bottom Tab Bar and global header; below the edge-to-edge video render:
    1. Flush title + quiet tappable stream-spec link (`Original · HEVC 10-bit · FLAC ›`).
    2. A **lightweight borderless 4-column icon-over-label strip** (`Watched`, `Tracks`, `Offline`, `External`) framed only by subtle hairlines—familiar YouTube / Apple TV mobile cinema ergonomics with zero chunky boxed buttons.
    3. A natural flush **Up Next** row (mini thumbnail + `Episode 19` + `All episodes ›` link) instead of an abrupt promotional card box.

### 4.5 Viewing History (`/history`)
- **Problem:** Raw filenames (`01.mkv`) as headings, no visual thumbnails, no date grouping, visually heavy 8px full-width progress bar.
- **Redesign:**
  - **Chronological Section Grouping:** Group items cleanly under date headers (**Today**, **Yesterday**, **Earlier This Week**, **Older**), each inside a cohesive `--surface-container` card.
  - **Media-Anchored Rows & Clear Action Hierarchy:** Leading `2:3` mini poster thumbnail, resolved Work Title + Episode label as primary text, a slim `4px` `--accent` progress track alongside remaining-time label (`14:22 / 24:05 · 9m left`) **strictly on unfinished (`0 < pct < 100`) rows**, and a **Tier-2 soft-accent `Resume` button** so resuming is unmistakable at first glance. On completed (`100%`) entries, **omit the progress bar completely** (avoiding jarring full-width green bars), keep `Watched` in quiet muted text, and demote the action to a neutral **`Rewatch`** button. Keep top-right `Refresh` as a quiet ghost utility.

### 4.6 Files Hub (`/directories/:id`, `/prepared-media`, `/offline-cache`)
- **Problem:** Sub-navigation renders *above* the `Files` page header; `Directory: media` lacks clickable breadcrumb ancestors; highlighting `Scan library` as a loud filled primary button elevates background maintenance above the actual file-browsing/playback task; Prepared Media mixes destructive inline delete icons into routine rows.
- **Redesign:**
  - **Corrected Top-Down & Action Hierarchy:**
    1. `PageHeader`: Title **`Files`** + quiet storage/directory metric + **`Scan library` demoted to a quiet Tier-3 neutral utility button** (never the sole bright blue block on the page).
    2. **Segmented Control Tab Bar:** `Original files` | `Prepared copies` | `Offline cache` (desktop) cleanly anchored *below* the title.
  - **Interactive Breadcrumb Bar & Direct Row Playback:** Inside the top of the Original Files task panel, show clickable path segments (`Media / Sousou no Frieren (2024)`). Give video file rows a clear **Tier-2 `Play` button** directly beside `⋯` so users see immediately that folders open (`›`) and video files play (`▶`); give ready Offline Cache episodes a **Tier-2 soft-accent `Play` button**.
  - **Restrained Icon Wells & Status Pills (Finder / Linear Pattern):** Give folders and video files uniform neutral gray icon wells (`36×36 rounded-xl`), right-aligned tabular file sizes, quiet neutral pills for routine states (`Direct`, `Prepared`), and reserve soft amber strictly for `Prep` / `Unavailable`.
  - **Prepared Copies Floating Selection Bar:** Keep ready Prepared Copy rows focused on `Play` + quiet `⋯` (removing noisy inline red trash icons on every row). Entering `Select` mode reveals checkboxes and spawns a floating **Contextual Action Bar** (`2 selected` + `Cancel` + `Delete selected` danger button)—matching Gmail / Apple Photos edit mode ergonomics.

### 4.7 Review & Identification (`/review` & `/review?item=...`)
- **Problem:** Queue uses heavy solid black button for active tab while leaving pending items' `Inspect` affordance too faint compared to `Re-identify all`; inspector keeps list-level `Review` header & hint; mobile stacks the Evidence & Reject cards *above* Step 1 (`Choose the anime`), hiding the primary task below the fold.
- **Redesign:**
  - **Queue View:**
    - Clean **Segmented Control** (`Needs review (2)` | `Associated (1)` | `Rejected (1)`) with live counts, and a quiet neutral `Re-identify all` utility button.
    - Scannable rows: Filename + **parsed metadata micro-chips** (`Ep 19`, `1080P`, `HEVC`, `ANi`) + suggested candidate preview + a clear **Tier-2 soft-accent `Inspect ›` button** on `pending` rows (while resolved `confirmed`/`rejected` rows stay quiet `View ›` chevrons).
  - **Inspector View (`?item=...`):**
    - **Focused Inspector Header:** Replace the generic `Review` header with `<` back button + filename as `H1` + path subtitle + `Needs review` status pill.
    - **Guided 3-Step Visual Progress:** Render Steps `1. Choose anime` → `2. Map episode` → `3. Confirm & save` inside `--surface-container` panels with crisp monochrome step circles (`--ink-button`), selected candidate bordered cleanly with `--accent` over subtle `--nav-active` fill, and a single focal Tier-1 **`Confirm association`** CTA (full-width on mobile).
    - **Mobile Priority Inversion:** On `<1024px`, render the file evidence as a **compact collapsible summary bar** at the top (`Ep 19 · Show evidence ▾`) so **Step 1: Choose anime** sits immediately above the fold.

### 4.8 Subscriptions (`/subscriptions`)
- **Problem:** Nested `<main>` bug; duplicate `Configure` controls when an automation banner sits below the header; inconsistent heights in the filter row; failed subscriptions bury `Retry` behind a secondary sheet instead of surfacing immediate recovery.
- **Redesign:**
  - **Semantic Markup Fix:** Replace inner `<main>` with `<section>`.
  - **Automation Health Strip (Single Settings Entry):** A calm neutral status strip directly beneath the title showing a tiny live emerald dot, clear summary (`Watching automation active · 5 works monitored · 1 needs attention`), and a single quiet neutral `Configure` button (no duplicate button in the desktop page header).
  - **Unified Filter Bar:** Pill search + compact **Segmented Type Filter** (`All` | `Auto` | `Manual`) + quiet neutral **`Needs attention (1)`** toggle chip with small red alert icon (turning solid danger only when actively filtering).
  - **Exception-Led Subscription Rows:** Mini cover thumbnail + Work Title + subtle metadata (`Auto · Ep 1+ · Mikan`) + quiet neutral status pill & ghost `Activity` trigger for healthy feeds (`Waiting Ep 20`), while **failed subscriptions surface an immediate inline `Retry` (`ani-btn-danger-soft`) button** right on the row so problems draw the eye first.

### 4.9 Settings (`/settings`)
- **Problem:** Mobile collapses 5–6 settings categories into a row of **unlabeled icons** right beneath the 6 unlabeled main nav icons; desktop strips `Card` backgrounds/borders, creating flat horizontal lines with excessive empty space beneath left-column headings; static filled `Save` buttons create visual noise when no fields were edited.
- **Redesign:**
  - **Restore Elevated Grouped Panels & Dirty-Only Primary Save:** Wrap each configuration task in consistent `--surface-container` cards (`rounded-2xl`), with clear card headers, grouped inset rows separated by hairlines (`--border-subtle`), and instant-save switches/selects. For multi-field forms like Resource Directories, keep `Save` in a calm disabled neutral state until edited, promoting it to a Tier-1 **`Save & scan`** primary button only when unsaved changes exist.
  - **Desktop Layout (`≥1024px`):** `220px` sticky labeled category list using the same neutral `--nav-active` pill + accent-icon-only treatment as the main sidebar, paired with a focused `max-w-3xl` column of grouped settings cards.
  - **Mobile Layout (`<768px`) — Apple HIG Grouped Drill-Down:**
    - Visiting `/settings` on mobile presents a compact Appearance & Language card followed by a clean **Settings Index** of grouped inset rows (`Library`, `Playback`, `Downloads`, `Account`, `Desktop`, `About`), each with a **uniform neutral icon tile**, clear label, brief 1-line summary, and trailing `>` chevron.
    - Tapping a category drills into that section with a `< Settings` back pill—eliminating unlabeled icon rows completely.

### 4.10 Sign-In & Connection (`/login`) & Empty / Error States
- **Sign-In:** Clean elevated neutral card (`--surface-container`) on `--surface-canvas` with monochrome Anishelf emblem + wordmark, clear **Remote Server / Local Library** segmented toggle (Desktop), `44px` inputs, single focal accent `Sign in` CTA, and quiet `Offline cache →` + Theme footer links.
- **Empty & Error States:** Consistent centered neutral icon well (`48×48 rounded-2xl`), bold title, concise guidance, and clear reset/recovery button inside the preserved task panel.

---

## 5. Concrete Update Plan for `docs/development/design-system.md`

When you decide to adopt this direction, update [docs/development/design-system.md](../development/design-system.md) in five targeted sections (preserving every existing accessibility, logging, toast, and domain-logic guarantee):

1. **Add "Color, Accent, Surface Elevation (`90 / 8 / 2`) & 4-Tier Action Prominence Ladder" subsection** under *Surface hierarchy*: formally define the 5 neutral surface roles (`canvas`, `chrome`, `container-low`, `container`, `container-high`, `overlay`), monochrome active chip/nav fills (`--nav-active`, `--ink-button`), surgical single-accent usage rules, and the strict 4-tier CTA ladder (banning solid primary fills on maintenance utilities such as `Scan library`, `Refresh`, `Re-identify`, or untouched `Save` buttons).
2. **Add "Adaptive Navigation & Breakpoint Architecture" section** under *Navigation and Library*: formalize the 3 window classes (`Compact <768px` Bottom Tab Bar, `Medium 768–1023px` Navigation Rail, `Expanded ≥1024px` Grouped Sidebar), explicitly **banning unlabeled icon-only navigation bars on touch devices** and retiring `useCompactNavigation`'s label-stripping behavior for primary/settings nav.
3. **Add "Mobile Ergonomics, Container Queries & Sheet Presentation" subsection** under *Accessibility and responsive layouts*: specify Bottom Sheets for mobile filters, sort, version pickers, and action menus; mandate CSS `@container` queries on multi-control hero docks so narrow viewports never wrap counters vertically; define the iOS-style Grouped Drill-Down pattern for mobile Settings; establish top-floating Toast placement and safe-area offsets for the Preparation Activity monitor.
4. **Update "Work details", "Player layout", "Files, Review and History", and "Settings" page patterns:**
   - Mandate consistent `surface-container` task panels on Settings (aligning implementation back to the doc).
   - Require Page Title *above* sub-view segmented tabs on Files.
   - Require dark cinema stage framing for the Video Player across both light and dark themes, paired with a seamless, borderless post-video utility bar (desktop) and 4-icon strip + flush Up Next row (mobile).
   - Require restrained watched/next/unavailable visual states on Episode rows and chronological grouping on History.
   - Require focused file-identity headers and mobile collapsible evidence bars on Review Inspector.
5. **Update "Maintenance and acceptance":** Add visual hierarchy contrast checks (`canvas` vs `container` separation), grayscale comprehension verification (verifying navigation and states remain clear without relying on color), mobile above-the-fold content ratio targets (first poster/row visible above the fold on `390×844`), and bottom-tab/toast non-collision verification.

---

## 6. Phased Implementation Roadmap (Zero-Risk Rollout)

1. **Phase 1 — Foundation Tokens & Adaptive Shell (`index.css`, `App.tsx`, `app-header.tsx`, `toast.tsx`, `preparation-monitor.tsx`):**
   - Introduce the 5-tier pure neutral grayscale CSS variables + surgical accent token in both light & dark themes.
   - Build the responsive `Desktop Sidebar / Tablet Rail / Mobile Bottom Tab Bar + Compact Top Bar` shell and move Toast to top placement + Preparation Monitor to Activity Pill/Sheet.
2. **Phase 2 — Core Media Experience (`AnimeLibrary`, `AnimeDetail`, `FilePlayer`, `HistoryPage`):**
   - Streamline Library toolbar & poster cards (monochrome active chips, frosted hover quick-play, thin bottom progress track, mobile Filter Bottom Sheet).
   - Upgrade Work Detail atmospheric hero, `@container` portrait grouped status card, mobile tabbed layout, and restrained Episode watched/next states.
   - Apply dark theater Player framing, chrome-minimal mobile playback, and the seamless borderless post-video utility bar.
   - Upgrade History with chronological grouping and artwork anchors.
3. **Phase 3 — Management & Configuration (`Files`, `Review`, `Subscriptions`, `Settings`, `Login`):**
   - Fix Files header-above-tabs hierarchy, breadcrumbs, neutral icon wells, and Prepared Media floating selection bar.
   - Upgrade Review queue segmented control + focused Inspector header + mobile collapsible evidence bar.
   - Fix Subscriptions nested `<main>`, add Automation Health strip, neutral routine badges, and refined filter controls.
   - Restore grouped Settings cards on desktop and implement Grouped List Drill-Down on mobile.
   - Polish Web & Desktop Sign-In screens.

# Anishelf UI/UX Redesign Review (v2)

This folder contains an independent UI/UX audit, design-system upgrade proposal, and standalone interactive mockup covering all Anishelf pages across Desktop, Tablet, and Mobile viewports. It leaves `docs/design-review/` and existing application code untouched.

## Contents

- [UI/UX & Design System Redesign Proposal](ui-redesign-proposal.md): Full-app audit grounded in `packages/client-ui`, `apps/web`, `apps/desktop`, and baseline captures, synthesizing **Apple HIG**, **Material Design 3**, and mature products (**Apple Music**, **Apple TV / Infuse**, **YouTube**, **Gmail**, **X**, **Linear**, **iOS Settings**, **Plex / Swiftfin**).
- [Interactive Prototype Demo](demo/index.html): Self-contained offline prototype (no external CDN required) covering all 12 views—Library, Work Detail, Video Player, History, Files (Originals / Prepared Copies / Offline Cache), Review Queue & Inspector, Subscriptions, Settings, and Sign In.

## How to Inspect the Demo

Open `docs/design-review2/demo/index.html` directly in any modern browser (or serve the repository statically). The top studio bar allows switching:

- **Viewport:** `Desktop` (232px sidebar) / `Tablet` (80px navigation rail) / `Mobile (390px)` (compact top bar, 5-tab bottom bar, bottom sheets, iOS-style settings drill-down, chrome-minimal player).
- **Theme:** `Dark` (`#0E0E10` / `#1C1C1F`) and `Light` (`#F5F5F7` / `#FFFFFF`) pure neutral grayscales.
- **Accent Preset (`90 / 8 / 2` discipline):** `Apple Blue` (recommended default), `Music Rose`, and `Monochrome`.
- **Language:** `中文` and `EN`.
- **Design Notes:** Toggle on-screen HIG × M3 rationale callouts per page.

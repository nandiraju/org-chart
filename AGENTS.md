# AGENTS.md — Org Chart project memory

This is the project's working memory for AI agents. **Read it before you change anything. Update it in the same change whenever the architecture, conventions, commands or gotchas change.**

## What this is
- An interactive org chart editor: React 19 SPA, client-side only, no backend.
- Multi-page Vite build (`appType: 'mpa'`):
  - Marketing landing page at `/` (`index.html` + `src/landing.css` + `src/landing.ts`, deployed at `https://chart.cend.in/`).
  - Interactive org chart editor at `/app/` (`app/index.html` + `src/main.tsx`, deployed at `https://chart.cend.in/app/`).
- Renders the tree with the open-source **d3-org-chart** library.
- Users can:
  - Add, edit and delete members (deleting cascades to their reports).
  - Keep several named charts and rename them.
  - Search, with the match revealed, highlighted and centered.
  - Switch between 4 layouts and 2 themes.
  - Import and export CSV.
- All state lives in `localStorage`.

## Tech stack (latest as of Oct 2026)
| Area | Choice |
|---|---|
| UI | React 19.3, TypeScript ~6.0 (strict), lucide-react icons |
| Chart | d3-org-chart 3.1.1 (already the latest release). Typed locally in `src/d3-org-chart.d.ts` |
| Sanitization | DOMPurify (member `details` render as limited HTML) |
| Build/dev | Vite 8, `@vitejs/plugin-react` 6. Node >= 20.19 |
| Styling | Plain CSS in `src/index.css` with CSS custom properties. Poppins font. **No Tailwind.** |
| Lint | ESLint 10 flat config + typescript-eslint 8.72 + react-hooks 7 |
| Unit/integration | Vitest 5 + jsdom 30 + Testing Library. Setup file is `src/test/setup.ts` (SVG polyfills for jsdom) |
| E2E | Playwright 1.64 (Chromium). Builds the app and serves `vite preview` on port **4174** |
| Deploy | `gh-pages -d dist` |

> TypeScript is pinned to `~6.0.x` because typescript-eslint 8.72 supports TypeScript below 6.1 only. Don't bump it until typescript-eslint does.

## Commands
```bash
npm run dev        # http://localhost:5173/ (landing) and http://localhost:5173/app/ (app)
npm run build      # tsc -b && vite build
npm run typecheck  # tsc -b
npm run lint       # eslint .
npm test           # vitest run (unit + integration)
npm run test:coverage  # vitest with v8 coverage (text + html in ./coverage, git-ignored)
npm run test:e2e   # playwright (builds, then serves preview on :4174)
npm run test:all   # typecheck + lint + vitest + e2e. Run this before calling work done.
```

## Layout
```
index.html                 # Marketing landing page at / (hero, interactive layout preview, features, CSV schema, FAQ)
app/index.html             # Interactive SPA shell at /app/
src/
  App.tsx                  # App shell: grid of <TopBar> + chart area (no sidebar), dialogs, all state
  App.test.tsx             # Integration tests (real d3 render in jsdom)
  main.tsx                 # React entry point for /app/
  landing.ts               # Progressive enhancement for / (theme sync, layout preview, sample-team launcher, CSV copy/download)
  landing.css              # Dark & light theme styles for the / landing page
  mascot/                  # Stick figure on the landing page: stickman.js (rig copied from the YearGreetings project), stickman.d.ts, mascot.ts
  indexHtml.test.ts        # Checks pre-paint theme scripts, Google Fonts, SEO metadata, JSON-LD, manifest, sitemap, and llms.txt across / and /app/
  types.ts                 # Member, SavedChart, Layout ('top'|'left'|'bottom'|'right'), Theme ('dark'|'light')
  index.css                # Design tokens + all styles. Dark theme = :root, light theme = [data-theme="light"]
  d3-org-chart.d.ts        # Hand-written typings for the chart library's fluent API
  components/
    OrgChartWrapper.tsx    # The only place that touches d3-org-chart
    Dialog.tsx             # Shared accessible modal shell: focus trap, Escape/backdrop close, focus restore, [data-autofocus]
    MemberForm.tsx         # Add/edit member form rendered as a Dialog (parent select excludes self and descendants)
    Modal.tsx              # Prompt/confirm/alert modal built on Dialog
    TopBar.tsx             # <header class="topbar">: brand, chart picker, icon-button groups, search slot, layout/theme segments, Add Member
    SearchBox.tsx          # Search combobox (owns query/open state; App keys it by chart id so it resets on chart switch)
    Tooltip.tsx            # Portal tooltip (hover + keyboard focus), clamped 8px inside the viewport
  lib/                     # Pure, unit-tested logic
    tree.ts                # IDs, descendants, cascade delete, validateHierarchy (cycles, roots, orphans, dupes), normalizeMember
    csv.ts                 # RFC-4180 parse, export, exportFilename (local date); headers: id,parentId,name,role,imageUrl,details
    html.ts                # escapeHtml, renderDetails (DOMPurify), safeImageUrl, initials avatar fallback; memoizeBounded caches the pure, per-render helpers
    nodeTemplate.ts        # Node HTML (300x250), renderExpandButton, placeholderBullets
    perch.ts               # Mascot geometry: which ledge to jump to and the jump arc
    seo.ts                 # Flagship document title and "%s — Org Chart" title template
    image.ts               # fileToAvatar: crops and shrinks an upload to a small JPEG data URL
  storage.ts             # localStorage keys, tolerant load (corrupt JSON gets backed up), saveCharts / saveCurrentChartId (separate writes), theme/layout persistence
public/                    # Brand icons, 1200x630 social cards + alt text, manifest.webmanifest, robots.txt, sitemap.xml, llms.txt, llms-full.txt, _headers (canonical: https://chart.cend.in/app/)
e2e/orgchart.spec.ts       # Playwright suite: uses actual.csv (48 members), plus contrast checks per theme
actual.csv                 # Sample real-world data used by the e2e tests
```

## Data model and persistence
- `Member { id, parentId ('' for root), name, role, imageUrl?, details? }`. The tree must have exactly **one root**.
- `imageUrl` is an http(s) URL or, for uploads, a `data:image/jpeg` thumbnail made by `lib/image.ts` (128px square). Never store an original file: localStorage is about 5 MB in total.
- localStorage keys (in `storage.ts`):
  - `org_viz_charts_v2`: the saved charts.
  - `org_viz_current_id`: which chart is open.
  - `theme`: the saved theme.
  - `org_viz_layout`: the saved layout.
- If `org_viz_charts_v2` is corrupt, it is copied to `org_viz_charts_v2_corrupt_backup` and the defaults load.
- Autosave runs from an effect in `App` whenever `charts` changes. `saveCharts` and `saveCurrentChartId` are separate on purpose: switching charts must not re-serialise every chart.
  - If a save fails (quota full, storage blocked), a "Changes Not Saved" alert opens **once per failure streak**. Don't turn that into a per-edit popup, and don't swallow the return value.
  - Autosave is immediate, not debounced: a debounce can lose the last edit when the tab closes.
- `App` listens for the `storage` event and adopts the charts another tab saved (skipped when identical, so there's no redraw or ping-pong). Without this, the next autosave would overwrite the other tab's work. Each tab keeps its own current chart.
- `loadTheme()` returns `'light'` only if `'light'` is saved. Any other value, including the retired `'aura'`, falls back to `'dark'`.
- `index.html` has an inline classic `<script>` that sets `data-theme="light"` before first paint (otherwise light-theme users get a dark flash until React mounts). It reads the literal key `'theme'`: **keep it in sync with `THEME_KEY`** (`indexHtml.test.ts` fails if it drifts).
- Fonts: Poppins comes from a `<link>` in `index.html` with weights 400/500/600/700 only. It is deliberately not a CSS `@import` (render-blocking chain). If the CSS starts using another weight, add it to that URL.

## Theming rules
- There are exactly two themes: **Dark** (`:root`) and **Light** (`[data-theme="light"]` on `<html>`). Don't add a third without being asked.
- Dark is neutral charcoal with a violet/blue background glow, raised grey buttons, pill controls and large-radius cards (inspired by a minimal social UI kit). Its shapes and effects live in the `:where(:root:not([data-theme="light"]))` block at the end of `index.css`; keep them out of the light theme.
- Chart colors come from CSS variables:
  - `--node-bg`, `--node-border`, `--node-role-color`, `--node-accent`, `--node-shadow`
  - `--link-color`, `--link-highlight`
  - `--expand-btn-bg`, `--expand-btn-border`, `--expand-btn-color`
- d3-org-chart hard-codes its own colors. `OrgChartWrapper` overrides them in three places:
  - `.linkUpdate` sets inline `style.stroke` from computed CSS variables. SVG presentation attributes can't take `var()`.
  - `.buttonContent` uses `renderExpandButton` (themed `.org-expand-btn`).
  - `.nodeUpdate` removes the library's pink `node-rect` highlight stroke. The highlight is a blue ring drawn in the node template.
- Contrast is enforced by e2e tests in both themes (WCAG minimums):

  | Element | Minimum ratio |
  |---|---|
  | Name | 7 |
  | Role and details | 4.5 |
  | Expand button | 4.5 |
  | Links | 3 |
  | Card border | 1.3 |

  Any color change must keep these tests passing.
- Cards are glass: a translucent `--node-bg` plus a `--node-sheen` gradient over the colour glows in `--bg-gradient`. The contrast e2e test checks text against every glow.
  - **Never put `backdrop-filter` on a card.** WebKit paints it at the SVG's top left, away from its links. A blur over the smooth canvas would not be visible anyway.

## Top navigation bar
- The bar is glass (45% opaque + `backdrop-filter`). The chart SVG is `overflow: visible`, so panned cards show through behind it; the chart area itself still starts below the bar, so fit never hides anything. Keep `.app-container` on `overflow: clip`.
- There is **no sidebar**. Every control lives in `TopBar` (left → right):
  1. Brand: the app icon (`public/icon.svg`, loaded via `import.meta.env.BASE_URL`) and an h1 "Org Chart".
  2. Chart picker `#chart-select` ("Select Active Chart").
  3. Chart group: New chart, Rename chart (prompt dialog pre-filled with the current name), Delete chart.
  4. Search, in the centre column.
  5. View group: Expand all, Collapse all, Fit to screen, Full screen.
  6. Layout segment (`aria-pressed`): Top / Left / Right / Bottom, each a rotated Network glyph.
  7. Data group: Import CSV (a label wrapping `data-testid=csv-input`), Export CSV (disabled when empty), Save changes.
  8. Theme segment: Dark / Light.
  9. Primary `#add-member-btn`.
- Icon buttons carry an `aria-label` that matches their tooltip title. Tooltips use `position="bottom"`.
- The default-manager hint is the Add Member button's accessible description: `aria-describedby` → `#add-member-hint` (`data-testid=add-parent-hint`).
- Responsive breakpoints:
  - 1420px: the brand name and the Add label hide.
  - 1240px: search moves to a second row.
  - 1000px: compact layout.
  - The chart picker has a fixed width so long names cannot widen the bar. The e2e overflow test covers both sides of each breakpoint.
- In full screen the top bar is hidden. The floating "Exit full screen" button restores it.
- e2e checks that the bar stays on one row at 1440px without overflow, and that tooltips stay inside the window.

## Landing page mascot
- A stick figure perches on the elements listed in `PERCHES` (`mascot/mascot.ts`) and leaps to one in view as the reader scrolls. Decorative: `pointer-events: none`, `aria-hidden`.
- `styleFor` (`lib/perch.ts`) picks the pose: moonwalks on wide things, swings by one or both hands under small thin ones, sits on the rest.
- Poses must obey physics (the user asked): he hangs only by his hands, with his weight below the grip (`HANGS`), never by his feet.
- Keep it quiet: no waving or attention-seeking gestures while idle (the user asked). Shirt is orange in both themes.
- Loaded lazily after `load` (it brings GSAP), and not at all with `prefers-reduced-motion: reduce`. It must never reach the `/app/` bundle.
- `mascot/stickman.js` is a plain-JS copy of another project's rig (only change: the added `armLen` parameter); change poses in `mascot.ts`, not the rig. Create it with `groundY: 0` (its default is 700).
- Its layer covers `body` with `overflow: clip`, so it scrolls with the page and can't widen it.

## d3-org-chart gotchas
- The library **mutates the data objects** you give it. Always pass copies (the wrapper already does).
- `_expanded` means "this card is visible" when the library rebuilds the tree, but its collapse button also clears it on the collapsed card. Call `syncExpandedFlags` before anything that rebuilds (data/layout change, highlight), or collapsed cards vanish.
- d3-zoom claims all wheel events. The wrapper stops them over scrollable `.org-node__details` so details can scroll.
- A newly loaded chart (app start or chart switch) is framed by `frameChart`: fit to the view, capped at 100% zoom. The "Fit to screen" button may still enlarge.
  - Never fit a 0px container: the zoom becomes `scale(0)` and the chart is invisible. WebKit can run the app before the stylesheet applies, so the frame waits for the `ResizeObserver` (`needsFrameRef`).
- Safari paints card HTML (inside `foreignObject`) badly:
  - No CSS `transform` on anything in a card (the chevron was lost). Use the SVG `transform` attribute.
  - No paint outside the card's box (outer `box-shadow` leaves smears while panning). Use `inset` shadows.
- `OrgChartWrapper` takes a `chartId` prop. When it changes, the wrapper clears the chart (`data([]).render()`), drops all per-node state and calls `frameChart`.
  - Why: when every node leaves at once, d3's exit animation reads the old root's missing parent and logs `translate(NaN,NaN)` (one console error per node); same ids across charts would also inherit collapsed state; and the new chart would keep the old pan/zoom (it can look tiny or off-screen).
  - Pass something that identifies the chart, not the data.
- Every `chart.render()` / `update()` rewrites the HTML of **all** cards (d3's `restyleForeignObjectElements`), about 185 ms per call at 1200 members. Don't call it when you don't have to:
  - Resizing only updates `chart.svgWidth/svgHeight` plus the `<svg>` `width`/`height` attributes (no `render()`).
  - `highlightNode` clears the `_highlighted` flags itself and renders **once**. `clearHighlighting()` renders too, so it's only used for "clear".
- Per-node `_expanded` and `_highlighted` flags are carried over by id when `data` changes (edits don't collapse the tree or drop the search highlight).
- `chart.duration(0)` is set when the user prefers reduced motion, because d3's JS transitions ignore the CSS rule.
- `chart.center()` doesn't exist. Use `setCentered(id).render()` or the fit/zoom APIs.
- When you use a new library method, add it to `src/d3-org-chart.d.ts`.
- `details` may not carry `data-*` attributes (`ALLOW_DATA_ATTR: false`): chart actions are wired through them.
- Node content is an HTML string. **Escape everything** with `escapeHtml`, render `details` only through `renderDetails`, and check image URLs with `safeImageUrl`.
- Collapse/expand state must survive edits. The wrapper preserves `_expanded` across re-renders, and the e2e tests cover this.

## Testing gotchas
- Every behaviour change needs a test in the same change. When behaviour is removed, delete the tests that covered it (don't leave tests for unreachable paths).
  - Components have colocated unit tests: `Dialog`, `Modal`, `MemberForm`, `TopBar`, `SearchBox` and `Tooltip` each have a `*.test.tsx`.
  - App flows are covered in `App.test.tsx`; real-browser checks are in `e2e/`.
  - Keep `Dialog`, `Modal`, `MemberForm`, `TopBar`, `SearchBox` and `Tooltip` at 100% line coverage.
- Tooltip clamping tests mock `getBoundingClientRect` and stub `innerWidth`.
- In jsdom tests, click chart nodes with `fireEvent.click`, not `user.click`. `d3-drag` needs `event.view`.
- Every e2e test fails if the browser console logs an error.
- After reinstalling `node_modules`, restart the dev server.
- Any remaining `npm audit` warnings come only from the `gh-pages` dev dependency.

## Conventions
- Keep logic pure and in `src/lib/*`, with a colocated `*.test.ts`. Components stay thin.
- Use functional `setState` updates for anything derived from previous state.
- Use the `Modal` component instead of `alert`/`confirm`. Generate IDs with `crypto.randomUUID`.
- All forms are modal dialogs built on `Dialog`. Nothing is edited inline.
  - App state `memberDialog` is `{ mode: 'add' } | { mode: 'edit', id } | null`.
  - Clicking a chart node only sets the default manager (exposed as the Add Member button's description). It does not open a dialog.
  - Dialogs close on a successful submit. They stay open and show the error when validation fails.
  - Tests find the dialogs by role and name ("Add New Member", "Edit Member") or by test ID (`add-member-form`, `edit-member-form`).
- Give every interactive element a stable accessible name or ID, because the tests query by role and name.
- `SearchBox` is an ARIA combobox: ArrowUp/Down move the active option (`aria-activedescendant`, wraps), Enter picks the active one (or the first), Escape clears, and the list closes when focus leaves the control.
  - The listbox's `onMouseDown={preventDefault}` is load-bearing: it keeps focus in the input so the blur handler doesn't close the list before the click lands (Safari doesn't focus buttons on click).
- `Tooltip` closes on Escape (WCAG 1.4.13).
- Page zoom is locked on mobile (viewport tag, `lib/zoomLock.ts`, `touch-action: manipulation` on controls only). Chart pinch zoom is d3's and still works.
- Only memoize pure functions with `memoizeBounded` (`renderDetails`, `initialsAvatar`). The cache holds the output string, so the function must depend on nothing but its argument.
- Keep the existing visual language (Poppins, node layout; lavender accent in Dark, blue in Light) unless asked to change it.
- The placeholder bullets in nodes (`placeholderBullets`) are intentional for now. Removing them is a product decision.
- Don't commit or push unless the user asks.

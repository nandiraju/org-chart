# AGENTS.md — Org Chart project memory

This is the project's working memory for AI agents. **Read it before you change anything. Update it in the same change whenever the architecture, conventions, commands or gotchas change.**

## What this is
- An interactive org chart editor: React 19 SPA, client-side only, no backend.
- Deployed to GitHub Pages under the base path `/org-chart/`.
- Renders the tree with the open-source **d3-org-chart** library.
- Users can:
  - Add, edit and delete members (deleting cascades to their reports).
  - Keep several named charts.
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
npm run dev        # http://localhost:5173/org-chart/
npm run build      # tsc -b && vite build
npm run typecheck  # tsc -b
npm run lint       # eslint .
npm test           # vitest run (unit + integration)
npm run test:e2e   # playwright (builds, then serves preview on :4174)
npm run test:all   # typecheck + lint + vitest + e2e. Run this before calling work done.
```

## Layout
```
src/
  App.tsx                  # App shell: sidebar (charts, members, search, layout, theme, CSV), modals, state
  App.test.tsx             # Integration tests (real d3 render in jsdom)
  main.tsx
  types.ts                 # Member, SavedChart, Layout ('top'|'left'|'bottom'|'right'), Theme ('dark'|'light')
  index.css                # Design tokens + all styles. Dark theme = :root, light theme = [data-theme="light"]
  d3-org-chart.d.ts        # Hand-written typings for the chart library's fluent API
  components/
    OrgChartWrapper.tsx    # The only place that touches d3-org-chart
    MemberForm.tsx         # Add/edit form (parent select excludes self and descendants)
    Modal.tsx              # Confirm/alert modal (Escape and backdrop cancel)
    Tooltip.tsx            # Portal tooltip (hover + keyboard focus)
  lib/                     # Pure, unit-tested logic
    tree.ts                # IDs, descendants/ancestors, cascade delete, validateHierarchy (cycles, roots, orphans, dupes), normalizeMember
    csv.ts                 # RFC-4180 parse, export; headers: id,parentId,name,role,imageUrl,details
    html.ts                # escapeHtml, renderDetails (DOMPurify), safeImageUrl, initials avatar fallback
    nodeTemplate.ts        # Node HTML (300x250), renderExpandButton, placeholderBullets
    storage.ts             # localStorage keys, tolerant load (corrupt JSON gets backed up), theme/layout persistence
e2e/orgchart.spec.ts       # Playwright suite: uses actual.csv (48 members), plus contrast checks per theme
actual.csv                 # Sample real-world data used by the e2e tests
```

## Data model and persistence
- `Member { id, parentId ('' for root), name, role, imageUrl?, details? }`. The tree must have exactly **one root**.
- localStorage keys (in `storage.ts`):
  - `org_viz_charts_v2`: the saved charts.
  - `org_viz_current_id`: which chart is open.
  - `theme`: the saved theme.
  - `org_viz_layout`: the saved layout.
- If `org_viz_charts_v2` is corrupt, it is copied to `org_viz_charts_v2_corrupt_backup` and the defaults load.
- `loadTheme()` returns `'light'` only if `'light'` is saved. Any other value, including the retired `'aura'`, falls back to `'dark'`.

## Theming rules
- There are exactly two themes: **Dark** (`:root`) and **Light** (`[data-theme="light"]` on `<html>`). Don't add a third without being asked.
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
- Nodes use solid backgrounds. Don't add `backdrop-filter` or transparency, because it hurts readability over the links.

## d3-org-chart gotchas
- The library **mutates the data objects** you give it. Always pass copies (the wrapper already does).
- `chart.center()` doesn't exist. Use `setCentered(id).render()` or the fit/zoom APIs.
- When you use a new library method, add it to `src/d3-org-chart.d.ts`.
- Node content is an HTML string. **Escape everything** with `escapeHtml`, render `details` only through `renderDetails`, and check image URLs with `safeImageUrl`.
- Collapse/expand state must survive edits. The wrapper preserves `_expanded` across re-renders, and the e2e tests cover this.

## Testing gotchas
- In jsdom tests, click chart nodes with `fireEvent.click`, not `user.click`. `d3-drag` needs `event.view`.
- Every e2e test fails if the browser console logs an error.
- After reinstalling `node_modules`, restart the dev server.
- Any remaining `npm audit` warnings come only from the `gh-pages` dev dependency.

## Conventions
- Keep logic pure and in `src/lib/*`, with a colocated `*.test.ts`. Components stay thin.
- Use functional `setState` updates for anything derived from previous state.
- Use the `Modal` component instead of `alert`/`confirm`. Generate IDs with `crypto.randomUUID`.
- Give every interactive element a stable accessible name or ID, because the tests query by role and name.
- Keep the existing visual language (Poppins, node layout, blue accent) unless asked to change it.
- The placeholder bullets in nodes (`placeholderBullets`) are intentional for now. Removing them is a product decision.
- Don't commit or push unless the user asks.

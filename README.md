# Pharma360 ERP frontend

Pharma360 is a static React + TypeScript pharmacy operations frontend, built with Vite. It includes a dashboard, point of sale, medicines and batch inventory, purchasing and suppliers, customers and prescription references, returns, finance and reports, team and branch records, notifications, profiles, and session settings.

## Scope and data behavior

This is deliberately a **frontend-only, in-memory session application**:

- No backend, database, external authentication, passwords, authorization service, fake API, or shared-record synchronization is included.
- Application records live only in React memory. Refreshing or closing the tab clears unsaved work.
- There is no `localStorage`, `sessionStorage`, IndexedDB, application cookie, service worker, offline mode, or PWA persistence.
- JSON export/import transfers a session snapshot only. It does not create permanent storage or synchronization.
- Demo records are opt-in, visibly marked as samples, and cannot be silently mixed with session-created records.
- Employee and access-role labels are organizational labels only; they do not authenticate users or enforce permissions.

The application is suitable for exploring the frontend and its workflows. It is not represented as a production multi-user ERP system.

## Quick start

Requirements: Node.js 20.19+ or 22.12+ and npm. Node 22 LTS is recommended.

```bash
npm ci
npm run dev -- --port 5175 --strictPort
```

Open the local Vite URL. Choose **Open Pharma360** to enter an empty session. Add a business identity under **System → Business Profile**, or explicitly choose **System → Settings → Demo Data → Load Demo Data** to explore with flagged sample records.

## Checks and production build

```bash
npm run typecheck
npm test
npm run qa:static
npm run build
```

The build writes static files to `dist/`. To preview that exact output locally:

```bash
npm run preview -- --port 4176 --strictPort
```

## Browser QA

The Playwright suites default to `http://127.0.0.1:5175`. Set `PHARMA360_URL` to test another server, including the production preview.

```bash
node qa/browser.mjs
node qa/workflows.mjs
node qa/advanced-workflows.mjs
node qa/smoke.mjs
node qa/responsive.mjs
node qa/accessibility.mjs
```

For example, against the production preview:

```bash
PHARMA360_URL=http://127.0.0.1:4176 node qa/browser.mjs
PHARMA360_URL=http://127.0.0.1:4176 node qa/accessibility.mjs
```

If Chromium is not already installed for Playwright, run `npx playwright install chromium` first. The accessibility suite uses `@axe-core/playwright`.

### Verified on 29 December 2026

- TypeScript checks passed for the application and Vite configuration.
- **23/23** domain tests passed.
- Production build passed with **42 Vite modules**.
- `npm audit` reported **0 vulnerabilities**.
- Static architecture and local-asset guard passed.
- Production browser checks: **8/8** entry/navigation/session checks, **4/4** workflow checks, **4/4** advanced workflow checks, **32/32** smoke checks, **25/25** responsive checks, and **20/20** accessibility checks.
- All 18 application routes and 11 report types rendered; local images and the logo returned HTTP 200.
- All 18 modules were checked at 390 px without page-level horizontal overflow; dashboard layouts were also checked at 820, 1024, 1440, and 1920 px.
- Automated WCAG A/AA scans passed for the entry screen, 13 main screens, and two dialog types. Keyboard focus containment, focus restoration, mobile drawer behavior, and the skip link were also tested.

See [`qa/QA-REPORT.md`](qa/QA-REPORT.md) for the exact scope and limitations.

## Vercel static hosting

`vercel.json` contains two SPA rewrites: `/app` and `/app/:path*` both resolve to `/index.html`. Public assets are not rewritten to the application shell.

For a self-managed Vercel project, import the source repository and use:

- **Framework preset:** Other or Vite
- **Install command:** `npm ci`
- **Build command:** `npm run build`
- **Output directory:** `dist`

No hosted Vercel deployment has been performed in this workspace. Hosting the static files does not add persistence, authentication, or synchronization.

### Pause/resume availability

The app probes the existing `/` URL with a lightweight `HEAD` request (`cache: "no-store"`, cache-busting query) every 15 seconds, retries every 5 seconds after a network error, and also re-checks on focus, visibility, page restore, and browser-online events. A non-2xx response means Paused and immediately shows a full-screen white access-expired screen in place of the whole application. A successful response means Active and restores the complete application without a refresh. Network errors (offline, timeout) never change a confirmed state: three consecutive failures are required before an undetermined session is allowed to load, and they never pause or resume an open session. HTML and SPA routes use `Cache-Control: no-cache, no-store, must-revalidate`.

This is an availability aid, not a security boundary or a way to unload already-running JavaScript. The probe relies on Vercel's documented paused response and cannot override Vercel's own CDN cache policy. A tab running an older cached bundle must load the updated app once while Vercel is live to gain this behavior. A browser error page created while the deployment is paused cannot execute the monitor to recover itself after resume; new navigation after resume works normally. Automatic recovery of that specific error page would require additional platform or browser infrastructure, which is not introduced here. No hosted Vercel pause/resume test has been performed.

## Source layout

- `src/App.tsx` — route shell, entry flow, global search, notifications, and profile menus.
- `src/Sidebar.tsx` — single expandable black navigation with mobile drawer and keyboard support.
- `src/EntryScreen.tsx` — welcome screen and local pharmacy artwork.
- `src/state.tsx` — React in-memory state provider; no browser persistence.
- `src/domain.ts`, `src/types.ts` — domain calculations, validation, demo separation, and JSON session import/export.
- `src/modules/` — business workflows and administrative views.
- `src/components.tsx`, `src/styles.css`, `src/constants.ts` — shared UI, responsive styling, and navigation metadata.
- `src/domain.test.ts` — domain regression tests.
- `public/` — local logo and pharmacy images.
- `qa/` — browser, responsive, accessibility, smoke, and static-architecture checks.
- `vercel.json` — static SPA route configuration.

## Data controls

- **Load Demo Data:** explicit only; repeated loading is idempotent and genuine records are protected.
- **Remove Demo Data:** removes only flagged sample records after confirmation.
- **Clear All Data:** clears business records, profiles, branches, transactions, inventory, and session activity while preserving application preferences.
- **Reset All Data:** restores the initial application state after strong confirmation.
- **Export / Import:** downloads or validates a JSON session snapshot; importing replaces the current in-memory session.

A real production ERP would require a separately approved secure backend, database, authentication/authorization design, persistence and synchronization architecture, and operational/security review. None of those components is included here.

# Pharma360 QA report

**Final verification date:** 29 December 2026  
**Application:** Pharma360 React/TypeScript static frontend  
**Architecture:** Vercel-deployable static files with genuine in-memory session state only

## Scope and honesty

This report covers the explicitly limited frontend implementation. It does not claim permanent shared records, secure multi-user authentication, cross-device synchronization, offline/PWA behavior, browser persistence, or production-ready multi-user ERP behavior. No hosted Vercel deployment, Windows-specific run, exhaustive cross-browser matrix, load test, or real multi-user security/concurrency test was performed.

## Final automated results

All browser results below were run sequentially against the fresh production preview at `http://127.0.0.1:4176` after the final source build.

| Check | Result |
|---|---|
| `npm run typecheck` | Passed for `tsconfig.app.json` and `tsconfig.node.json` |
| `npm test` | Passed: **23/23** domain tests |
| `npm run build` | Passed: **42 Vite modules** transformed; production files generated in `dist/` |
| `npm run qa:static` | Passed: prohibited storage/network/service-worker/password patterns absent; local assets and Vercel rewrites validated |
| `npm audit --audit-level=high` | Passed: **0 vulnerabilities** |
| `node qa/browser.mjs` | Passed: **8/8** entry, navigation, demo, menu, confirmation, reset, and refresh checks; no captured browser errors |
| `node qa/workflows.mjs` | Passed: **4/4** partial receipt, returns/credit, profile, and prescription workflow checks; no captured browser errors |
| `node qa/advanced-workflows.mjs` | Passed: **4/4** split payment, credit collection, demo/genuine separation, and demo-operation checks |
| `node qa/smoke.mjs` | Passed: **32/32** checks covering all **18** application routes, **11** report types, local assets, and absence of external application requests |
| `node qa/responsive.mjs` | Passed: **25/25** checks; all **18** modules at 390 px, dashboard at 820/1024/1440/1920 px, and mobile drawer behavior |
| `node qa/accessibility.mjs` | Passed: **20/20** checks; WCAG A/AA scans on the entry screen, **13** main screens, and **2** dialog types, plus keyboard and skip-link checks |

The browser suites listen for page errors and console errors. “No captured browser errors” refers to those listeners, not to a comprehensive browser security or compatibility audit.

## Functional coverage exercised

- Empty initial session and explicit demo loading.
- Single expandable black sidebar, collapsed-group navigation, keyboard controls, and mobile drawer.
- Dashboard KPIs, analytics, search, notifications, and profile menus using session data.
- POS checkout, split tenders, incomplete-total rejection, credit allocation, stock sale movements, and payment labels.
- Customer credit as non-cash, collection, and related finance handling.
- Partial purchase receipts preserving remaining quantities.
- Sale and purchase returns, cumulative return limits, and non-cash supplier credits.
- Personal and business profile updates reflected in the application identity.
- Prescription reference review without a pharmacist-verification gate.
- Demo records kept separate from genuine records; demo operations remain in Settings.
- Independent **Remove Demo Data**, **Clear All Data**, and **Reset All Data** confirmations.
- Refresh clearing the in-memory session without browser persistence.
- All 18 navigation routes and all 11 report types rendering from empty and demo sessions.
- Local logo and pharmacy images loading successfully.

## Visual and responsive review

Final screenshots were regenerated for the entry screen, desktop dashboard, mobile dashboard, purchases, and returns. The layouts were inspected at phone and desktop widths. Wide data tables use intentional internal horizontal scrolling on small screens; the page itself does not overflow horizontally.

This is not a claim of exhaustive visual QA across every screen, browser, device, content length, or localization.

## Accessibility review

The automated scans use `@axe-core/playwright` with WCAG 2 A/AA and 2.1 A/AA tags. They passed for:

- The welcome/entry screen.
- Dashboard, POS, medicines, inventory, purchase orders, customers, prescriptions, returns, finance, reports, settings, personal profile, and business profile.
- Purchase-order and confirmation dialogs.

Additional keyboard checks passed for dialog focus containment and restoration, mobile drawer focus containment and Escape behavior, focus restoration to the menu button, and the skip link to `#main-content`.

## Production and static checks

- `/`, `/app/dashboard`, and `/app/pos` returned HTML 200 from the production preview.
- `/logo.svg` returned SVG 200.
- `/images/pharmacy-entry.jpg` and `/images/pharmacy-hero.jpg` returned JPEG 200.
- The preview host returned HTTP 200 with the explicit `preview.e2b.app` Host header.
- `vercel.json` contains exactly two rewrites: `/app` and `/app/:path*`, both to `/index.html`; there is no catch-all asset rewrite.
- The static guard scanned application source and public files for browser persistence, network clients, service workers, password fields, and the removed `fetchPriority` prop. No prohibited matches were found.

## Not tested / limitations

- No Windows-specific installation or browser verification.
- No Firefox, Safari, Edge, or other complete cross-browser matrix.
- No hosted Vercel deployment or production-domain test; Vercel configuration and local SPA fallback behavior were checked locally only.
- No exhaustive load/performance test, penetration test, or real multi-user concurrency test.
- Data is lost on reload/tab close unless the user exports it; re-import is session-only and does not provide synchronization.
- Employee/access-role labels do not authenticate users or enforce permissions.
- JSON import is session validation, not a permanent database import facility.

## Reproduction

From the extracted source directory:

```bash
npm ci
npm run typecheck
npm test
npm run qa:static
npm run build
```

For browser QA, start a development server and ensure Playwright Chromium is installed:

```bash
npm run dev -- --port 5175 --strictPort
npx playwright install chromium # only if Chromium is not already installed
node qa/browser.mjs
node qa/workflows.mjs
node qa/advanced-workflows.mjs
node qa/smoke.mjs
node qa/responsive.mjs
node qa/accessibility.mjs
```

Or test the built application:

```bash
npm run preview -- --port 4176 --strictPort
PHARMA360_URL=http://127.0.0.1:4176 node qa/browser.mjs
PHARMA360_URL=http://127.0.0.1:4176 node qa/workflows.mjs
PHARMA360_URL=http://127.0.0.1:4176 node qa/advanced-workflows.mjs
PHARMA360_URL=http://127.0.0.1:4176 node qa/smoke.mjs
PHARMA360_URL=http://127.0.0.1:4176 node qa/responsive.mjs
PHARMA360_URL=http://127.0.0.1:4176 node qa/accessibility.mjs
```

The QA scripts default to `http://127.0.0.1:5175` unless `PHARMA360_URL` is set.

## Release decision

Passed for the explicitly limited local static-frontend scope and source packaging. **Not approved or represented as a production multi-user ERP deployment.** A backend and security architecture would require separate user approval and implementation before permanent shared records or real authentication could be offered.

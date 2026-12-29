# Pharma360 frontend — implementation summary

## Delivered architecture

Pharma360 is a React 18, TypeScript, and Vite single-page application designed for static hosting. The current interface uses a welcome entry screen and one expandable black navigation sidebar, with a mobile drawer and a responsive off-white/white/grey workspace.

The application intentionally implements **genuine in-memory session operations only**. It does not include a backend, database, SQL/MySQL, external persistence service, fake API, real authentication, permanent shared records, cross-device synchronization, offline mode, PWA installation, or browser-persistent application storage. It is not a production-ready multi-user ERP system.

The initial session is empty. Business and personal profiles are edited locally. Demo records require an explicit **Load Demo Data** action, are marked as samples, and are protected from silent mixing with session-created records. **Remove Demo Data**, **Clear All Data**, and **Reset All Data** are separate confirmed operations.

No application data is written to `localStorage`, `sessionStorage`, IndexedDB, cookies, or another browser-persistent store. Refreshing or closing the tab clears unsaved work. JSON export/import is a session-transfer mechanism, not permanent storage or synchronization.

## Functional implementation

- **Dashboard:** session metrics, sales and purchase analytics, inventory distribution, recent activity, expiry warnings, low-stock indicators, and quick actions.
- **POS / billing:** medicine search, quantity and branch selection, discounts and taxes, split tenders, held bills, customer credit validation and collection, receipts, and stock sale movements.
- **Medicines and inventory:** catalog management, branch stock, batch and expiry controls, goods receipts, adjustments, segregation, transfers, and searchable/exportable stock-movement history.
- **Purchasing and suppliers:** purchase orders, partial receipts with remaining quantities, supplier payables, and method-aware payments.
- **Customers and prescriptions:** customer history, credit limits and collection, prescription references with `recorded`, `reviewed`, and `dispensed` statuses.
- **Returns:** sale and purchase returns, cumulative return limits, refund handling, and non-cash supplier credit handling.
- **Finance and reports:** cashbook entries, receivables/payables, balances, and sales, purchases, profit, stock, expiry, supplier, customer, branch, tax, activity, and valuation reports.
- **Organization and administration:** team and branch records, notifications, settings, personal profile, and business profile. Role labels do not provide authentication or authorization.
- **Data controls:** explicit demo loading/removal, clear/reset operations, JSON export, and validated JSON import.

## Interface and accessibility

- One navigation model is defined in `src/constants.ts`; every application module appears once.
- Collapsed navigation groups open their submenu on click or keyboard activation.
- The mobile drawer supports Escape, focus containment, focus restoration, and automatic close after navigation.
- Dialogs trap Tab focus, support Escape, and restore focus to the triggering control.
- A skip link moves keyboard users to the main content.
- Text colors, placeholders, warning colors, and focus indicators were adjusted for WCAG A/AA contrast.
- Local pharmacy artwork is used for the entry screen and dashboard; no external font, image, or API dependency is required at runtime.

## Source layout

- `src/App.tsx` — application shell, route handling, entry flow, global search, notifications, and profile menus.
- `src/Sidebar.tsx` — single expandable navigation and accessible mobile drawer.
- `src/EntryScreen.tsx` — welcome screen.
- `src/state.tsx` — React in-memory state provider.
- `src/domain.ts` — calculations, validation, demo/genuine separation, import/export, ledger and stock-movement reconstruction, and data controls.
- `src/types.ts` — application and domain types.
- `src/modules/` — dashboard, POS, inventory, operations, finance, reports, administration, and settings UI.
- `src/components.tsx`, `src/styles.css`, `src/constants.ts` — shared UI, responsive styling, and navigation metadata.
- `src/domain.test.ts` — domain regression tests.
- `public/` — local logo and pharmacy images.
- `qa/` — Playwright workflows, smoke/responsive/accessibility checks, static architecture guard, and QA report.
- `vercel.json` — `/app` and `/app/:path*` SPA rewrites to `/index.html`.

## Verification

See [`qa/QA-REPORT.md`](qa/QA-REPORT.md) for exact commands and results as of **29 December 2026**. The final production-preview run passed TypeScript, **23/23** domain tests, a **42-module** build, static architecture checks, all six browser suites, responsive checks, and automated accessibility checks. No hosted Vercel deployment, Windows-specific run, exhaustive cross-browser matrix, load test, or real multi-user security/concurrency test was performed.

The final source archive is `/home/user/pharma360-source.zip`. It excludes dependencies, production output, caches, build metadata, logs, credentials, and QA screenshots. The archive is created only after the final verification pass.

## Operational limitation

A static frontend cannot provide permanent shared records or secure multi-user authentication while browser application storage and external backend services are prohibited. A later real ERP deployment would require a separately approved secure backend, database, authentication/authorization design, persistence and synchronization architecture, and operational/security review. None of those components is included or implied by this frontend.

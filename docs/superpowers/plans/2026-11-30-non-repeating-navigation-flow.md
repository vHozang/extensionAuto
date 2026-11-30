# Non-Repeating Navigation Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace per-click random choice with a persisted two-phase shuffle flow: five distinct main-sidebar destinations, Home once, every visible Settings destination once, then Home and stop.

**Architecture:** A pure route-plan state machine owns phase transitions and shuffled pools; it is persisted inside `SessionState`. The content script only discovers eligible navigation links for the requested phase and executes the exact planned route, while the Side Panel records each result and stops on completion.

**Tech Stack:** Existing React 19, TypeScript, Chrome Manifest V3, Vitest, Testing Library, CRXJS/Vite.

**Spec:** `docs/superpowers/specs/2026-11-30-shopify-safe-auto-navigation-design.md`

## Global Constraints

- One navigation step every 20,000 ms while the Side Panel remains open.
- Main phase visits five distinct visible top-level sidebar destinations, excluding Home, Settings, app/action entries, and content controls.
- After the fifth main destination, navigate Home exactly once, then enter Settings.
- Settings phase may navigate Plan, Billing, Users, Payments, Checkout, Apps, Domains, and other visible Settings navigation destinations because only links are opened.
- Visit every Settings destination without replacement; after exhaustion return Home, log completion, and stop.
- Persist phase, remaining pool, and visited routes through browser-tab changes and Side Panel reloads.
- Never click controls inside page content, forms, overflow menus, Save/Delete/Submit/Buy actions, or unknown non-navigation elements.
- Preserve same-store validation in both background and content boundaries.

## Review Focus

- Shopify changes route order after each navigation: route keys, not DOM references, preserve the planned sequence.
- Fewer than five eligible main destinations are visible: stop with a clear error rather than repeat.
- A planned destination disappears before execution: stop fail-closed without consuming another route silently.
- Side Panel reloads halfway through either pool: resume the exact persisted pool without reshuffling or replaying visited routes.
- Settings navigation contains duplicate links or current-page links: canonical href deduplication keeps each destination to one visit.
- The operator manually reloads Shopify during a run: the persisted plan remains unchanged, content reconnection is retried for a bounded window, and a route is consumed only after successful navigation.

---

### Task 1: Persisted Route-Plan State Machine

**Files:**
- Modify: `src/shared/types.ts`
- Create: `src/shared/routePlan.ts`
- Modify: `src/shared/state.ts`
- Test: `tests/routePlan.test.ts`
- Modify test: `tests/state.test.ts`

**Interfaces:**
- Produces: `NavigationPhase = 'main' | 'main-home' | 'open-settings' | 'settings' | 'settings-home' | 'complete'`.
- Produces: `RoutePlan = { phase; remaining: PlannedRoute[]; visited: string[] }`.
- Produces: `shuffleWithoutReplacement<T>(items: T[], random?: () => number): T[]`.
- Produces: `initializeMainPlan(routes: PlannedRoute[], random?: () => number): RoutePlan` selecting exactly five distinct non-Home/non-Settings routes.
- Produces: `nextPlannedAction(plan: RoutePlan): PlannedAction` and `advancePlan(plan, result, discoveredSettings?): RoutePlan`.
- Extends `SessionState` with validated `routePlan: RoutePlan | null`.

- [ ] **Step 1: Write failing route-plan tests**

Assert deterministic random injection yields five unique main routes, then Home, then Settings; Settings pool is shuffled/deduplicated and exhausted without repetition; final action is Home followed by `complete`; fewer than five main routes produces an explicit planning error.

- [ ] **Step 2: Run focused tests and confirm failure**

Run: `npm test -- --run tests/routePlan.test.ts`
Expected: FAIL because route-plan types/functions do not exist.

- [ ] **Step 3: Implement the minimal pure state machine and persistence validation**

Use canonical same-store absolute hrefs as route identity. Fisher–Yates shuffle uses injected randomness. Never rebuild a non-empty persisted pool during restoration.

- [ ] **Step 4: Run state-machine and persistence tests**

Run: `npm test -- --run tests/routePlan.test.ts tests/state.test.ts`
Expected: PASS.

### Task 2: Phase-Aware Navigation Discovery and Exact Execution

**Files:**
- Modify: `src/shared/policy.ts`
- Modify: `src/content/navigation.ts`
- Modify: `src/content/listener.ts`
- Modify: `src/background.ts`
- Test: `tests/navigation.test.ts`
- Test: `tests/listener.test.ts`
- Test: `tests/background.test.ts`

**Interfaces:**
- Consumes: `NavigationPhase`, `PlannedRoute`, and `PlannedAction` from Task 1.
- Produces: `discoverNavigationRoutes(document, currentUrl, scope: 'main' | 'settings'): PlannedRoute[]`.
- Produces: `executePlannedNavigation(document, currentUrl, action: PlannedAction): NavigationResult`.
- Message `RUN_SAFE_NAVIGATION` carries `expectedStoreId` plus either `{ kind: 'discover'; scope }` or `{ kind: 'navigate'; href }`.

- [ ] **Step 1: Write failing phase-aware DOM and message tests**

Assert main discovery excludes Home, Settings, Apps/Add/action entries and content controls; Settings discovery includes Plan/Billing/Users/Payments/Checkout/Apps/Domains when they are visible navigation links; duplicates collapse by canonical href; exact execution refuses missing, changed, cross-store, hidden, menu, and content elements.

- [ ] **Step 2: Run focused tests and confirm failure**

Run: `npm test -- --run tests/navigation.test.ts tests/listener.test.ts tests/background.test.ts`
Expected: FAIL on missing phase-aware APIs/contracts.

- [ ] **Step 3: Implement conservative discovery and exact-route execution**

Use semantic navigation landmarks and URL shape to distinguish main versus `/settings` navigation. Permit Settings route families only in Settings scope; content controls remain excluded regardless of label.

- [ ] **Step 4: Run navigation boundary tests**

Run: `npm test -- --run tests/navigation.test.ts tests/listener.test.ts tests/background.test.ts`
Expected: PASS.

### Task 3: Side Panel Orchestration, Completion, and Packaging

**Files:**
- Modify: `src/sidepanel/App.tsx`
- Modify: `src/sidepanel/chrome.ts`
- Modify: `src/shared/state.ts`
- Modify: `src/sidepanel/styles.css`
- Test: `tests/App.test.tsx`
- Modify: `docs/verification/2026-11-30-shopify-safe-auto-navigation.md`

**Interfaces:**
- Consumes: route-plan state machine and phase-aware Chrome message contracts.
- Produces: persisted orchestration that discovers only when entering a phase, executes one planned route per 20-second cycle, records phase progress, and stops after final Home.

- [ ] **Step 1: Write failing orchestration tests**

Assert Start discovers/shuffles main routes once; each due cycle consumes exactly one route; fifth route transitions through Home and Settings; Settings discovery occurs once; Side Panel reload resumes the existing pool; manual Shopify reload causes bounded reconnect retries without consuming the planned route; final Settings exhaustion navigates Home, logs `Đã hoàn thành`, and leaves the session idle; Stop during discovery/navigation cannot re-arm.

- [ ] **Step 2: Run component tests and confirm failure**

Run: `npm test -- --run tests/App.test.tsx`
Expected: FAIL on the old one-click random orchestration.

- [ ] **Step 3: Implement the minimum orchestration and progress UI**

Show phase and visited/total progress in the existing target strip/history without redesigning the panel. Persist every plan transition before scheduling the next 20-second step.

- [ ] **Step 4: Run all tests and build**

Run: `npm test -- --run && npm run build`
Expected: all tests PASS and `dist/manifest.json` is rebuilt.

- [ ] **Step 5: Repackage the browser extension and document manual acceptance**

Recreate `shopify-safe-navigator-extension.zip` from `dist/*`. Update manual verification for the full sequence: five unique main routes → Home → Settings → every Settings route once → Home → stopped.

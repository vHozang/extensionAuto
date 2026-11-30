# Main Child Navigation Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Visit every visible child navigation destination of each of five randomized main sidebar destinations before advancing to the next main destination.

**Architecture:** Extend the persisted route plan with an active-main record and a child phase/pool. After a main route succeeds, the content script discovers only newly exposed descendants associated with that main route; the Side Panel stabilizes, shuffles, persists, and exhausts that child pool before resuming the remaining main pool. Existing pending-action persistence, canonical identity, reload reconciliation, Settings flow, and final Home/stop remain unchanged.

**Tech Stack:** Existing React 19, TypeScript, Chrome Manifest V3, Vitest, Testing Library, CRXJS/Vite.

**Spec:** `docs/superpowers/specs/2026-11-30-shopify-safe-auto-navigation-design.md`

## Global Constraints

- Select exactly five distinct main destinations without replacement.
- After each main navigation succeeds, discover every visible child navigation destination exposed beneath that main item.
- Visit the entire child pool without replacement before the next main destination; children do not count toward five mains.
- A main destination with no children advances immediately to the next main destination.
- Preserve 20-second spacing for every main, child, Home, Settings, and final Home navigation.
- Show handshake-backed ACTIVE/ĐANG KẾT NỐI/LỖI/ĐÃ DỪNG status independently from route progress.
- Clearing recent activity changes only persisted history; it never changes status, route plan, target tab, or next deadline.
- Persist active main, remaining child pool, visited child routes, and pending action before dispatch.
- Manual Shopify/Side Panel reload resumes the exact pending main or child action without duplication.
- Only visible same-store navigation anchors in the recognized sidebar are eligible; content controls remain excluded.

## Review Focus

- A child route is also a main route: exclude the five planned main roots from child pools to avoid double visits.
- Shopify leaves old collapsed descendants in the DOM: only visible descendants associated with the active main item qualify.
- Child discovery changes during expansion: require a stable canonical set or bounded empty result before advancing.
- Reload occurs after main click but before child discovery is persisted: reconcile the main URL, rediscover children, and do not click the main again.
- Child route disappears while pending: retry within the bounded DOM-ready window without consuming it; then stop fail-closed.

---

### Task 1: Hierarchical Persisted Route Plan

**Files:**
- Modify: `src/shared/types.ts`
- Modify: `src/shared/routePlan.ts`
- Modify: `src/shared/state.ts`
- Test: `tests/routePlan.test.ts`
- Test: `tests/state.test.ts`

**Interfaces:**
- Add phase `main-children` and action `{ kind: 'discover-children'; main: PlannedRoute }`.
- Extend `RoutePlan` with `activeMain: PlannedRoute | null`, `childRemaining: PlannedRoute[]`, and `childVisited: string[]`.
- Produce `beginChildPlan(plan, children, random?): RoutePlan` and transition back to main after child exhaustion.

- [ ] **Step 1: Write failing hierarchical planner tests**

Assert main success transitions to child discovery; stabilized child pool is shuffled/deduplicated; every child is visited before the next main; no-child transitions directly; pending child survives restoration; after five main+child groups the flow continues to Home.

- [ ] **Step 2: Run RED**

Run: `npm test -- --run tests/routePlan.test.ts tests/state.test.ts`
Expected: FAIL on missing hierarchy.

- [ ] **Step 3: Implement minimal hierarchical state machine and runtime validation**

- [ ] **Step 4: Run GREEN**

Run: `npm test -- --run tests/routePlan.test.ts tests/state.test.ts`
Expected: PASS.

### Task 2: Active-Main Child Discovery Boundary

**Files:**
- Modify: `src/content/navigation.ts`
- Modify: `src/content/listener.ts`
- Modify: `src/background.ts`
- Test: `tests/navigation.test.ts`
- Test: `tests/listener.test.ts`
- Test: `tests/background.test.ts`

**Interfaces:**
- Extend discover scope with `{ kind: 'discover'; scope: 'children'; mainHref: string; excludedHrefs: string[] }`.
- Produce `discoverChildRoutes(document, currentUrl, mainHref, excludedHrefs): PlannedRoute[]`.

- [ ] **Step 1: Write failing child-discovery tests**

Assert visible nested/indented sidebar links belonging to active main are included; hidden/collapsed links, unrelated main siblings, planned main roots, current main itself, content breadcrumbs, forms, menus, cross-store links, and action controls are excluded; canonical duplicates collapse.

- [ ] **Step 2: Run RED**

Run: `npm test -- --run tests/navigation.test.ts tests/listener.test.ts tests/background.test.ts`
Expected: FAIL on unsupported child discovery.

- [ ] **Step 3: Implement semantic child discovery and strict command validation**

Use DOM relationship to the active main anchor and visible sidebar structure; do not infer children from arbitrary URL depth alone.

- [ ] **Step 4: Run GREEN**

Run: `npm test -- --run tests/navigation.test.ts tests/listener.test.ts tests/background.test.ts`
Expected: PASS.

### Task 3: Side Panel Child Orchestration and Packaging

**Files:**
- Modify: `src/sidepanel/App.tsx`
- Modify: `src/sidepanel/chrome.ts`
- Modify: `tests/App.test.tsx`
- Modify: `docs/verification/2026-11-30-shopify-safe-auto-navigation.md`

**Interfaces:**
- Consume hierarchical planner and child-discovery command.
- Persist a child-discovery phase after each main success, stabilize the child set, then schedule children one per 20 seconds.

- [ ] **Step 1: Write failing orchestration tests**

Assert the full command order for two representative mains with children/no children; children exhaust before next main; reload after main click resumes child discovery; reload during a child pending action neither skips nor repeats; Stop remains authoritative; final sequence still reaches Home → Settings → Home → idle. Assert handshake success shows ACTIVE, retry shows ĐANG KẾT NỐI, exhausted/unavailable handshake shows LỖI, idle shows ĐÃ DỪNG, and clearing history preserves every other session field byte-for-byte.

- [ ] **Step 2: Run RED**

Run: `npm test -- --run tests/App.test.tsx`
Expected: FAIL on missing child orchestration.

- [ ] **Step 3: Implement child discovery/stabilization and progress label**

Display `Tab phụ · còn X` during child phase; preserve serialized storage and generation-token cancellation.

- [ ] **Step 4: Run all tests and build**

Run: `npm test -- --run && npm run build`
Expected: all tests PASS and extension build succeeds.

- [ ] **Step 5: Repackage**

Recreate `shopify-safe-navigator-extension.zip` from `dist/*` and update manual acceptance with main→children ordering.

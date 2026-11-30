# Shopify Safe Auto Navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a React Chrome Manifest V3 extension whose Side Panel runs one strictly allowlisted Shopify Admin navigation action every 20 seconds on a pinned tab, including while that tab is in the background.

**Architecture:** A React Side Panel owns the visible, timestamp-based scheduler and persists session state in `chrome.storage.local`. A minimal service worker validates messages and injects a pure candidate-selection function plus an execution function into the pinned Shopify tab. Safety is deny-by-default: only explicit sidebar route families are eligible, and every unknown, mutating, or cross-store target is rejected.

**Tech Stack:** React 19, TypeScript, Vite, `@crxjs/vite-plugin`, Chrome Extension Manifest V3, Vitest, Testing Library, Playwright MCP for development verification only.

**Spec:** `docs/superpowers/specs/2026-11-30-shopify-safe-auto-navigation-design.md`

## Global Constraints

- Eligible pages are only `https://admin.shopify.com/store/*`.
- The interval is exactly 20,000 ms between completed scheduling decisions.
- React is limited to the Side Panel; Chrome APIs and content logic stay framework-free.
- The Side Panel timer is authoritative; closing it pauses safely because MV3 background workers do not guarantee 20-second alarms.
- Continue targeting the pinned Shopify Admin tab after the user changes active tabs.
- Never fill or submit forms and never activate unknown controls.
- Deny billing, payments, checkout, plans, users, apps, domains, purchases, subscriptions, upgrades, Save, Submit, Delete, Remove, Add, Create, Buy, overflow menus, and mutating controls.
- Do not synthesize trusted input, conceal automation, spoof fingerprints, solve CAPTCHA, or bypass bot detection.
- Activity history is bounded to 100 entries in `chrome.storage.local`.
- No runtime dependencies beyond React; use platform APIs for state, timing, messaging, and DOM inspection.

## Review Focus

- A pinned tab navigates to a different Shopify store or outside Shopify Admin: stop without clicking.
- Shopify re-renders between candidate discovery and execution: revalidate the selected element immediately before `.click()`.
- Side Panel reloads after a missed deadline: restore state, execute at most once, and schedule from the current time rather than replaying missed cycles.
- Chrome storage or script injection rejects: transition to stopped/error and keep an operator-visible log entry.
- Generated Shopify classes change or localized labels differ: semantic route allowlists still work, and unknown labels never widen eligibility.

---

## File Structure

- `package.json`, `vite.config.ts`, `tsconfig*.json`, `index.html`: minimal React/TypeScript extension build and test setup.
- `src/manifest.ts`: MV3 manifest, Side Panel declaration, least-privilege permissions, and Shopify host scope.
- `src/shared/types.ts`: persisted session, activity, command, and result types plus constants.
- `src/shared/policy.ts`: pure Shopify URL parsing and deny-by-default route/label policy.
- `src/shared/state.ts`: pure default, transition, restore, and bounded-history helpers.
- `src/content/navigation.ts`: pure DOM candidate collection, final revalidation, and click execution.
- `src/background.ts`: message validation, tab checks, script injection, and normalized failures.
- `src/sidepanel/*`: React control surface and timestamp scheduler.
- `tests/*`: runnable policy, state, content, background, and Side Panel behavior checks.

### Task 1: Safe Navigation Policy and Extension Scaffold

**Files:**
- Create: `package.json`
- Create: `vite.config.ts`
- Create: `tsconfig.json`
- Create: `tsconfig.app.json`
- Create: `index.html`
- Create: `src/manifest.ts`
- Create: `src/shared/types.ts`
- Create: `src/shared/policy.ts`
- Test: `tests/policy.test.ts`

**Interfaces:**
- Produces: `INTERVAL_MS = 20_000`, `MAX_HISTORY = 100`.
- Produces: `parseShopifyAdminUrl(rawUrl: string): ShopifyLocation | null`.
- Produces: `classifyNavigationTarget(currentUrl: string, href: string, label: string): SafeTarget | null`.
- `ShopifyLocation = { storeId: string; path: string }`.
- `SafeTarget = { href: string; label: string; routeKey: string }`.

- [ ] **Step 1: Write failing policy tests**

Cover same-store safe sidebar routes (`home`, `orders`, `products`, `customers`, `analytics`, `content`, `marketing`, `discounts`, `finance`, `online-store`), rejection of different-store and off-origin URLs, and explicit rejection of blocked routes/labels from Global Constraints. Include localized/unknown labels with a safe route and verify route semantics permit them; include an unknown route and verify its friendly label does not permit it.

- [ ] **Step 2: Run the focused test and confirm failure**

Run: `npm test -- --run tests/policy.test.ts`
Expected: FAIL because policy modules do not exist.

- [ ] **Step 3: Add the minimal Vite/React/MV3 scaffold and implement the pure policy**

Use `URL` parsing, normalize trailing slashes, derive the current `storeId`, and require an explicit allowlisted first route segment. Blocked route segments override all labels; blocked action words reject candidates as defense in depth. Manifest permissions are only `sidePanel`, `storage`, `scripting`, `tabs`, and host permission `https://admin.shopify.com/*`.

- [ ] **Step 4: Run policy tests**

Run: `npm test -- --run tests/policy.test.ts`
Expected: PASS.

- [ ] **Step 5: Build the scaffold**

Run: `npm run build`
Expected: Vite completes and emits a loadable extension directory containing `manifest.json`.

### Task 2: Persisted Session State

**Files:**
- Create: `src/shared/state.ts`
- Test: `tests/state.test.ts`

**Interfaces:**
- Consumes: `INTERVAL_MS`, `MAX_HISTORY` from Task 1.
- Produces: `SessionState`, `ActivityEntry`, and `RunStatus` types in `src/shared/types.ts`.
- Produces: `createIdleState(): SessionState`.
- Produces: `startSession(state: SessionState, tabId: number, tabUrl: string, now: number): SessionState`.
- Produces: `recordResult(state: SessionState, result: NavigationResult, now: number): SessionState`.
- Produces: `stopSession(state: SessionState, reason: string, now: number): SessionState`.
- Produces: `restoreSession(value: unknown, now: number): SessionState`.

- [ ] **Step 1: Write failing state tests**

Assert Start pins the tab and sets `nextRunAt` to `now + 20_000`; results schedule exactly 20 seconds from `now`; history retains the newest 100 entries; Stop clears the deadline but preserves history; malformed storage restores idle; a running restored state with a past deadline remains due once rather than encoding multiple missed cycles.

- [ ] **Step 2: Run and confirm failure**

Run: `npm test -- --run tests/state.test.ts`
Expected: FAIL because state helpers do not exist.

- [ ] **Step 3: Implement immutable state transitions and runtime storage validation**

Keep schema flat and serializable. Validate every field read from storage, discard malformed activity rows, and never trust persisted status without a valid positive tab ID and supported Shopify URL.

- [ ] **Step 4: Run state tests**

Run: `npm test -- --run tests/state.test.ts`
Expected: PASS.

### Task 3: DOM Candidate Discovery and Final Safety Check

**Files:**
- Create: `src/content/navigation.ts`
- Test: `tests/navigation.test.ts`

**Interfaces:**
- Consumes: `classifyNavigationTarget(...)` from Task 1.
- Produces: `collectSafeCandidates(document: Document, currentUrl: string): NavigationCandidate[]`.
- Produces: `chooseCandidate(candidates: NavigationCandidate[], previousHref: string | null, random?: () => number): NavigationCandidate | null`.
- Produces: `executeSafeNavigation(document: Document, currentUrl: string, previousHref: string | null): NavigationResult`.
- `NavigationCandidate = SafeTarget & { element: HTMLAnchorElement }`.
- `NavigationResult = { ok: true; target: SafeTarget } | { ok: false; code: NavigationErrorCode; message: string }`.

- [ ] **Step 1: Write failing DOM tests**

Using jsdom, assert collection includes visible sidebar anchors with allowlisted same-store routes; excludes hidden, disabled, `aria-disabled`, form descendants, non-anchor buttons, content links outside recognized navigation landmarks, overflow menus, blocked routes, and cross-store links. Assert immediate repetition is avoided when alternatives exist. Mutate the selected anchor after discovery and assert final revalidation prevents the click.

- [ ] **Step 2: Run and confirm failure**

Run: `npm test -- --run tests/navigation.test.ts`
Expected: FAIL because navigation functions do not exist.

- [ ] **Step 3: Implement conservative candidate collection and execution**

Search anchors only inside `nav`, `[role="navigation"]`, and Shopify sidebar-compatible semantic containers; never depend on generated class names. Re-run URL, visibility, enabled-state, landmark, and policy checks immediately before calling the native anchor `.click()`.

- [ ] **Step 4: Run navigation tests**

Run: `npm test -- --run tests/navigation.test.ts`
Expected: PASS.

### Task 4: Background Command Boundary

**Files:**
- Create: `src/background.ts`
- Test: `tests/background.test.ts`

**Interfaces:**
- Consumes: `parseShopifyAdminUrl(...)`, `executeSafeNavigation(...)`, and `NavigationResult`.
- Produces message contract: `{ type: 'EXECUTE_SAFE_NAVIGATION'; tabId: number; expectedStoreId: string; previousHref: string | null }`.
- Produces response contract: `Promise<NavigationResult>`.

- [ ] **Step 1: Write failing background tests**

Mock Chrome APIs and assert malformed messages are rejected; missing tabs stop safely; a tab outside Shopify Admin or in a different store is rejected before injection; script injection rejection returns a normalized error; valid messages inject exactly once and return the content result.

- [ ] **Step 2: Run and confirm failure**

Run: `npm test -- --run tests/background.test.ts`
Expected: FAIL because the background handler does not exist.

- [ ] **Step 3: Implement the message handler and injection boundary**

Export `handleMessage(message, chromeApi)` for direct tests and register it with `chrome.runtime.onMessage`. Read the live target tab immediately before injection, compare its store ID to `expectedStoreId`, and pass only serializable arguments into `chrome.scripting.executeScript`.

- [ ] **Step 4: Run background tests**

Run: `npm test -- --run tests/background.test.ts`
Expected: PASS.

### Task 5: React Side Panel Scheduler and Controls

**Files:**
- Create: `src/sidepanel/main.tsx`
- Create: `src/sidepanel/App.tsx`
- Create: `src/sidepanel/scheduler.ts`
- Create: `src/sidepanel/chrome.ts`
- Test: `tests/scheduler.test.ts`
- Test: `tests/App.test.tsx`

**Interfaces:**
- Consumes: state transitions from Task 2 and the Task 4 message contract.
- Produces: `createScheduler({ now, setTimer, clearTimer, onDue }): Scheduler` with `sync(state)` and `dispose()`.
- Produces: `loadSession()`, `saveSession(state)`, `getActiveShopifyTab()`, and `executeNavigation(state)` Chrome adapters.
- Produces: React `App` with Start/Stop, countdown, target/safety strip, and history.

- [ ] **Step 1: Write failing scheduler tests**

With fake timers, assert the scheduler uses `nextRunAt - now`, executes a past-due restored session only once, schedules the next cycle from completion time, does not replay missed cycles, and cancels work on Stop or dispose.

- [ ] **Step 2: Run scheduler test and confirm failure**

Run: `npm test -- --run tests/scheduler.test.ts`
Expected: FAIL because scheduler does not exist.

- [ ] **Step 3: Implement the timestamp scheduler and Chrome adapters**

Use one timeout for the due action and a lightweight display interval only for rendering countdown. Serialize each due action so slow injection cannot overlap the next cycle. Save every transition; if save or execution rejects, stop and append an error.

- [ ] **Step 4: Write failing Side Panel component tests**

Assert unsupported active tab disables Start with an explanation; Start pins the current Shopify tab; changing active tabs does not change the pinned target; Stop cancels the run; a successful result updates history; injection/storage errors show stopped/error status; all controls are keyboard reachable and status changes use a polite live region.

- [ ] **Step 5: Run component tests and confirm failure**

Run: `npm test -- --run tests/App.test.tsx`
Expected: FAIL because the React panel does not exist.

- [ ] **Step 6: Implement the minimal Side Panel UI and wire the scheduler**

Follow `docs/impeccable/surfaces/side-panel.md`: large tabular countdown, one progress rail, full-width Start/Stop, target and safety strip, and newest-first history. Panel closure naturally disposes timers; restored `running` state resumes once the panel reopens.

- [ ] **Step 7: Run Side Panel tests**

Run: `npm test -- --run tests/scheduler.test.ts tests/App.test.tsx`
Expected: PASS.

### Task 6: Visual System, Accessibility, and Extension Packaging

**Files:**
- Create: `src/sidepanel/styles.css`
- Create: `src/sidepanel/index.html`
- Modify: `src/sidepanel/main.tsx`
- Modify: `src/manifest.ts`
- Test: `tests/manifest.test.ts`

**Interfaces:**
- Consumes: completed `App` and manifest scaffold.
- Produces: built Side Panel entry referenced by `manifest.side_panel.default_path`.

- [ ] **Step 1: Write failing manifest/package test**

Assert MV3, Side Panel path, service worker path, exact permission set, exact Shopify host permission, no content-script-wide injection, and no externally connectable surface.

- [ ] **Step 2: Run and confirm failure**

Run: `npm test -- --run tests/manifest.test.ts`
Expected: FAIL until final entries are wired.

- [ ] **Step 3: Implement the selected visual direction and package wiring**

Use the direction contract colors and roles, system font stack, tabular numerals, visible `:focus-visible`, 44px minimum primary action, semantic buttons, `aria-live="polite"`, and `prefers-reduced-motion`. Do not add external fonts, images, icon libraries, gradients, glass effects, or decorative assets.

- [ ] **Step 4: Run the UI detector once**

Run: `C:\Users\vHozang\.claude\plugins\cache\impeccable\impeccable\4.5.0\skills\impeccable\scripts\impeccable.cmd detect --json src/sidepanel`
Expected: JSON report; fix mechanical accessibility/design findings in one batch.

- [ ] **Step 5: Run all automated checks and build**

Run: `npm test -- --run && npm run build`
Expected: all tests PASS and extension build succeeds.

### Task 7: Browser Verification and Finish Review

**Files:**
- Create: `docs/verification/2026-11-30-shopify-safe-auto-navigation.md`
- Create during verification: `.impeccable/review/side-panel.png`
- Create at finish: `DESIGN.md`
- Create at finish: `.impeccable/design.json`

**Interfaces:**
- Consumes: built extension directory, approved spec, surface brief, and complete test suite.
- Produces: verified load-unpacked extension and durable verification/design records.

- [ ] **Step 1: Load the unpacked build in a development Chrome profile**

Verify the extension installs without manifest warnings and opens the Side Panel. If automated extension loading is unavailable, document the exact manual load-unpacked steps and evidence instead of claiming it ran.

- [ ] **Step 2: Verify the end-to-end session with Playwright MCP or manual Chrome interaction**

On an authorized Shopify test/admin tab, verify Start pins that tab, switching to another tab leaves it pinned, a safe sidebar navigation occurs after 20 seconds, Stop prevents another action, reload restores history, and all blocked controls/routes remain untouched. Never run against a store without authorization.

- [ ] **Step 3: Capture and inspect the Side Panel once**

Capture the shipped panel at its Chrome width, inspect focus, overflow, countdown hierarchy, status contrast, and reduced-motion behavior, then fix all material issues in one batch and take at most one confirmation capture.

- [ ] **Step 4: Request independent code and Impeccable finish reviews**

Review the actual diff for safety/correctness, then provide the finish reviewer the original request, surface brief, screenshot, detector output, and craft-floor reference. Apply one bounded fix batch if required and record the actual disposition.

- [ ] **Step 5: Document the shipped visual system and verification evidence**

Create `DESIGN.md` and `.impeccable/design.json` from the finished build. Write the verification report with commands, results, browser evidence, known Shopify-selector limits, and explicit confirmation that Playwright is not bundled.

- [ ] **Step 6: Run final verification**

Run: `npm test -- --run && npm run build`
Expected: all tests PASS and build succeeds after all review fixes.

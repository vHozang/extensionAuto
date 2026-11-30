# Shopify Safe Auto Navigation — Design

## Intent

Build a Chrome Manifest V3 extension for an authorized Shopify store administrator to exercise safe, read-only navigation every 20 seconds. The session keeps targeting the originally selected Shopify Admin tab when the user switches to another tab. This is a visible testing utility, not a mechanism for concealing automation or evading Shopify controls.

## Goals

- Start and stop from Chrome Side Panel.
- Keep the run active while the target Shopify tab is in the background, provided the Side Panel remains open.
- Run one allowlisted navigation interaction every 20 seconds.
- Show a live countdown, target tab, last action, and bounded history.
- Restore panel state after panel reload through `chrome.storage.local`.
- Fail closed when a target is unknown or potentially mutating.

## Non-goals and anti-goals

- No popup UI.
- No form entry or submission.
- No clicking arbitrary buttons.
- No billing, payments, checkout, plan, user, app, domain, purchase, subscription, upgrade, save, create, add, delete, remove, overflow-menu, or unknown controls.
- No synthetic trusted input, hidden execution, fingerprint spoofing, CAPTCHA handling, anti-detection, or claims that actions are human.
- Playwright MCP is only for development verification and is not shipped inside the extension.

## Constraints

- React powers the Side Panel; Chrome APIs and a small content script perform extension work.
- The Side Panel owns the precise 20-second timer. Closing it pauses the run safely because Manifest V3 service workers cannot guarantee a 20-second repeating alarm.
- State, target tab, next-action timestamp, and a bounded activity log are persisted locally.
- Only URLs under `https://admin.shopify.com/store/*` are eligible.
- Shopify is a changing SPA, so selectors must depend on semantic links and conservative text/path allowlists rather than generated classes.

## Approaches considered

1. **Side Panel timer — selected.** Accurate countdown while open, survives tab switches, gives a persistent visible control surface, and sends commands to the pinned background Shopify tab.
2. **Service worker with `chrome.alarms`.** Could outlive the panel but cannot reliably schedule every 20 seconds; rejected for this fixed interval.
3. **Timer inside the Shopify page.** Simpler but background throttling and SPA navigation make it less reliable; rejected.

## Interaction model

1. The user opens a Shopify Admin tab and the extension Side Panel.
2. The panel validates the active tab and enables Start only for a supported Shopify Admin URL.
3. Start pins that tab ID and stores a running session with `nextRunAt = now + 20s`.
4. The panel countdown is calculated from the stored timestamp rather than decremented state, avoiding drift.
5. At the deadline, the panel asks the service worker to execute one safe action in the pinned tab.
6. The content script collects only visible, enabled, semantically safe navigation links. It excludes blocked paths and blocked labels, then chooses among candidates without repeating the immediately previous target when possible.
7. The result is appended to a bounded log and the next deadline is set 20 seconds later.
8. A closed tab, unsupported URL, injection failure, or lack of safe candidates stops the run and records the reason.

## Safe target policy

The initial release permits only links that:

- belong to the Shopify Admin sidebar or recognized read-only navigation regions;
- remain within the same `/store/<store-id>/...` scope;
- have an explicit safe route/label classification;
- are visible, enabled, and do not expose destructive or mutating semantics.

Everything else is denied. Main-content controls are not enabled until individually allowlisted from verified Shopify pages. This deliberately trades coverage for safety.

## Side Panel design

The selected direction is **20-second rhythm**: a compact operational panel with a large countdown, a single progress rail, a prominent Start/Stop action, target-tab status, a safety indicator, and timestamped history. Color communicates running, paused, success, and error states. Motion is limited to the progress rail and new-log insertion and respects reduced-motion preferences.

## Error handling

- Unsupported active tab: Start disabled with a direct explanation.
- Target tab closed or navigated away: stop and log the reason.
- Restricted Chrome page or injection failure: stop and log the reason.
- No safe target: skip one cycle only if the page is still loading; otherwise stop rather than widening selectors.
- Storage failure: stop to avoid losing operator visibility.

## Ordered non-repeating navigation flow (approved change)

The session now has two persisted phases and only clicks navigation links, never content controls:

1. **Main sidebar phase:** collect visible top-level main-sidebar destinations except Home, Settings, app/action entries, and mutating controls. Randomly visit five distinct destinations without replacement. After each main destination opens, discover every visible child navigation destination that appeared beneath that main item, shuffle the child pool, and visit the entire pool without replacement before moving to the next main destination. Child destinations do not count toward the five-main-destination limit. A main destination with no children advances directly to the next main destination. After five main destinations and all of their child pools are exhausted, visit Home exactly once.
2. **Settings phase:** after returning Home, open Settings and collect all visible Settings navigation destinations. This phase may visit Plan, Billing, Users, Payments, Checkout, Apps, Domains, and the other Settings destinations because it only opens their navigation pages. Randomly visit every collected Settings destination without replacement.
3. **Completion:** after the Settings pool is exhausted, return Home, record completion, and stop the session.

The current phase, remaining shuffled route keys, visited route keys, active main route, child pool, and main-phase count are persisted in `chrome.storage.local`, so changing browser tabs or reloading the Side Panel does not reset the sequence. Each navigation step remains 20 seconds apart. Any unknown content control, form control, or action inside a page remains prohibited.

## Connection status and activity controls (approved change)

The Side Panel displays a handshake-backed connection state independently from the run state:

- **ACTIVE** (green): the pinned/active Shopify tab is in the selected store and its content script answers a handshake.
- **ĐANG KẾT NỐI** (amber): Shopify is reloading or the listener/sidebar is not ready and bounded retry is in progress.
- **LỖI** (red): the tab is unavailable, changed store, or does not answer before the reconnect deadline.
- **ĐÃ DỪNG** (gray): no automation session is running; this does not imply a connection failure.

A **Xóa hoạt động gần đây** control clears only `history`. It does not stop the session, reset the route plan, change the pinned tab, or alter `nextRunAt`. It is disabled when history is empty.

## Verification

- Unit checks for URL classification, phase transitions, shuffle-without-replacement, exactly five main destinations, one Home transition, complete Settings traversal, final Home-and-stop, countdown restoration, and bounded log behavior.
- Load unpacked in Chrome and verify the Side Panel lifecycle.
- Playwright/manual browser checks for Start/Stop, background-tab targeting, state restoration, safe navigation, and denial of content controls.
- Confirm no code attempts to create trusted events, spoof user input, or bypass platform detection.

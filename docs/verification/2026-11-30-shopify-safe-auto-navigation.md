# Shopify Safe Auto Navigation Verification

## Scope

Verification of the React/TypeScript Chrome Manifest V3 extension against the approved safe-navigation design.

## Automated evidence

- `npm test -- --run`
  - Result: **98 tests passed across 9 files; 0 failures**.
  - Covers URL/store policy, prohibited and unknown descendant routes, hidden/menu DOM targets, final target revalidation, content-side cross-store race, rejected tab lookup, state restoration, non-finite persisted timestamps, scheduler timing, React StrictMode, storage bootstrap/save failures, active-tab revalidation, Stop during an in-flight action, Side Panel behavior, and manifest boundaries.
- `npm run build`
  - Result: **success**.
  - Output: `dist/manifest.json`, service worker, registered content script, and Side Panel assets.

## Browser evidence

Playwright rendered the actual React Side Panel source at 380×820 with a development Chrome API adapter:

- Start changed the panel to running.
- After 20.5 seconds, one `Orders` success row appeared and the countdown reset for the next cycle.
- The page exposes a level-one product heading and a named progressbar with remaining-time text.
- No horizontal overflow was present.
- Final screenshot: `.impeccable/review/side-panel-final.png`.

The Impeccable detector ran once before the bounded finish pass. Its single warning (`width` animation) was fixed by using transform-based progress animation. Per the bounded-pass policy, no second detector run was used, so this is not described as a detector-clean result.

## Independent review and fixes

The whole-workspace reviewer found safety races and denylist gaps. The one permitted fix pass added failing regression tests and then fixed:

- live content-side store validation after background validation;
- exact-root-only route allowlisting and localized prohibited-route denial;
- hidden ancestor, `aria-hidden`, `inert`, menu, and popover rejection;
- Stop winning over an in-flight completion;
- initial storage-read errors becoming operator-visible;
- `tabs.get` rejection normalization;
- active-tab revalidation immediately before Start and a manual tab refresh action;
- finite persisted deadline/history validation;
- visible error detail, pinned-tab identity, progress semantics, pending state, and semantic outcome styling.

## Explicit limitation

Playwright MCP in this environment did **not** load `dist/` through `chrome://extensions` as an unpacked extension. Therefore this report does not claim an end-to-end real-Chrome verification of service-worker wake-up, registered content-script delivery, or Side Panel persistence on a live authorized Shopify Admin account.

Manual acceptance remains:

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Choose **Load unpacked** and select `D:\extensionAuto\dist`.
4. Open an authorized `https://admin.shopify.com/store/...` page.
5. Open the extension Side Panel and press **Bắt đầu**.
6. Switch to another browser tab while leaving the Side Panel open.
7. Confirm the pinned Shopify tab navigates once after 20 seconds and the log records the route.
8. Press **Dừng** and confirm no later cycle is armed.
9. Confirm billing, payments, checkout, plans, users, apps, domains, nested/unknown routes, forms, overflow menus, and mutating controls are never selected.

## Ordered navigation acceptance

The updated extension must complete this persisted sequence:

1. Discover the visible main sidebar and shuffle exactly five distinct safe destinations.
2. Visit those five destinations without replacement, one per 20-second cycle.
3. Visit Home exactly once, then open Settings.
4. Discover all visible Settings navigation links, including Plan, Billing, Users, Payments, Checkout, Apps, and Domains.
5. Visit every discovered Settings destination without replacement.
6. Return Home, log completion, and stop.
7. If Shopify is manually reloaded, retry content reconnection for up to about 10 seconds; do not consume the planned destination until navigation succeeds.

## Known deliberate limits

- The main phase allows only exact, top-level, explicitly classified sidebar routes. Nested content controls and nested routes are denied.
- Closing the Side Panel pauses scheduling; MV3 service workers are not used as a 20-second clock.
- `NO_SAFE_TARGET` stops fail-closed rather than guessing that Shopify is still loading.
- Playwright is not bundled in the extension.

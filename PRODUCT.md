# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React with Chrome Extension Manifest V3. The extension is loaded unpacked in Chrome and uses Chrome Side Panel as its persistent control surface.

## Users

A Shopify store administrator performing authorized, repetitive navigation checks in their own Shopify Admin.

## Product Purpose

Provide a visible Start/Stop control that, while the Side Panel remains open, performs one safe navigation interaction every 20 seconds on a selected Shopify Admin tab and preserves progress when the user switches tabs.

## Positioning

The extension uses a strict allowlist of read-only navigation interactions rather than clicking every available control.

## Operating Context

The user starts the session from an `admin.shopify.com/store/...` tab, may switch to other browser tabs, and monitors the countdown and activity log from Chrome Side Panel.

## Capabilities and Constraints

- Continue operating on the originally selected Shopify Admin tab when it becomes a background tab.
- Persist run state, target tab, next-run time, and bounded activity history in `chrome.storage.local`.
- Use a fixed 20-second interval.
- Never fill or submit forms.
- Exclude billing, payments, checkout, plans, users, apps, domains, destructive actions, purchases, subscriptions, upgrades, overflow menus, and unknown controls.
- Stop safely if the target tab closes, leaves Shopify Admin, or no safe target is available.
- Do not conceal automation, spoof trusted input, or bypass Shopify bot-detection controls.
- Playwright MCP is development-time verification only and is not embedded in the extension.

## Evidence on Hand

Two screenshots show the current Shopify Admin sidebar, settings navigation, and main content. No brand assets or production test fixtures are available.

## Product Principles

- Safety before coverage.
- Visible and reversible operation.
- Persist state across tab changes.
- Treat unknown controls as unsafe.
- Keep setup and operation simple.

## Accessibility & Inclusion

The Side Panel must support keyboard operation, visible focus, semantic status updates, and sufficient contrast.

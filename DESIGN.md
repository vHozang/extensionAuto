---
name: Shopify Safe Navigator
description: A restrained operational Side Panel organized around a visible 20-second navigation rhythm.
colors:
  action-cobalt: "#174cc7"
  progress-blue: "#2563eb"
  shell-ink: "#172033"
  heading-ink: "#101828"
  shell-ground: "#f4f7fb"
  divider: "#d7deea"
  muted-text: "#667085"
  success-green: "#067647"
  error-red: "#b42318"
typography:
  display:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "clamp(52px, 19vw, 76px)"
    fontWeight: 720
    lineHeight: 0.95
    letterSpacing: "-0.04em"
  body:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "13px"
  label:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "11px"
    fontWeight: 750
    letterSpacing: "0.08em"
rounded:
  action: "10px"
  pill: "999px"
spacing:
  shell-x: "18px"
  shell-top: "20px"
  section: "22px"
components:
  button-primary:
    backgroundColor: "{colors.action-cobalt}"
    textColor: "#ffffff"
    rounded: "{rounded.action}"
    height: "48px"
  button-stop:
    backgroundColor: "{colors.shell-ink}"
    textColor: "#ffffff"
    rounded: "{rounded.action}"
    height: "48px"
---

# Design System: Shopify Safe Navigator

## Overview

**Creative North Star: "The Twenty-Second Rhythm"**

This is an operational surface, not a dashboard of cards. Time, action, target identity, safety state, and audit history form one continuous vertical rhythm. The shell is quiet enough to remain open beside Shopify Admin while cobalt motion makes the next scheduled action legible at a glance.

The system is compact, flat, and explicit. Color always carries state: cobalt means running/actionable, green confirms safe completion, gray records information, and red identifies errors. Standard browser controls remain recognizable.

**Key Characteristics:**
- One dominant tabular countdown.
- A linear progress rail with a traveling endpoint marker.
- Crisp dividers instead of container cards.
- Audit history with state-specific outcome marks.
- Visible keyboard focus and reduced-motion support.

## Colors

The palette combines a cool near-white work surface with dark ink, one cobalt action family, and dedicated semantic colors.

### Primary
- **Action Cobalt:** Starts the session, carries running state, focus emphasis, selection, and progress.

### Neutral
- **Shell Ink:** Stop actions and primary text.
- **Cool Shell Ground:** The continuous Side Panel background.
- **Quiet Divider:** Separates operational regions without cards or shadows.
- **Muted Text:** Secondary labels, timestamps, and explanatory copy.

### Named Rules

**The Semantic Color Rule.** Cobalt is action/running, green is completed-safe, gray is informational, and red is error-only.

## Typography

**Display Font:** Native system UI stack
**Body Font:** Native system UI stack

**Character:** Familiar Chrome utility typography keeps the extension legible and dependency-free. Hierarchy comes from scale, weight, case, and tabular numerals.

### Hierarchy
- **Display:** The countdown only; tabular numerals, compact line height, and restrained negative tracking.
- **Title:** The product name is the page-level heading.
- **Body:** Target identity, history rows, and messages.
- **Label:** Uppercase operational labels with wide tracking.

**The Measurement Rule.** Every time value uses tabular numerals.

## Layout

The panel is a single column with an 18px horizontal gutter and a minimum width of 280px. The header, timer, primary action, target/safety strip, and history remain in that order. Target identity uses `minmax(0, 1fr)` and ellipsis so the safety state remains visible. The history consumes remaining height and scrolls when necessary.

## Elevation & Depth

The system is flat. Hierarchy comes from spacing, tonal contrast, dividers, and state color; shadows are not used for containers. The running dot alone may use a soft state halo.

## Shapes

Primary actions use gently curved 10px corners. Progress rails, markers, state dots, outcome marks, and scroll thumbs use pill/circular geometry. Regions themselves remain unboxed.

## Components

### Buttons
- **Shape:** Full-width, 48px minimum height, 10px radius.
- **Primary:** Cobalt with white text.
- **Stop:** Dark ink with white text.
- **Hover / Focus:** Darker tonal hover; visible 3px cobalt-tinted focus outline.
- **Pending / Disabled:** Muted surface and explicit “Đang lưu…” label.

### Progress Rail
- A six-pixel track with transform-based fill and endpoint marker.
- Accessible name and remaining-time value text are mandatory.
- Reduced motion removes transitions without hiding progress.

### Activity History
- Each row contains timestamp, localized label/detail, and an authored CSS outcome mark.
- Success is solid green, information is solid gray, and error is a red outline with visible detail text.

## Do's and Don'ts

### Do:
- **Do** keep the 20-second rhythm, target identity, and Stop action visible in the first viewport.
- **Do** treat unknown controls and routes as unsafe.
- **Do** preserve semantic state colors and visible keyboard focus.

### Don't:
- **Don't** add card stacks, decorative gradients, glass effects, or external icon/font dependencies.
- **Don't** use green for informational or error events.
- **Don't** hide failure reasons from the persistent audit history.

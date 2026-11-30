# Side Panel Surface Brief

## Scope

Chrome Side Panel for an authorized Shopify Admin navigation-testing extension. Mode: Operate.

## Audience and task

A store administrator starts or stops a 20-second safe navigation session, confirms which Shopify tab is targeted, watches the next deadline, and understands every completed or blocked action.

## Constraints

The panel is narrow, remains useful while another browser tab is active, is keyboard operable, and never implies automation is hidden or indistinguishable from a person. React renders the panel; state is persisted by Chrome storage.

## Direction contract

**THESIS:** The panel makes a repeating 20-second navigation cycle legible at a glance. It refuses the generic settings-card stack: time, target, safety, and history form one continuous operational rhythm.

**OWN-WORLD:** A cool near-white shell with an ink-dark header and a decisive cobalt running state; green confirms completed safe navigation, amber marks paused/skipped work, and red is reserved for stopped errors. Compact system sans typography, tabular numerals, crisp rules, and one progress rail carry the interface.

**STORY:** The operator first sees whether the session is running and the seconds remaining, then the pinned Shopify tab and safety state, then an auditable sequence of actions. Start and Stop are unmistakable; failures explain themselves without exposing a retry that widens scope.

**FIRST VIEWPORT:** A slim header names the tool and state. The countdown occupies the largest type above a single 20-second progress rail. A full-width Start/Stop control follows. A compact target-and-safety strip precedes a timestamped history that fills the remaining height. The signature move is a marker traveling along the rail and resolving into a new history tick at each safe action.

**FORM:** 20-second rhythm, selected as the fourth grounded direction from seed `ad7c6f8d`, translated for an Operate surface so standard Chrome controls remain familiar.

**FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

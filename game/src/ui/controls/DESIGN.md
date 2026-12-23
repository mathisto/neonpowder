# Controls inside Neon Powder

This is an Operate surface inside an existing game. The approved product brief
is `.scratch/UI-UX-PROPOSAL.md` in the integration checkout. Clear riding,
complete controls, accurate remapping, and unchanged physics are fixed.

The nearest canonical composition is Deliverator's Library Tool: a native
action list beside its selected detail, with a native dialog for capture and
conflict decisions. This consumer uses native library button, field and range
contracts. A list replaces the reference's radio picker so all actions remain
individually discoverable; a physical device drawing replaces its cover art.
The existing pause dialog owns navigation and native modal focus containment.
At narrow widths the action list precedes the selected detail.

Deliverator Signal ink, frost, muted text, action blue and focus yellow use
semantic tokens. DM Sans labels the controls. JetBrains Mono aligns technical values. Neon Powder keeps its
Sedgwick pause title and all game artwork/type. The device drawings are original
physical geometry, with bindings taken only from core/actions and core/bindings.
Generic positional controller labels are the default; a manual label-family
choice is persisted. No controller branding or button mapping is inferred from
device IDs. Bright/dark HUD previews are explicitly illustrative.

The native vendor subset is an exact snapshot of used canonical assets, with
licenses and a hash manifest. `source_dirty` records its actual local state;
the snapshot hash, rather than the revision alone, identifies these bytes.
The bridge uses Studio fonts and Aile fallback. Archived Workshop faces remain in the snapshot for legacy comparisons. Font faces
load on demand. The native font declaration adapter lives in menuFonts.css.
The bridge preserves pre-existing product palette variables on the body so
the library's root palette cannot recolor the riding HUD.

Native dialog provides inertness, containment and Escape. Capture and conflicts
share one dialog; Cancel has initial focus and all mappings remain unchanged
until a complete valid capture or explicit conflict resolution. The input
module owns release gating, cancellation, persistence and undo. Menu close,
page navigation and native dialog dismissal cancel capture.

Human screen-reader, physical controller and physical touch acceptance remain
separate from hidden-browser focus, input and layout checks.

## Recorded checks

The master-based Controls worktree passed 101 unit tests, lint, production build,
ordinary smoke, and tools/checks/controls.mjs with the migrated binding module.
The browser check exercised primary/alternate capture, Cancel click, Escape,
blur, conflict Cancel/Swap/Replace, Undo, clear, action/all reset and persisted
schema reconstruction. It restores bindings and HUD preferences on exit.

At 1280x900 and 390x900, by day and night, the actual open PauseMenu had 53
visible controls, 44px minimum button height, and no horizontal menu/list
overflow. Computed contrast on the opaque menu: body 14.45:1, secondary 7.05:1,
primary action 8.07:1 and focus outline 12.55:1. The riding HUD's inherited cyan
remained #22f3ff while menu focus used #d5e500. Hidden photos were reviewed at
both widths; long controls/settings content scrolls within the dialog.

uxlint finished with no findings after rewriting its middle-dot status advisory.
Impeccable's one-time detector found a preview danger accent stripe (removed)
and flagged a tab underline as a rounded-card accent. The latter is a false
positive: these are native tab buttons, their radius is explicitly zero, and
the bottom rule communicates selection. No card uses that border treatment.
Raw reports and photos are in the owning worktree's ignored .scratch directory.

The base worktree predates the root loading-frame fix. Its old probe smoke
checks gameplay but cannot prove absence of the known startup GPU warning.
The strict tool and fixed root renderer passed the separate native validation;
root integration must rerun this UI check and all.sh under that strict tool.
Records/history factory and Coach lesson wiring require root's constructor deps.

Modern Web Guidance dialog and accessibility guides informed the native dialog
composition, safe Cancel focus, scroll containment, explicit field labels,
visible focus and complete text alternatives for the redundant device drawing.

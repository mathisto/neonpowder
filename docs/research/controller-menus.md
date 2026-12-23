# Finding the right controls on the mountain

The previous build, ceaff97, defaulted to compass directions. Its Controls page asked the rider to select an action before the diagram responded, described an empty second controller binding, and showed a controller preset while editing a keyboard. In Settings, choosing Game left an unrelated row of global navigation buttons above it. Gear lived under Progress next to previous runs. These are observations from this game. The preference for the Pause screen and dislike of the Workshop font came from the player.

## Decisions

- **Device and layout.** Start with the last deliberate input. For gamepads use the active device's vendor or driver name. Keep the label selector independent of the riding preset. A driver may expose a virtual device, so let the rider override the inferred family and return to Auto. Generic PC numbers describe the game's standard positions. They can differ from printed numbers on a nonstandard pad.
- **Finding a move.** Show the situation filter and a scrollable action list. Moving focus previews the move immediately. The diagram highlights every part of a chord and the text spells out the same binding. Keep both editable keyboard slots and conflict choices. Pad controls show the active preset and the existing halfpipe transfer choice. Arbitrary pad remapping would need gameplay support beyond these diagrams.
- **Navigation.** Give Gear a direct entry. Use Goals & Records for objectives, gaps, records and history. Settings keeps the same four choices when you enter a page. Left and right switch between those choices. Bumpers still switch sections. Keep the first timed-run invitation optional and let the rider choose what to wear.
- **Type.** The shared UI library's upright reading face ships at weight 400. The game already ships Barlow at 600, 700 and 800. Use its distinct weights for explanatory text, controls and headings, with the existing hand lettering for titles. Reuse Deliverator's focus, text, surface, field and button contracts in the game. Scoping these changes keeps the rest of the portfolio independent. An actual cross-product font change merits a separate reading and code sample comparison.
- **Artwork.** A local sibling project had Kenney Xbox and PlayStation icons at 64 pixels. Scaling those to half a menu would blur the controls and leave the Switch out. [Kenney Input Prompts](https://kenney.nl/assets/input-prompts) and [Gamepad Line Art Pack](https://gidedin.itch.io/gamepad-line-art-pack) were candidates. The game draws four original SVG layouts from the live bindings. No third-party artwork or new font files were imported.

## Evidence and limits

| Evidence | Decision it informs |
| --- | --- |
| [W3C Gamepad, remapping](https://www.w3.org/TR/gamepad/#remapping) and [MDN, Gamepad.id, Value](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad/id) | Standardized positions are useful for actions. Driver-provided identities make hardware inference fallible. |
| [Steam Input, developer checklist](https://partner.steamgames.com/doc/features/steam_controller/getting_started_for_devs) and [a PS controller prompt report with developer replies](https://steamcommunity.com/app/728880/discussions/1/809101030974293479/) | Prefer the active device. Keep manual correction. The forum thread demonstrates a failure mode and says nothing about prevalence. |
| [Xbox 107, input](https://learn.microsoft.com/en-us/xbox/accessibility/xbox-accessibility-guidelines/107) and [Xbox 112, navigation](https://learn.microsoft.com/en-us/xbox/accessibility/xbox-accessibility-guidelines/112) | Remapping should propagate to diagrams and prompts. Focus, predictable order and recovery paths matter independently of remapping. |
| [Xbox 101, text display](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/101) and [Game Accessibility Guidelines, basic motor and visual guidance](https://gameaccessibilityguidelines.com/full-list/) | Check actual legibility and contrast. Keep text alongside graphics. A CSS font size alone cannot certify visual character height. |
| [Naughty Dog, Alternate Controls](https://blog.playstation.com/2020/06/09/the-last-of-us-part-ii-accessibility-features-detailed/) | Separate presets, custom bindings and hold behavior. The shipped feature list illustrates possibilities. It does not establish which works best here. |
| [GDC Prince of Persia porting slides, HD accessibility and menus](https://media.gdcvault.com/gdc2026/Slides/GDC_POPTLC_UX%2BMOBILE%2BPORTING%2BCHALLENGES_PDFVERSION.pdf) | The slides show grouped choices, short contextual explanations and prominent focus. The phone adaptations need different navigation from a desktop controller. |
| [Theisen, Drexel MS thesis, 2023](https://doi.org/10.17918/00001612) | The abstract describes a mixed-method settings study. Only the abstract informed the evaluation questions. No effect sizes or ranking inferred. |

## What would change the design

A single annotated controller could be faster for learning a whole preset. With 37 actions, contextual overlap and multi-button grabs it risks hiding which inputs apply together. Compare time and wrong inputs for finding a grab, returning to riding and locating an alternate binding. Include a driver reporting Xbox for a PlayStation pad, an idle adapter, keyboard-only operation and a narrow display. If players consistently scan for the physical button first, add a reverse lookup by button. If they hunt for the label selector, surface it beside the diagram.

Use the hidden browser checks in game/tools/checks for pause, controls and goals. They verify software behavior, including a silent adapter, active device changes, manual override, keyboard conflicts, focus recovery and saved progression. Physical hardware, subjective comfort at couch distance, listening and screen-reader usage require separate evaluation.

## Desktop performance check

Two runs per version, ordered old, new, new, old, on the existing desktop. Each used the hidden browser, Ultra, night, 1920 × 1080, seed 7, no NPCs and 480 measured frames after warmup. The fixed route ended at the same x and z every time. The old build was ceaff97. The new build contained the integrated controller, menu and sponsor changes before the last navigation and spacing edits. The probes shared the desktop with other activity.

| Version | CPU median / p95 / p99 / max, ms | GPU rolling median, ms | Median draws | New pipelines | Dynamic vertex uploads, MB |
| --- | --- | --- | --- | --- | --- |
| Old 1 | 6.4 / 8.7 / 10.3 / 23.6 | 3.63 | 227 | 0 | 61.26 |
| New 1 | 7.1 / 9.4 / 10.6 / 20.1 | 6.66 | 226 | 0 | 61.23 |
| New 2 | 7.1 / 9.0 / 11.0 / 19.8 | 5.95 | 227 | 0 | 61.23 |
| Old 2 | 6.9 / 9.3 / 11.2 / 20.4 | 6.32 | 227 | 0 | 61.23 |

The CPU p95 stayed below 16.67 ms, with slower individual frames on both versions. The old version's GPU time varied substantially. The new measurements straddle the second old measurement. This sample cannot isolate a GPU regression or guarantee 60 presented frames per second. The vertex counter excludes textures, uniforms, index buffers, readbacks and initial allocation. This route measures riding and streaming, not time to navigate the menus.

The existing [crash response](riding-falls.md) and snow impact sample were retained. Six player and NPC collision tests passed across 30, 60 and 144 Hz. In a separate browser CPU test, 48-step tree falls at 60 Hz with the solver enabled added about 10 microseconds per player update and 8 per crowd rider. The local sound decoded at 48 kHz, mono, 0.79 seconds, with a peak of −6.21 dBFS. Listening in a crowded run and judging the physical controller feel are still open.

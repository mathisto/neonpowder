# 05 Controls: snowboarding trick schemes, Gamepad API facts, recommended mapping

Status: research pass, 2026-12-20. Source keys [S#] are listed at the end. Anything we could not verify is marked **UNVERIFIED**.

## Summary

- Two trick-input families dominate. Button-plus-direction (SSX Tricky, SSX 3, THPS 1+2, Cool Boarders 2) gives a fixed set of named tricks per button combination. Stick-driven flicks or held stick positions (skate. 2007, Steep, Shredders, OlliOlli World, Riders Republic's Trickster preset) trade a flat button list for analog expression. Reviewers praise the first for readability and the second for feel, and they complain that stick tricks are hard to read and sometimes miss inputs [S14][S17][S21][S23].
- SSX Tricky and SSX 3 share the pattern we want: hold to crouch, release to jump, pre-wind spins and flips with the D-pad while crouched, then finish them in the air. Grabs are a held button [S9][S10].
- THPS 1+2 maps eight grab, flip and grind tricks to one button plus one of eight directions. The PC version of that scheme uses W/S for manuals, A/D for air spins and Q/E for air turns [S11].
- Riders Republic and Steep both place tricks on the right stick and make the camera follow the rider automatically during the air, which conflicts with free-look. Steep's PC version locks the camera during runs, so the mouse is used only for tricks there [S16][S20].
- The Gamepad API standard mapping is positional. Indices 0 to 3 are the face cluster, 4 to 7 are shoulders and triggers, 10 and 11 are stick clicks, 12 to 15 are the D-pad, and 16 is the center button. Triggers are buttons 6 and 7 with an analog `value` [S1].
- Rumble uses `vibrationActuator.playEffect("dual-rumble", ...)`. Firefox does not expose `vibrationActuator` in the snapshot we checked, and we could not confirm Chrome or Edge support in this pass [S2][S8].

## Per-game mapping table

Columns: steering, pre-jump charge, jump, spins/flips, grabs, rails/grinds, boost, camera. Blank cells are where the source gave nothing; those cells are **UNVERIFIED**.

| Game | Steer / carve | Charge / jump | Spins and flips | Grabs | Rails / grinds | Boost, tweak, reset | Camera |
|---|---|---|---|---|---|---|---|
| SSX Tricky (GameCube) [S9] | Left stick or D-pad | Hold A to crouch, release to jump; longer crouch, higher jump | Air: hold X, then stick or D-pad left/right (spin), up/down (flip). On crouch: D-pad left/right pre-spins, up gives front flip, down gives back flip | Hold Z, L or R (any one) | A jumps onto rail; stick left/right balances | B on ground = boost; B in air while grabbing = tweak; Y resets after crash | Not listed |
| SSX Tricky (PS2) | **UNVERIFIED** (same design family; not fetched) | | | | | | |
| SSX 3 (PS2) [S10] | D-pad or left stick | X crouches; X releases jump; D-pad pre-winds during crouch | D-pad in air, "late spins and flips" | L1, R1, L2 or R2 grab in air; no direction selection listed | **UNVERIFIED** | Square tweak in air; Square boost on ground; left stick up or D-pad up builds speed; Select resets | Right stick = board press; camera not listed |
| SSX (2012) [S26] | Left stick steers and spins (T3 review) | Right stick jumps (T3 review) | Left stick | Shoulder controls; right stick direction for grabs (Tricky-style) | **UNVERIFIED** | Boost moved to right trigger (GamesRadar) | **UNVERIFIED** |
| Tony Hawk's Pro Skater 1+2 (Xbox) [S11] | Left stick or D-pad | Air turning: left stick/D-pad; bumpers turn left/right in air | Flip button + one of 8 directions. Left/right = kickflip/heelflip; up = impossible; down = pop shove-it; diagonals = hardflip, inward heelflip, varials | Grab button + one of 8 directions (melon, indy, nosegrab, tailgrab, japan, madonna, benihana, airwalk) | Grind button + direction (50-50 with no direction; noseslide, tailslide, nosegrind, 5-0, overcrook, crook, feeble, smith) | Manuals: up then down; nose manual: down then up; pogo: Y+Y in manual | **UNVERIFIED** |
| THPS 1+2 (PC) [S11] | A/D | Space to jump and crouch | A/D spins in air; Q/E turns in air | Grab button bound to a key the source did not name (glyph only) | Grind glyph; key UNVERIFIED | Ctrl breaks out of vert and switches stance | Mouse = camera |
| Cool Boarders 2 (PS1) [S12] | D-pad; Square + D-pad for sharp turn | X jumps; D-pad down = tuck; D-pad up = weight shift | Hold X + left/right = 180/260/540; hold X + up/down, release = flip; L1 in air = shifty | D-pad + R1/R2/L1/L2 selects grab (method, mute, nose, tail, indy, stale fish, tweaks, stiffie) | L1/R1 on narrow rail = stance change or rail slide | **UNVERIFIED** | Triangle = change view |
| Cool Boarders 2001 (PS2) | D-pad | X jumps | **UNVERIFIED** | **UNVERIFIED** | Triangle = railslide; L2 + R2 = rail spins (search snippet only) | **UNVERIFIED** | **UNVERIFIED** |
| Shaun White Snowboarding (PS2) [S13] | **UNVERIFIED** | X jump/bonk | Square = flip; L1/R1 = spin left/right | Circle = grab | Triangle = slide/plant | L2/R2 = revert/switch | **UNVERIFIED** |
| 1080° Snowboarding (N64) | **UNVERIFIED** | **UNVERIFIED** | Aerial spins 180 to 1080 score more as spin count rises [S29] | **UNVERIFIED** | **UNVERIFIED** | **UNVERIFIED** | **UNVERIFIED** |
| Steep (Xbox One, PS4) [S14][S15] | Left stick | **UNVERIFIED** | Left stick left/right = spin; forward/back = barrel roll or flip | Hold RB (PS4 R1) for a grab; right stick sets hand position just before holding LT/RT, and can be changed mid-grab (Twinfinite lists triggers, Red Bull lists bumpers; conflict unresolved) | **UNVERIFIED** | **UNVERIFIED** | **UNVERIFIED** |
| Steep (PC) [S16] | **UNVERIFIED** | **UNVERIFIED** | **UNVERIFIED** | Remappable per discipline; default key bindings **UNVERIFIED** | **UNVERIFIED** | Mouse acceleration slider can be set to zero | Camera locks during runs; mouse and keys used for tricks |
| Riders Republic (PC/console) [S19][S20] | Racer or Trickster preset | **UNVERIFIED** | Trickster: tricks on right stick; camera auto-follows | Up + left stick = toxic grab / tailgrab (table in ggrecon/gameskinny, PC key column not confirmed) | **UNVERIFIED** | **UNVERIFIED** | Trickster camera automatic |
| Shredders (2022) [S21] | Left stick = body | **UNVERIFIED** | Pull left stick back for backflip; combined with right stick for board flips | Grab + right stick direction | Right stick (grinds tied to approach angle) | **UNVERIFIED** | **UNVERIFIED** |
| skate. (2007) [S22] | Right stick = board; left stick = body orientation | Pull right stick down, flick back up = ollie; reverse = nollie | Flick up/right = kickflip; up/left = heelflip; flicks alone = flips only | Left/right trigger = hand grab; flick plus trigger = grab tricks | **UNVERIFIED** | **UNVERIFIED** | **UNVERIFIED** |
| OlliOlli World (2022) [S23] | Left stick (flick or turn) | Timed press of A/X on landing | Left stick flick or turn | Hold right stick | Hold stick in a direction to grind | **UNVERIFIED** | **UNVERIFIED** |
| Amped 3 (Xbox 360) [S24] | **UNVERIFIED** | **UNVERIFIED** | Tricks moved from right stick to face buttons (GameSpot) | Face buttons; holding a button starts basic tricks and grabs (GameSpot) | **UNVERIFIED** | Butter tricks on face buttons (HEXUS) | **UNVERIFIED** |
| Session, Skater XL | Not researched | | | | | | |

Notes on the table:

- Amped 2 is the predecessor. Its spins, flips and off-axis tricks are stick-directed in the air, and tweaks use the triggers [S25]. We did not apply those to Amped 3.
- 1080° Snowboarding on N64 has no PS2 version. The search returned no button map, so that row stays open.

## What players praise and what they dislike

Praised:
- Button-plus-direction tricks give a fixed, readable list. THPS 1+2 uses one button plus 8 directions per trick family [S11]. Reviewer praise for this specific point was not found in our pass.
- Pre-jump charge with D-pad pre-wind (SSX 3, SSX Tricky) lets the player plan a trick before the jump [S9][S10].
- Stick-flick tricks in OlliOlli World feel "fluid" and balance timing against landing; one review calls the feel right once learned [S23].
- skate. flick-it gives analog control over trick direction and power [S22].

Disliked:
- Steep's trick input is widely criticized. One review calls the trick controls the worst it has seen in years [S17]. Another review says the keyboard and mouse scheme emulates a gamepad rather than being designed for mouse [S16]. Twinfinite advises turning off the Trick Safety setting [S15].
- Shredders has no in-game command list, so players rely on memory [S21].
- OlliOlli World's manual and grind inputs are easy to confuse. Reviewers call the system a learning curve, and the in-game Tricktionary helps [S23].
- OlliOlli World's keyboard controls are poor; reviewers recommend a pad [S23].
- Steep PC: the camera locks during runs and the mouse is used only for trick input [S16].

## Gamepad API facts

Source: the W3C Gamepad spec [S1], MDN [S2][S3][S4] and web.dev [S5].

Standard mapping (spec wording: indices are positional, and `mapping` is `"standard"` when the layout matches):

| Index | Spec location | Conventional name (not in spec) |
|---|---|---|
| 0 | Bottom, right cluster | A (Xbox) / Cross (PS) |
| 1 | Right, right cluster | B / Circle |
| 2 | Left, right cluster | X / Square |
| 3 | Top, right cluster | Y / Triangle |
| 4 | Top left front | LB / L1 |
| 5 | Top right front | RB / R1 |
| 6 | Bottom left front (analog value) | LT / L2 |
| 7 | Bottom right front (analog value) | RT / R2 |
| 8 | Left, center cluster | Back / Select (inferred) |
| 9 | Right, center cluster | Start (inferred) |
| 10 | Left stick pressed | LS |
| 11 | Right stick pressed | RS |
| 12 to 15 | D-pad up, down, left, right (inferred from location) | |
| 16 | Center | Home / Guide (inferred) |

Axes: 0 = left stick X, 1 = left stick Y, 2 = right stick X, 3 = right stick Y. Negative X is left, negative Y is up [S1].

Xbox versus PlayStation: the spec assigns indices by physical location, so an Xbox pad and a PlayStation pad that both report `"standard"` use the same indices. A 2013-era Mozilla post and a bug thread say Chrome applies a mapping layer that makes more pads report `"standard"` (old sources, not re-checked). Firefox recognized the DualSense as a standard gamepad after bug 1849039 was fixed [S6]. The MDN and web.dev pages we fetched discuss only Xbox 360 examples, and MDN notes that PS3 and generic pads may have different layouts when they are not remapped [S4][S5]. Pads that are not remapped report `mapping` as `""` [S3].

Triggers: under the standard mapping, triggers are buttons 6 and 7, and `GamepadButton.value` gives the 0 to 1 analog position. Use `buttons[6].value` and do not look for a separate trigger axis [S1][S5].

Deadzones: the spec gives no deadzone value. It says only that the browser chooses a threshold for counting interaction [S1]. MDN's example uses a 0.5 threshold on the X axis, which is a game-specific choice and is too large for precise steering [S4]. The commonly used radial-deadzone values in engines are **UNVERIFIED** in this pass. A radial deadzone (magnitude-based, then rescaled) is the standard fix for diagonal drift. The MDN example also has a bug: `update()` stores axes as strings after `toFixed`, so `axesStatus[0].x` is undefined. Use `parseFloat` on the stored value [S4].

Rumble: `GamepadHapticActuator.playEffect(type, params)` takes `"dual-rumble"` with `strongMagnitude` and `weakMagnitude` (0 to 1), or `"trigger-rumble"` with `leftTrigger` and `rightTrigger` (0 to 1). It also takes `duration` and `startDelay` in milliseconds. It resolves to `"complete"` or `"preempted"`. It rejects with `NotSupportedError` for an unsupported type, `TypeError` for an invalid type, and `InvalidStateError` when the document is hidden or not active. The spec recommends a 5-second maximum duration [S1][S2].

Browser support:
- Chrome and Edge: **UNVERIFIED** in this pass. The MDN compatibility table did not load in our fetch [S2].
- Firefox: caniuse lists `vibrationActuator` as not supported in the snapshot we checked, while `hapticActuators` is exposed and the DualSense haptics request (bug 1747681) is open [S7][S8]. Treat Firefox as no rumble until verified on the current release.
- MDN marks the feature Limited availability. web.dev describes gamepad support as broad [S2][S5].

Other notes:
- Gamepad events fire only after user interaction while the page is visible [S4].
- In an iframe, the page needs `allow="gamepad"` [S5].
- Feature-detect with `'getGamepads' in navigator`. Read the pad inside the game loop, not once at start [S5].
- Mapping: `Gamepad.mapping` is `"standard"` or `""` (and `"xr-standard"` for WebXR) [S3].

## Camera convention: free look with timed recenter

Third-person games usually let the player look around with the mouse or right stick, then return the camera behind the rider after a short delay or when the look input is released. Engine forums describe the same pattern: free look while held, then a smoothed return after a delay, with the return suspended while aiming [S27]. We found no game-design source that sets a standard delay. The value is **UNVERIFIED** and should be tuned by feel.

## Recommended mapping: gamepad (Xbox-style, standard mapping)

| Control | Binding | Justification |
|---|---|---|
| Steer, ground | Left stick X (D-pad left/right also steers) | SSX Tricky and SSX 3 steer on the left stick or D-pad [S9][S10]. |
| Crouch and charge | Hold A (button 0) | SSX Tricky holds A to crouch and charges jump height [S9]. |
| Jump, release | Release A | Same as SSX Tricky. Matches the charge model. |
| Double jump | A again in air | Already built; keeps the same button. |
| Pre-wind spin or flip | Right stick while crouched | Pre-wind is SSX 3's and SSX Tricky's crouched D-pad mechanic [S9][S10]. Using the right stick keeps the D-pad free. |
| Air rotation | Right stick in air (horizontal = spins, vertical = flips, diagonal = off-axis flips) | Stick-driven rotation is the Steep, Riders Trickster and skate. pattern [S15][S19][S22]; one stick, analog degrees. |
| Grab | Hold RB (button 5) with left stick direction selecting one of 8 grabs | THPS 1+2 uses one grab button and 8 directions [S11]; RB is Steep's grab button [S14]. Left stick direction stays readable. |
| Grab hand position | Left stick direction while held (second layer) | Optional; keeps v1 to 8 grabs. Mirrors Steep's hand-position idea [S15]. |
| Boost, ground | B (button 1) | Matches SSX Tricky's ground boost [S9]. |
| Tweak, in air while grabbing | B in air | Matches SSX Tricky [S9]. |
| Rail: mount | A near rail | SSX Tricky A jumps onto rails [S9]. |
| Rail: balance and rotate | Left stick | SSX Tricky balances and rotates with the stick on rails [S9]. |
| Rail trick | X (button 2) + left stick direction | Button plus direction, as in THPS grinds [S11]. |
| Stance switch | LT (button 6) | SSX 3 and Shaun White use shoulder triggers for revert or switch [S13]. |
| Reset | Y (button 3) | SSX Tricky resets with Y [S9]. |
| Camera look | Right stick (ground only; in air it drives rotation) | Keeps camera on the stick when rotation is not needed. |
| Camera recenter | RS click (button 11) and auto-recenter after about 1.5 s of no look input (UNVERIFIED tuning) | RS click is a shortcut; auto-recenter matches the convention in [S27]. |
| Pause | Start (button 9) | Common convention; SSX 3 uses Start for pause [S10]. |
| Rumble | Landing impact, wake bumps, rail contact via dual-rumble; feature-detect | Dual-rumble is standard in the API [S2]; Firefox is not verified [S8]. |

## Recommended mapping: keyboard and mouse

| Control | Binding | Justification |
|---|---|---|
| Steer, ground | A / D | THPS 1+2 PC uses A/D for flatland turns and air spins [S11]. |
| Speed up and speed check | W / S on ground | SSX Tricky uses stick up to build speed and down to check it [S9]. |
| Crouch and charge | Hold Space | THPS 1+2 PC uses Space for jump and crouch [S11]. |
| Jump | Release Space | Same charge model as the pad. |
| Double jump | Space again in air | Matches the pad. |
| Air spins | Q / E (left and right) | THPS 1+2 PC uses Q/E for air turns [S11]. |
| Air flips | W / S in air (forward and back), diagonals with Q/E for off-axis flips | THPS 1+2 PC uses W/S for manuals [S11]; reusing W/S in air avoids a new key. |
| Pre-wind | Hold Space and tap Q/E or W/S while crouched | Matches SSX 3 and SSX Tricky pre-wind on the D-pad [S9][S10]. |
| Grab | Hold Left Shift; arrow keys pick one of 8 grabs | Frees WASD and Q/E for steering and rotation; arrow keys are otherwise unused. |
| Boost and tweak | F (ground boost; in air while grabbing = tweak) | Matches SSX Tricky's B [S9]. |
| Rail mount | Space near rail | Same as the pad's A. |
| Rail balance | A / D | Same as the pad's left stick. |
| Rail trick | R + arrow key | R is free; arrow key picks direction, like the pad's X + stick. |
| Stance switch | Ctrl | THPS 1+2 PC uses Ctrl for stance switch [S11]. |
| Reset | Backspace | Reset is on the pad's Y; Backspace is unused. **UNVERIFIED** as a convention. |
| Camera look | Hold right mouse button, move mouse | Matches the user's original ask ("hold right click"); mouse look is limited to when the button is held, so rotation keys are not affected. |
| Camera recenter | Release right mouse, and auto-recenter after about 1.5 s (UNVERIFIED tuning) | Matches the free-look convention [S27]. Steep's PC version locks the camera during runs, so we avoid that [S16]. |
| Mouse-only look (optional) | Setting: mouse moves camera with no button held | Offered as a toggle; the user has said they are undecided. |
| Mouse wheel | Zoom camera | Common third-person convention; UNVERIFIED for this game. |
| Pause | Esc | THPS 1+2 PC pause key [S11]. |

## Open items

- Session and Skater XL were not researched. Their rows are empty.
- Steep's PC default key bindings and recenter key were not found [S16].
- SSX Tricky PS2 and Cool Boarders 2001 were not checked beyond search snippets.
- Chrome and Edge `vibrationActuator` support was not verified.
- The rail-trick and reset keys in the keyboard mapping are proposals, not verified conventions.

## Sources

- [S1] W3C Gamepad spec, standard mapping and haptics. https://www.w3.org/TR/gamepad/ and https://w3c.github.io/gamepad/#remapping
- [S2] MDN, GamepadHapticActuator.playEffect. https://developer.mozilla.org/en-US/docs/Web/API/GamepadHapticActuator/playEffect
- [S3] MDN, Gamepad.mapping. https://developer.mozilla.org/en-US/docs/Web/API/Gamepad/mapping
- [S4] MDN, Implementing controls using the Gamepad API. https://developer.mozilla.org/en-US/docs/Games/Techniques/Controls_Gamepad_API
- [S5] web.dev, The Gamepad API. https://web.dev/articles/gamepad
- [S6] Mozilla Bugzilla 1849039, DualSense standard mapping in Firefox. https://bugzilla.mozilla.org/show_bug.cgi?id=1849039
- [S7] Mozilla Bugzilla 1747681, DualSense haptics request. https://bugzilla.mozilla.org/show_bug.cgi?id=1747681
- [S8] caniuse, Gamepad API vibrationActuator. https://caniuse.com/mdn-api_gamepad_vibrationactuator
- [S9] Almar's Guides, SSX Tricky GameCube controls. https://almarsguides.com/retro/walkthroughs/gamecube/games/ssxtricky/misc/controls/
- [S10] Almar's Guides, SSX 3 PS2 controls. https://almarsguides.com/retro/walkthroughs/ps2/games/ssx3/misc/controls/
- [S11] Activision, Controls and tricks in THPS 1+2 (includes PC defaults). https://support.activision.com/tony-hawks-pro-skater-1-2/articles/controls-and-tricks-in-tony-hawks-pro-skater-1-2
- [S12] Almar's Guides, Cool Boarders 2 PS1 controls. https://almarsguides.com/retro/walkthroughs/ps1/games/coolboarders2/misc/controls/
- [S13] Almar's Guides, Shaun White Snowboarding PS2 controls (partial). https://almarsguides.com/retro/walkthroughs/ps2/games/shaunpalmersprosnowboarder/misc/controls/
- [S14] Red Bull, Steep tips and hints. https://www.redbull.com/us-en/steep-tips-and-hints-red-bull-games
- [S15] Twinfinite, Steep advanced tricks. https://twinfinite.net/guides/steep-how-to-do-advanced-tricks/
- [S16] Prima Games, Steep PC technical review. https://primagames.com/featured/steep-pc-technical-review
- [S17] Stevivor, Steep review. https://stevivor.com/2016/12/review-steep/
- [S19] MagicGameWorld, Riders Republic controls guide (PC and Xbox). https://www.magicgameworld.com/?p=147068
- [S20] GGRecon, Riders Republic controls (Racer or Trickster). https://ggrecon.com/guides/riders-republic-controls-racer-trickster
- [S21] TheGamer, Shredders beginner tips. https://www.thegamer.com/shredders-beginner-tips/ and NME, Shredders review. https://www.nme.com/reviews/shredders-review-3185454
- [S22] Operation Sports, skate. flick-it controls explained. https://www.operationsports.com/skate-flick-it-controls-explained-how-to-perfect-your-technique
- [S23] Tom's Guide, OlliOlli World review. https://tomsguide.com/reviews/olliolli-world ; Pocket Tactics, OlliOlli World Switch review. https://www.pockettactics.com/olliolli-world/switch-review ; Press Start, OlliOlli World review. https://press-start.com.au/reviews/xbox-series-x-reviews/2022/02/04/olliolli-world-review-skate-or-die/
- [S24] GameSpot, Amped 3 hands-on. https://www.gamespot.com/articles/x05-amped-3-hands-on/1100-6135059/ ; HEXUS, Amped 3 review. https://m.hexus.net/gaming/reviews/xbox-360/4527-amped-3-xbox-360-review/?page=2
- [S25] StrategyWiki, Amped 2 controls. https://StrategyWiki.org/wiki/Amped_2/Controls
- [S26] T3, SSX (2012) review. https://t3.com/reviews/ssx-review ; GamesRadar, SSX hands-on. https://gamesradar.com/ssx-anally-retentive-series-purists-hands-on ; Speed Demos Archive, SSX (2012). https://kb.speeddemosarchive.com/SSX_(2012)
- [S27] Unity forums, Cinemachine FreeLook recentering. https://discussions.unity.com/t/cinemachine-freelook-third-person-disable-enable-following-mouse-movement/806524 ; Unreal forums, camera centering behind the player. https://forums.unrealengine.com/t/center-the-camera-behind-the-player-when-not-touching-the-stick/1522914
- [S29] speedrun.com, 1080° Snowboarding mechanics. https://www.speedrun.com/1080snowboarding/guide/llsnb

Not fetched: the StrategyWiki THPS 8 controls page (returned 403 at fetch time) and the Steep and Riders Republic official manuals.

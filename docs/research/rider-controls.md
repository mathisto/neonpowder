# Rider control and takeoff study

A flat hop should let you turn a 180, bone out the board or charge for a 360. Find a lip or a drop to go inverted. Advanced puts rotation on the shoulders, leaving the left thumb free to balance while the right thumb runs the camera. Classic keeps the familiar stick scheme. Existing preset selections survive.

## How other games divide the work

| Evidence | Decision for Neon Powder |
| --- | --- |
| The [Shredders developer interview](https://premortem.games/2022/03/21/shredders-shows-that-indie-developers-can-do-realistic-sports-games/) explains why landing a difficult trick should feel earned. The section “Control is key” describes separate rider and board sticks with preloading. | Keep distinct actions for the rider and the board. Reserve a real terrain advantage for flips. A second trick stick would displace our camera. |
| The [Tony Hawk’s Pro Skater 1 + 2 control chart](https://support.activision.com/uk/en/tony-hawks-pro-skater-1-2/articles/controls-and-tricks-in-tony-hawks-pro-skater-1-2) pairs steering with airborne spins and uses ordered vertical inputs to enter manuals. | Classic already supports the steering-to-spin transition. Advanced can keep continuous pressure to hold a manual and use vertical corrections without the entry sequence. |
| [EA’s skate. controls](https://www.ea.com/games/skate/skate/news/get-control) separate steering from flip tricks and board adjustments. [One player’s visualizer request](https://forums.ea.com/discussions/skate-en/flick---it-visualiser-small-change-for-better-manuals/12693177) asks for a visible manual threshold. | Preserve a dedicated correction axis. Align the needle with its control and explain the trigger threshold in Controls. The forum post is a usability clue, not evidence of prevalence. |
| Ubisoft’s [Riders Republic accessibility interview](https://news.ubisoft.com/en-us/article/6zMpXnJAI44AWNqmm2N6LK/accessibility-spotlight-riders-republic) outlines adjustable assistance and dead zones. Its [landing guide](https://www.ubisoft.com/en-ca/help/riders-republic/gameplay/article/landing-modes-in-riders-republic/000098980) details automatic, manual and release-assisted landing. | Preserve automatic completion of a rotation once it starts. Filter a low hop before committing the rider to an impossible inversion. |

These sources document design choices. None establishes that a given mapping is faster to learn for our players.

## Riding

In Advanced, either bumper spins and the triggers flip in the air. The left stick still steers and balances on a rail. Its vertical axis pitches the board in the air by up to 16° without scoring a rotation. The board levels near contact. Keep the right stick for looking around.

On snow, hold the full right trigger for the leading end or the left for the trailing end. Nudge the left stick opposite the vertical needle. Release the trigger to finish. The keyboard uses Q or E with the current tuck and brake bindings for correction. Classic keeps horizontal correction during a vertical hold. A trigger held through takeoff must be released before initiating a flip.

Retaining fully independent rotation channels on both stick and shoulders would preserve two muscle memories in the same preset. It also leaves the same stick gesture asking for weight and rotation at once. A separate preset gives that choice without a new modifier chord.

## Airtime

On ce12fda the standard 10.6 m/s pop under 17 m/s² gravity gives about 1.25 s on level ground. At 576°/s that leaves time for almost two full flips. Making every pop shorter would change clearance to rails and low helicopter passes.

Keep the trajectory. On a charged or tapped open-slope takeoff sample the landing surface once, 0.62 s down the ballistic path. The ordinary apex clears a constant slope by about 3.3 m. Below 4 m predicted clearance, limit spin to 315°/s and turn a flip request into a short board pitch. Actual clearance reaching 4 m opens full tricks even if the initial prediction missed the drop. Authored kickers, lip airs and existing non-ollie launches keep their rotation rates.

The measurement is a heuristic. A narrow terrain depression under the sample can grant a flip too early. Look for false unlocks over gullies and late unlocks off long rollers before tuning the threshold. There is one extra height sample per unmarked pop and no new continuous terrain scan.

## Helicopter

The old rotor check covered descending crossings and skipped the whole catch state. A rising skid could also meet the board and a dismount could inherit the launch speed from a sudden aircraft clearance correction. These are reproducible paths through the code. The original reported four-flip incident has no saved controller trace.

Check both directions at the swept crossing in the helicopter’s local frame. Stop upward motion on a strike. Keep the descending catch exception, reject rising board pickups and departing aircraft, and cap skid dismounts at a 5.2 m/s relative pop with at most 4 m/s upward inheritance. Ordinary rails keep their existing pop.

## Checks

Run `node --test src/core/input.test.mjs src/character/ollie.test.mjs src/features/machines/decks.test.mjs` from game/. Automated cases at 30, 60 and 144 Hz landed a charged flat 360 without an inversion, preserved flips on a kicker and a falling landing, corrected a manual against steering, limited a fast upward skid dismount and intercepted an upward rotor crossing. Simulated pad tests cover the two presets and held triggers.

A useful human trial is three attempts per preset to carry a nose and a tail press for four seconds, land a flat 360 and turn one flip over the same natural drop. Record accidental tricks, time balanced and whether a correction changed the rider's line. If a player repeatedly steers to correct the vertical meter, revisit that mapping and its explanation together.

## Snowcat ramp inspection

The sponsor ink is projected in the material. It has no second mesh to fight the tread. In the shipped cat.npm, mesh simplification collapsed the underside into the tread at the two lower detail levels. The export now keeps both thin plates intact. The current asset reuses just the close deck faces, normals and texture coordinates, quantized into each existing body stream. The rest of the vehicles and their collision paths stay unchanged.

For each detail level, cast 23,088 vertical rays through the positive-X half of the front ramp at 15 mm spacing, starting at x=0.001 and z=2.8, ending before x=1.55 and z=6.13. The share where the two highest positive-surface hits were within 5 mm fell from 49.14% to 1.14% at medium detail and 66.26% to 0.035% at far detail. The unchanged close model measured 0.46%. Small overlaps can occur at embedded hardware. The asset grew by 3,655 compressed bytes, adding 232 and 240 triangles at those levels and no extra draw calls. The model test checks both ends for thickness and agreement with close tread height. Geometry alone cannot prove that a moving view is free of all shimmer.


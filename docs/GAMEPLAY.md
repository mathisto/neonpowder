# Gameplay: controls, tricks, park

This records what M1 built and which research findings shaped it. The research itself is in
`research/05-controls.md` (control schemes across SSX, Tony Hawk, skate., Steep, Riders Republic and
others) and `research/06-park-and-tricks.md` (park features, trick vocabulary, scoring, judging).

## Controls

| Action | Gamepad (standard mapping) | Keyboard and mouse |
|---|---|---|
| Carve | Left stick | A / D or arrows |
| Tuck, brake | RT, LT | W, S on the snow |
| Jump | Hold A to crouch, release | Hold Space, release |
| Double jump | A in the air | Space in the air |
| Spin, flip | Left stick in the air (diagonal is off-axis) | A/D spin, W/S flip in the air |
| Grabs | X Indy, B Melon, Y Method, RB Nose, LB Tail | `J` Indy, `K` Melon, `L` Method, `I` Nose, `U` Tail; left click Indy |
| Look | Right stick; click it to recenter | Click to capture the mouse, then move it |
| Hold the view | n/a | Hold right click |
| Mute | n/a | `M` |
| Next music track | View (Back) | `N` |

The view swings back behind the rider 1.2 s after the mouse or stick stops moving.

## Decisions

- **Air rotation on the left stick, as in SSX.** The research found stick-driven trick schemes (skate., Steep,
  Shredders) praised for feel but criticized for missed inputs and readability, with Steep's taking the
  harshest reviews. SSX Tricky and SSX 3 rotate with the movement stick, which keeps the right stick free for
  the camera. The controls agent recommended right-stick rotation; we rejected that because it would take
  the camera away from the player in the air.
- **Hold to charge, release to jump.** SSX Tricky, SSX 3 and THPS all charge on a held button. The charge
  curve eases in, so the last of a 0.6 s hold is worth the most: a tap clears about 0.7 m, half a charge
  1.6 m, a full charge 3.4 m on the open slope. A bar under the rider fills while charging, the pad buzzes
  harder as it builds and ticks when it is full, and the release kicks the camera. A berm or crest hop
  keeps a held charge; let go in the air and the jump fires on touchdown.
- **A held stick does not trick off a bump.** Holding W to tuck, or a carve, over a mogul used to throw a
  flip or spin. Now an axis held at takeoff does nothing in the air until it returns near center. A
  deliberate jump still lets a held carve pre-wind the spin, as in SSX; W and S always need a fresh press.
- **Rotation finishes itself.** Releasing the stick carries a spin to the next 180 and a flip to the next 360,
  as SSX does. The skill is timing the input against the airtime. Spins run at 720°/s and flips at 576°/s,
  so a 360 fits a charged jump on the open slope and bigger spins need a kicker.
- **Forgiving landings.** Within 26° of a clean angle lands clean, within 54° lands sketchy (18% speed
  lost, half points), beyond that bails. Holding a grab into the landing makes it sketchy.
- **Names follow real composition:** direction, flip family and count, spin, grab. For example "BS Double
  Cork 1080 Tweaked Indy". From switch, frontside spins are called Cab.
- **One air can hold several tricks.** A rotation started after the last one finished is a new trick, so
  "BS 180 Method + Switch Backflip" is two tricks in one air, each named and scored.
- **Chains, as in Tony Hawk.** Every trick landed within 3.5 s of the last (on the snow; air and rails do not
  count down) joins the chain. The chain's points multiply by how many tricks it holds, up to 12, and bank
  into the score when the window runs out. A bail loses the whole chain. A small ollie with a grab counts as
  a trick, which is how to link features that are far apart.
- **Points.** Rotation (120 per 180°, 450 per flip, 1.4x when both), grabs (150 plus 250 per second held),
  and the air itself (220 per second past 0.5 s, 25 per metre of height, 4 per metre of distance). A
  sketchy landing halves the air's points. Repeating a trick within the last eight decays it by 0.6x per
  repeat.
- **Style rank.** A meter in the spirit of character-action rank meters, with our own snow ranks: Dusting,
  Flurry, Squall, Blizzard, Whiteout, Avalanche. Tricks fill it; speed and hard carving slow its drain;
  two seconds without a trick starts the drain; a bail takes most of it. The rank multiplies every chain
  banked while it holds, from 1x to 3x.
- **Bails hurt.** The body keeps its rotation and cartwheels down the hill for 1.7 s, the world drops to
  a crawl for a moment, the screen flashes red at the edges, the pad slams twice, a ring of snow blows out
  and the sound is a body hit with a run of bone cracks. The card names an injury.
- **Records** persist in the browser's local storage: hang time, distance, height, top speed, rotation,
  flips, best trick, best chain and longest chain.

## Sound

All sound is synthesized with the Web Audio API in `src/audio/sfx.js`; no samples ship yet. Wind is
band-passed noise that rises with speed, gusts, and pans through a carve. The carve hiss is low and soft
in powder and bright in a packed track. Rails scrape, spins whoosh, a charge rises in pitch, and landings,
chains and rank changes each have a short cue. Music is a shuffled playlist of four CC0 tracks from OpenGameArt, credited in
`game/public/music/CREDITS.md` and on screen as each starts. A bail muffles and ducks the music for a
moment. Other candidates, with licenses, are in `research/07-audio-sources.md`.

## The park

Kickers and rails come from a deterministic grid of 34 by 120 m cells. About 40% of cells hold a kicker
(1.1 to 2.6 m high, 4.5 to 8.5 m long) and 22% hold a rail (9 to 17 m) with a small feed ramp in front.
Riding straight into a feed puts the rider on the rail. The board's angle on contact picks a 50-50 or a
boardslide.

Kickers are part of the terrain bake, so they render as snow, take shadows and get carved. The CPU adds the
same formula exactly, which keeps the lip's angle sharp for the physics. `src/terrain/park.js` generates
the WGSL the bake uses, so the two cannot drift apart.

## Old tracks

The snow carries the lines of earlier riders: deterministic S-curves stamped into the deformation buffer
as they come into range. Crossing one at an angle pops the board up a little. Riding inside one is faster
than breaking fresh powder: drag gives a top speed of about 31 m/s in a track and about 25 m/s in powder.
When persistence lands, recorded runs replace these generated ones.

## Not done yet

- Rail balance and rail tricks beyond 50-50 and boardslide.
- Quarterpipes, halfpipes and step-downs.
- A breakbeat track. None of the verified CC0 candidates is one yet.
- Rumble works in Chrome and Edge through `dual-rumble`; it has not been felt on a real pad yet.

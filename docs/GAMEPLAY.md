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

The view swings back behind the rider 1.2 s after the mouse or stick stops moving.

## Decisions

- **Air rotation on the left stick, as in SSX.** The research found stick-driven trick schemes (skate., Steep,
  Shredders) praised for feel but criticized for missed inputs and readability, with Steep's taking the
  harshest reviews. SSX Tricky and SSX 3 rotate with the movement stick, which keeps the right stick free for
  the camera. The controls agent recommended right-stick rotation; we rejected that because it would take
  the camera away from the player in the air.
- **Hold to charge, release to jump.** SSX Tricky, SSX 3 and THPS all charge on a held button. A tap gives
  a small pop, and a full 0.5 s charge pops about 60% harder.
- **Rotation finishes itself.** Releasing the stick carries a spin to the next 180 and a flip to the next 360,
  as SSX does. The skill is timing the input against the airtime. Spins run at 720°/s and flips at 576°/s,
  so a 360 fits a charged jump on the open slope and bigger spins need a kicker.
- **Forgiving landings.** Within 26° of a clean angle lands clean, within 54° lands sketchy (18% speed
  lost, half points), beyond that bails. Holding a grab into the landing makes it sketchy.
- **Names follow real composition:** direction, flip family and count, spin, grab. For example "BS Double
  Cork 1080 Tweaked Indy". From switch, frontside spins are called Cab.
- **Scoring borrows from SSX and Tony Hawk.** Points come from rotation, grab time and air. Off-axis tricks
  get a 1.4x bonus. Repeating a trick within the last six decays it by 0.6x per repeat. A combo multiplier
  grows by 0.25 per landed trick, up to 4x, and resets after 2.5 s on the snow without one or on a bail.
- **Records** persist in the browser's local storage: hang time, distance, height, top speed, rotation,
  flips and best trick.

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
- Pre-winding a spin while crouched.
- Rumble works in Chrome and Edge through `dual-rumble`; it has not been felt on a real pad yet.

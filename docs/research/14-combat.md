# Fights on the mountain: prior art and the design we chose

Status: built and tested in the browser against AI riders, including side swings, steals and weapons in the snow; hits between two friends are wired and unit-tested on
the wire format, not yet played across two machines.
Date: 2026-12-21.

## What the two reference games do

- **Road Rash (1991 onward).** The rider punches at the nearest opponent by default. Everyone starts
  bare-handed, and a well-timed hit on an armed rider takes their club or chain. Hits drain a stamina bar, and an
  empty bar wipes the rider out. The nearest opponent's bar sits in a corner of the screen and runs from green to
  red. Road Rash 3 lets a rider carry more than one weapon.
  Sources: [Road Rash (1991), Wikipedia](https://en.wikipedia.org/wiki/Road_Rash_(1991_video_game)),
  [Road Rash II](https://en.wikipedia.org/wiki/Road_Rash_II), [Road Rash 3](https://en.wikipedia.org/wiki/Road_Rash_3),
  [GameSpot user review](https://www.gamespot.com/road-rash/user-reviews/2200-12585965/),
  [Freezenet review](https://www.freezenet.ca/?p=8881).
- **SSX Tricky (2001).** Racers can knock each other down, and a rider you knock down grows more hostile and
  tries to even the score later in the race. The Xbox version puts attacks on the right stick; riders also throw
  snowballs at each other.
  Sources: [SSX Tricky, Wikipedia](https://en.wikipedia.org/wiki/SSX_Tricky),
  [EA, the history of SSX](https://www.ea.com/news/history-of-ssx),
  [Nintendo Life retro review](https://www.nintendolife.com/reviews/2011/06/ssx_tricky_retro),
  [GameSpot preview](https://gamespot.com/articles/ssx-tricky-preview/1100-2801216/).

## What we adopted

- **Road Rash's stamina and weapon theft.** Every rider has a bar; an empty one knocks them down. Knock down an
  armed rider while bare-handed and their weapon is yours. A weapon has a number of uses and breaks at zero.
- **Road Rash's timed steal** (owner, after playing). Hit an armed rider while its swing at you is winding up and
  the weapon comes out of its hands. See "Steals" below for the window.
- **Road Rash's opponent bar.** The fight panel shows our bar and the bar of whoever we are fighting, amber then
  red as they empty.
- **SSX Tricky's grudges.** A cruiser or park rider who is hit and stays up comes after the attacker for 7 to 11
  seconds. Beginners never fight back.
- **Rowdy riders.** About one cruiser in six and one park rider in four is rowdy: named, armed with a ski pole,
  neon chain or shovel, and willing to start a fight with the player (three times as likely) or another rider.
- **Snowballs**, thrown with lead at a moving target, with aim assist within 25 degrees of the camera's view.
- **A shove in place of Road Rash's kick**, because a snowboarder's feet are strapped to the board.
- **Fights in free riding** (owner, 2026-12-21), with a pause menu switch: Off, Only if hit first, Rowdy riders.

- **Weapons in the snow** (owner, after playing: "next to ramps, or between trees, or hidden places"). We first
  left crates out so that weapons came only from rowdy riders; the owner wanted more to find, so weapons now lie
  beside landings, in tree runs and behind lift huts. See "Weapons in the snow" below.
- **Side swings** (owner, after playing: the first swing "looks like it's just karate chopping"). A swing is now a
  flat sweep at chest height to one side, chosen with the stick.

## What we left out, and why

- **Health that persists after a knockdown.** A rider who gets up has a full bar, so one fight never ruins a run.
- **AI riders fighting a friend's rider.** AI riders are local to each game, so they only fight the local player
  and each other.

## How it is built

- `game/src/combat/weapons.js`: the numbers. Fists, ski pole, neon chain and shovel trade reach, damage and
  cooldown; the shove does little damage but pushes hard.
- `game/src/combat/combat.js`: fighters, attacks, hits, knockdowns, grudges, the AI's chase line and the
  snowballs. An AI rider in a fight rides a point beside its foe, catches up from behind and swings within reach.
- `game/src/combat/weaponMesh.js`: weapons in hand and snowballs in flight, on the chairlift material so the neon
  strips glow at night.
- `game/src/combat/pickups.js`: weapons lying in the snow, placed by hashing the park cell, tree run or lift they
  belong to, and the weapons riders drop.
- Arm poses come from `character/figure.js`. A shove and a throw wind up, then strike along the aim. A swing
  follows `swingPath`: angles in the rider's travel frame, from straight ahead toward the swing's side. A forehand
  (the arm on that side) winds up at 2.15 rad, behind and out, sweeps through the aim at the strike and finishes
  at -0.55 rad, across the front. A backhand (a weapon swung away from the right hand) starts at 0.55 rad, close
  across the front, and finishes at 2.45 rad, behind. The hand rides 0.24 to 0.52 m out from the chest at shoulder
  height and is pulled to within 0.5 m of its shoulder (the arm reaches 0.54 m). The chest turns with the swing,
  up to 1.2 rad off the hips, and the head turns back by most of that to stay on the target. Through a swing the
  weapon points out from the chest through the hand, nearly level, so it trails at the wind-up and sweeps flat.
- Multiplayer: the attack phase, side and weapon ride in the state snapshot (`ak` carries the side as its sixth
  entry, -1, 0 or 1; an older sender's five entries read as 0, and the pose then takes the side from the aim). A
  hit on a friend is sent as a `hit` message that their game applies, with damage clamped to 60. Steals and the
  weapons in the snow are local: a friend's weapon cannot be snatched, and a weapon taken from the snow is only
  gone from the game that took it.

## Steals

An AI rider's swing is telegraphed: it takes 0.35 s to draw back (the first quarter of the swing's phase), then
sweeps at the weapon's own pace. The player's swing takes no telegraph. A swing that lands on an armed rider whose
own swing at the hitter is between phase 0.12 (half drawn back) and the strike (phase 0.45) is a steal:

| Their weapon | Window, s into their swing | Length |
| --- | --- | --- |
| Ski pole | 0.168 to 0.442 | 0.27 s |
| Neon chain | 0.168 to 0.45 | 0.28 s |
| Shovel | 0.168 to 0.47 | 0.30 s |

A bare-handed swing lands 0.19 s after the press, so the player has to press from about as the rider starts to
draw back to a quarter second after; a rising rasp plays when a rider starts winding up at the player. The steal
cancels their swing, gives them 0.7 s before they can attack again, and the hit itself still lands. A hitter who
already holds a weapon knocks theirs loose instead: it lands 1.4 m beyond them, and they cannot pick it straight
back up for 2.5 s. The sound is a square-wave clang and a rising pair of notes; the log reads "Snatched the neon
chain from Vex" or, when the hitter already holds a weapon, that the rider's chain was knocked loose, with a puff of snow between the riders and a small camera kick.

AI riders cannot time a steal, so an AI hit inside the window steals only some of the time: 40% for a rowdy rider,
12% for anyone else (measured over 400 tries each: 39.75% and 9%). The player's swing has no telegraph, so against it the
window is about 0.15 s, so the player loses a weapon this way far less often than they take one.

## Weapons in the snow

Placement is pure: each spot is hashed from what it belongs to, so every game and every friend sees the same
weapons in the same places. A spot's weapon is a ski pole 45% of the time, a neon chain 35%, a shovel 20%.

- **Landings:** 22% of kickers and rails, 9 to 15 m past a kicker's lip or 3 m past a rail's end, 3.2 m out from
  the feature's side, inside the lane the trees keep clear. Never on a feature or in a halfpipe cell.
- **Tree runs:** in a gate, between its two trees (60% of runs), and at the edge, between the outer gate trees and
  the wall of pines halfway between two gates (45% of runs).
- **Lift huts:** behind the operator's hut, on its far side from the bull wheel (50% of terminals).

Counted over a band 612 m across and 3 km down from the start: 54 by landings (of 235 features), 9 in tree-run gates
and 7 at tree-run edges (of 16 runs), and 15 behind huts (of 22 terminals). That is 85 in all, about 28 per
kilometre of descent across the band.

Riding within 1.2 m of one on the snow picks it up. Bare-handed, it is yours. Holding a weapon, we swap if it is
another kind or has more than two more hits left, and ours drops where it lay; otherwise we ride past. A taken
weapon comes back after 150 s. Dropped weapons (from a knockdown, a steal or a swap) lie for 90 s, at most 16 at
a time. Rowdy riders with empty hands ride to a weapon within 30 m downhill and pick it up; other AI riders leave
them. With the Fights option off there are none.

Each one lies flat on the snow with one end propped 10 degrees up, drawn with the same meshes as the weapons in
hand, so the neon strips glow cyan at night. Over it a magenta diamond 0.32 m tall turns, bobs and flares every
2.2 s, drawn larger with distance (2.4 times at 45 m) so it reads from far up the hill, and lit as a lift-tower
beacon at night. Weapons are drawn within 110 m of the camera, diamonds within 170 m.

## Measured in the browser

- A bare-handed swing every half second beside a rowdy rider took it from 120 to 0 stamina in seven hits. It
  knocked the player down once in return, and its knockdown gave the player its neon chain and 500 points.
- A steal set up by hand (a rowdy rider 1.3 m to the side winding up at the player with a chain or a shovel, the
  player swinging 0.1 to 0.13 s into it) took the weapon each time, canceled the rider's swing and logged the
  steal. A rowdy rider chasing the player with a ski pole swung four times in 12 s, each one telegraphed and each
  one a hit.
- A knockdown of an armed rider by an armed player dropped the shovel 2.5 m beyond it; the rider, back on its feet
  and bare-handed, rode to it and picked it up. Riding over dropped weapons gave a swap (pole for chain), a pass
  (a chain with fewer hits than ours) and a pickup when bare-handed.
- Snowballs hit riders 8, 12 and 22 m ahead and one crossing at 8 m/s 15 m ahead. A rider 30 degrees off the view
  is outside aim assist and is missed, as designed; at 28 m, the edge of the range, a speeding rider can outrun the
  lead.

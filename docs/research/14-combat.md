# Fights on the mountain: prior art and the design we chose

Status: built and tested in the browser against AI riders; hits between two friends are wired and unit-tested on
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
- **Road Rash's opponent bar.** The fight panel shows our bar and the bar of whoever we are fighting, amber then
  red as they empty.
- **SSX Tricky's grudges.** A cruiser or park rider who is hit and stays up comes after the attacker for 7 to 11
  seconds. Beginners never fight back.
- **Rowdy riders.** About one cruiser in six and one park rider in four is rowdy: named, armed with a ski pole,
  neon chain or shovel, and willing to start a fight with the player (three times as likely) or another rider.
- **Snowballs**, thrown with lead at a moving target, with aim assist within 25 degrees of the camera's view.
- **A shove in place of Road Rash's kick**, because a snowboarder's feet are strapped to the board.
- **Fights in free riding** (owner, 2026-12-21), with a pause menu switch: Off, Only if hit first, Rowdy riders.

## What we left out, and why

- **Weapon crates on the slope.** Weapons come from rowdy riders instead, which gives a reason to fight one.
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
- Arm poses come from `character/figure.js`: a wind-up, then a strike along the aim, inside the arm's reach.
- Multiplayer: the attack phase and weapon ride in the state snapshot; a hit on a friend is sent as a `hit`
  message that their game applies, with damage clamped to 60.

## Measured in the browser

- A bare-handed swing every half second beside a rowdy rider took it from 120 to 0 stamina in seven hits. It
  knocked the player down once in return, and its knockdown gave the player its neon chain and 500 points.
- Snowballs hit riders 8, 12 and 22 m ahead and one crossing at 8 m/s 15 m ahead. A rider 30 degrees off the view
  is outside aim assist and is missed, as designed; at 28 m, the edge of the range, a speeding rider can outrun the
  lead.

# Races and the midnight rail jam

Two modes in the pause menu's Modes page. `R` or D-pad left restarts whichever was ridden last.

## Races

A race is 2.1 to 2.7 km against three named rivals, about 70 to 90 seconds. The menu's Races page lists the nearest courses, the difficulty and what each rival thinks of the rider.

- **Start.** Three lamps count down. Letting go of a charged jump within 0.13 s of Go is a perfect start and comes with a boost. Within 0.3 s, or tucking on the beat, is a good one.
- **Checkpoints.** Eight to ten per course, counting the finish, each 26 m wide. Missing one costs 3 seconds. The line between them is open: groomed snow is the safe way, and trees and ramps are shorter.
- **Position.** Place, the gaps ahead and behind, and a progress bar sit at the top. A name and a distance show at the bottom of the screen when someone is close behind.
- **Best times.** Each course has a name and is the same every time. The best time and its splits are saved per course.

### The rivals

<!-- vale Vale.Spelling = NO -->

| Rival | Rides |
| --- | --- |
| Quill | Tucks and stays on groomed snow |
| Bracken | Rides close and shoves |
| Paloma | Takes every ramp and gains speed from landings |
| Fenn | Cuts through trees |
| Ottoline | Fast off the line, slower by the end |
| Sorrel | Sits behind and passes late |

Knock a rival down, or beat one narrowly, and they hold a grudge. It is saved, shows in what they say before and after the race, and sends them after the rider in later races.

### Difficulty, measured

These races were simulated on the CPU with the game's own controller, terrain heights, trees and lift towers. The scripted rider averages the speed in the second column and falls about once per race. Times are scaled to 2,400 m.

| Step | Scripted rider | Races | Won | Rival times | Falls per rival |
| --- | --- | --- | --- | --- | --- |
| Easy | 27 m/s | 24 | 17 | 96 to 100 s | 0.5 to 1.5 |
| Easy | 30 m/s | 24 | 24 | 94 to 99 s | 0.8 to 1.9 |
| Even | 30 m/s | 24 | 14 | 89 to 93 s | 0.2 to 1.3 |
| Hard | 30 m/s | 24 | 0 | 80 to 85 s | 0.1 to 0.9 |
| Hard | 33 m/s | 20 | 8 | 79 to 83 s | 0 to 1.0 |

Every rival finished every race and none got stuck. Eight more races per step at 30 and at 144 fps gave 4 wins of 8 on Even both times. Paloma misses the most checkpoints, 9 in 16 races on Even, because she commits to ramps.

Rivals ride 7% faster or slower at most on Even to stay near the rider (8% on Easy, 4% on Hard). They crash into trees and towers like anyone else. A rival too far away for the ground to be loaded moves along the course at their own pace, without physics.

<!-- vale Vale.Spelling = YES -->

## Midnight rail jam

Sixty seconds on five features: a down rail, a box, a kinked rail, a gap onto a rail and a rainbow. Night falls, the lamps on the mountain go out and eight floodlights stand around the setup.

Each pass starts with a drop off a deck and takes about seven seconds. At the bottom, after a fall or off the side, the rider is back on the deck at once and the open chain is banked.

The hype meter runs from 0 to 100 and multiplies every point, from x1 to x4.

| What happens | Hype |
| --- | --- |
| A trick not yet landed in this jam | +12, half if sketchy |
| A feature not yet ridden in this set | +8 |
| All five features | +22 and 1,500 points |
| The same trick a second time | +3 |
| The same trick again after that | −7 |
| A bail | −24 |
| Each second | −2 |

Sixteen riders and skiers stand along the fence with 66 simpler figures behind them. They turn with the rider, raise an arm for something new and jump when the meter is high. Their noise is synthesized.

## Code

Everything is in `game/src/features/rivals/`.

| File | Holds |
| --- | --- |
| `courses.js` | Courses from the hash, and finding the nearest |
| `cast.js` | The six rivals, their lines and their memory |
| `planner.js`, `raceBrain.js` | Choosing a line and riding it |
| `raceCore.js` | Clock, checkpoints, places, pace and difficulty |
| `race.js`, `gates.js`, `ui.js` | The mode, its gates and its display |
| `stage.js`, `crowd.js` | The jam's setup, lights and ring |
| `jam.js`, `jamHud.js` | The mode, the hype and its display |
| `neon.js`, `sound.js` | Glowing steel and sounds for both |

Other features read `game.features.by.rivals`: `race`, `last`, `events`, `memory`, `jam` and `jamEvents`, described at the top of `index.js`.

Two shared files changed. `npc/npcs.js` leaves riders marked `guest` alone when it recycles the crowd. `world/night.js` takes a set of lamps in `night.only` to stand in place of the mountain's.

## Tests

- `npm run probe -- tools/checks/rivals.mjs` starts, restarts, quits and finishes both modes. It fails if the rider count, hound, night switch, rails, ramps, points multiplier, music level, meshes or display differ from before.
- Every jam feature was ridden at 30, 60 and 144 fps, dead center and 0.7 m off. Of 66 approaches, 62 caught the rail. The other four came at the rainbow 0.7 m off center and at 20 m/s or more.
- CPU cost in a race is about 0.2 ms a frame for the riders' decisions, with single frames up to 6 ms while a line is planned. The jam's ring costs about 0.12 ms.

## Not done or not tested

- In the real game a script rode four full races: two on Even, both won by about 4 seconds, one on Hard for second place and one on Easy for first. The table above comes from simulation, which leaves out the jump ramps that lifts and trees add.
- Nobody has played either mode by hand, and nobody has listened to the sounds.
- On a window 720 px high the results open at the top and the buttons are below the edge. Enter and A still press them.
- Neither mode was tried in a multiplayer room. Riders and guests share 20 figures, so a full room gets a smaller ring or fewer rivals.

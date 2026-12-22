# Party modes

Tag and Hot potato, for friends in a room or against AI riders when alone. Both are on the pause menu's Modes page and
on the run button.

## What the player gets

**Tag.** One rider is it, under a lime beam that reaches 70 m up. A touch, a shove, a weapon swing or a snowball
passes it on. Whoever just passed it cannot be tagged back for 3 seconds, and the new one waits 0.8 seconds before
they can tag. The rider with the least time as it wins. A game lasts 2 or 3 minutes ("Tag length" on the Game page),
and results are ranked against games of the same length with the same number of riders.

**Hot potato.** A big snowball with a lit fuse lands on someone. It hisses and ticks faster as it burns, and its
cracks go from cyan to amber to red. Whoever holds it when it goes off is thrown into the air and loses one of two
lives. The last rider with lives wins. The fuse is 11 to 21 seconds, drawn at random and never shown.

- The snowball button (L, or Y on a pad) throws it at the rider nearest the middle of the view, up to 36 m away. The
  name of the rider it will go to is outlined.
- The ball can be dodged or jumped. A miss brings it back to whoever threw it.
- Pressing the snowball button in the third of a second before it arrives is a clean catch: 150 points, 1.5 seconds
  more fuse, and it can be thrown on at once. A mistimed press locks the catch for 0.75 seconds.
- The ball grows with each pass, from 24 cm to 62 cm in radius, which makes it easier to be hit by.
- The fuse waits while the ball is in the air, so it always goes off in someone's hands.
- Ordinary snowballs are off in this mode. A shove also passes the ball.

Whoever is it, or holds the ball, gets a small extra push (3.2 and 2.2 m/s²) and 2.5 m/s more top speed. The line at
the top says who has it, how far away they are and how the player stands. An arrow at the edge of the picture points
to them when they are out of view, or to the nearest rider to catch when the player is it.

## Alone

Three to five AI riders play ("AI riders in Tag and Hot potato" on the Game page, four by default). The others leave
the hill for the game and come back after it, and the Drifthound stays away until it is over. The AI riders lead the
rider they chase, prefer someone downhill, remember who hit them, go for whoever has the most lives, cut across a
chaser's line, hop or sidestep a ball, and throw sooner as the fuse burns. One more than 48 m behind the player, 110 m
ahead or 80 m to the side is put back 22 to 34 m behind the camera.

## In a room

Whoever starts a mode while others are in the room starts it for everyone. The others see a notice with the host's
name and the seconds left, over the results or the pause menu too, and ride in when it starts. Anyone further than 45
m from the pack is moved to it at the start, and anyone 105 m away for 2.5 seconds is brought back later.

There are no AI riders in a room with two or more people. Sharing their positions would need a second stream of
snapshots, and a room of two already has a game. Alone in a room, or when nobody else has the update, the AI riders
play.

- The host owns the game: who has it, the fuse, lives and the clock. It sends the whole state six times a second and
  at every change (`pt`, under 900 bytes with eight riders).
- The rider who is it decides that they touched someone. The rider the ball is thrown at decides whether it hit them,
  and their machine aims the throw again when it appears, since the thrower saw them a few meters behind where they
  were. The host checks each claim (`pc`) before it counts.
- Every change of hands has a number. A claim names the number it was made under, so a late or repeated one does
  nothing.
- Someone in a menu or a background tab cannot be tagged or hit, and does not keep the ball: it moves on after 5
  seconds. Someone silent for 7 seconds is out.
- When the host quits, the next rider takes over at once. When the host vanishes, the next one takes over after 0.6
  seconds if they left the room, or after 4 seconds of silence. With one rider left the game ends as "Everyone else
  left".
- The run button during someone else's game leaves the rider in it. "End run" leaves.
- Older clients ignore both message types. The relay forwards them as it is and needs no change; a test covers it.

## Where the code is

`game/src/features/party/`

| File | What |
| --- | --- |
| `rules.js` | Both games as a state machine, without Babylon or the page |
| `wire.js` | The messages: packing, checking, judging claims, following a host |
| `index.js` | Modes, rooms, controls, results, `game.features.by.party` |
| `bots.js` | How the AI riders play |
| `marks.js`, `party*.wgsl` | Beam, rings, the ball, the burst |
| `hud.js`, `party.css`, `sound.js` | Readouts and sounds |

`game.features.by.party.state` is null when neither mode is on. Otherwise it has `mode`, `phase` ("count", "play",
"over"), `room`, `holder`, `mine`, `riders`, `active`, `place`, `left`, `lives`, `heat` (0 to 1, how close the ball is
to going off), `tags` and `itFor`.

Shared files changed: `combat/combat.js` calls `onHit` when a blow lands (one line), `net/session.js` hands unknown
messages from known riders to `onExtra` and has `sendExtra`, and `net/protocol.js` names the two types in its comment.

## Tested

`npm run probe -- tools/checks/party.mjs` plays both modes against the AI riders: start, restart, quit, about 20
seconds of play, the end and the results. It throws if riders, the Drifthound's switch, the top speed, marks or
readouts are not as they were before.

- **Rules and messages**, `rules.test.mjs`, 17 tests: stale, repeated, out-of-order and hostile messages, claims
  judged once, a room with 150 to 250 ms of delay and 20% loss, a host that leaves, and the clock at 30, 60 and 144
  steps a second.
- **Relay**, `server/relay.test.mjs`: 3 tests pass, one of them new. They ran on a copy against the `ws` library
  inside playwright-core, because the relay's own packages are not installed here.
- **Two real pages** in one browser over BroadcastChannel, with 60 to 180 ms of added delay and 10% loss: the notice,
  the start, tags both ways, throws both ways, a menu opened during the game, the host quitting and a rider leaving
  the room. Both pages agreed on who had it, the lives, and the times to 0.2 seconds. Before throws were aimed again
  on arrival, 1 in 9 hit a friend who was only weaving. Afterward 21 of 22 did.
- **Speed**: in a full tuck over 6 seconds, whoever is it covers 19 m more in Tag and 15 m more in Hot potato, and
  tops out at 38 m/s against 36. The difference between 30, 60 and 144 fps is under 1 m.
- **Balance**, with a scripted player: a player who chased passed Tag on after 7 and 11 seconds, before the top speed
  was raised. In Hot potato 12 of 16 throws hit.
- **Cost**: 0.2 ms of CPU a frame, without the AI riders' own physics, which any rider on the hill costs.

## Not done or not tested

- No person has played either mode, alone or with a friend, so nobody has judged the feel, the sounds or the rumble.
- Rooms were tested with two riders in the browser. Three and more ran only in the rules tests.
- Nothing has run over the internet or through a deployed relay.
- GPU cost was not measured. The marks are eight quads and one small mesh.
- A friend's name tag and the "It" label are two separate labels, one above the other.

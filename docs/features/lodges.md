# Lodges and billboards

Log cabins beside the runs, and the sponsors' boards on timber posts. Both are scenery for now: nothing opens, nobody
asks for anything, and riding past costs nothing. The model and its look are in `docs/models/lodge.md`.

## Where they stand

Each run is cut into blocks of 520 m for lodges and 130 m for boards. A block tries places in an order taken from the
hash of the block and the mountain's seed. A lodge takes the first with room. If there is none, that block stays empty.
Over 40 mountains a kilometer of run has 1.1 lodges and 4.9 boards on average.

For a board, `readable` in `place.js` first works out how far riders can read it from three lines down the run: the
middle, and 26 m to either side. The place that is read the longest and has room gets the board, and a place that
nobody can read for at least 24 m gets none. On one of those lines a rider can read about two boards a kilometer. There are
four kinds:

| Kind | Size | Read from | Share |
|---|---|---|---|
| Single | 6 by 3 m | 60 m | 35% |
| Two in a shallow V, its point up the hill | 6 by 3 m each | 60 m | 18% |
| Big, for the far edge of a run | 9 by 4.5 m | 90 m | 39% |
| Low, by the trail | 3 by 1.5 m | 30 m | 8% |

A place has room when it is clear of all of these:

- kickers and their landings, and a lane 5 m to each side for the 185 m a rider may fly after one;
- rails with their run-ins, pipes and dyed ramps;
- race courses, slaloms and the start;
- lifts and gondolas, with the ramps and landings on their line, and light towers;
- landmarks, whales, groomed runs and the snowcats' loops;
- the middle 24 m of the run to each side, where an avalanche comes down;
- another lodge or board.

Nothing that places the rest of the mountain ever asks about a lodge. A lodge may stand up to 5 m into the woods and a
board up to 9 m, in a gap between the trees that grow there, so every tree stays. The random sequences are
untouched, because each choice here is a hash of its own.

### The first minute

Every mountain has a lodge within 400 m of the start, and boards of three sponsors within 500 m. Where the start is full, the
search tries again with less: closer to the side of a kicker's or lift's lane, up to 9 m onto the shoulder of a groomed
run, and 20.5 m from the middle. It never gives up the flights, the landings, the snowcats' loops, or the straight way
down from the start. On average the first lodge is 197 m down, and the farthest of the 40 is at 375 m.

The midnight rail jam builds its stage wherever the snow is open. A lodge or board in its way is hidden while the stage
is up.

Looking for room costs about 20 ms a site, and up to 0.8 s where a race course has to be laid out first. `index.js` does
the start of the hill behind the loading screen, then works about 2 km ahead whenever the browser is idle, in steps that nearly all take under 7 ms. A stretch
nearer than 420 m that was never searched is searched at once, so what stands there does not depend on how fast the
computer is.

## Who advertises

| Where | Who |
|---|---|
| Billboard | One of the twelve, picture a or b. Two boards of one sponsor are at least 230 m apart on a run and 300 m across runs, and the two in a V always differ |
| Picture in a lodge's gable | The sponsor of the poster by its door |
| Five framed posters on a lodge | Five different sponsors out of nine |
| Rental sign | A sixth one of those nine |
| Hatch, its awning and menu | Spare Mug |
| Departures board | <!-- vale Vale.Spelling = NO -->Longabout<!-- vale Vale.Spelling = YES --> |
| Notice by the side window | Last Run Mutual |

`signs.js` draws the menu, departures, notice and rental signs once, on a 2048 by 1024 canvas. Every word on them comes
from `brands/data.js`, except "Departures" and "Rentals".

## Hitting them

Walls, posts, rails, tables and the chimney are boxes, and running into one is a bail like a tree: "Hit the lodge" or
"Hit a billboard". A rider passes under a board between its posts, except a low one. Other riders and the Drifthound see circles through
`forEachSolidNear`, the same call trees and lifts answer, and steer around them.

The deck and the roof can be ridden. `solid.js` wraps `terrain.floor`, the hook the landmarks use for their tunnels, and
answers only when the player is within 18 m of a lodge. Riding off the roof is a jump.

The hill presses a slow rider flat against a front, and a deck is railed on both sides. So a rider slower than 4 m/s who
touches a front slides along it to the nearer end, and hops the rail at the side of a deck. Whoever stops in the open part of
the deck stays there. A rider who is set down under a deck comes up onto it.

## Where a visit would begin

The deck is kept clear for it. A lane 3 m wide between the two tables runs from the open edge to the door, level with the
snow at its uphill side.

`game.features.by.lodges.at` is the lodge the player is at, or null, and `deckOf(lodge)` gives the middle of the clear
boards and the way they face. The lodge card in `docs/DESIGN-PROPOSAL.md` opens when a rider comes onto the deck under
3 m/s. That test belongs at the end of `step` in `index.js`: `solids.at` is set, the character is grounded, its height is within
0.2 m of the lodge's `y`, and `speed` is under 3. A lodge's `key` never changes on a mountain, so a
save can name it. People and a fire pit would stand at `deckOf`, off to either side of the lane.

## Checks

    node tools/checks/lodges.mjs 40

It builds 40 mountains without a browser. It works out every run-in, landing and flight again with rules of its own,
and fails if a lodge or board touches one. It also lists everything else on the mountain with the feature on and off,
trees included, and fails on any difference. It proves the first minute on every one of them, and counts the boards that
can be read on straight rides from the start at x = 0, 40 and -40.

# Lodges and billboards

Log cabins beside the runs, and the sponsors' boards on timber posts. Both are scenery for now: nothing opens, nobody
asks for anything, and riding past costs nothing. The model and its look are in `docs/models/lodge.md`.

## Where they stand

Each run is cut into blocks of 1,000 m for lodges and 180 m for boards. A block tries a few thousand places in an order
taken from the hash of the block and the mountain's seed, and keeps the first with room. If there is none, that block
stays empty. Over 40 mountains a kilometer of run has 0.8 lodges and 2.1 boards on average.

A place has room when it is clear of all of these:

- kickers, with the 185 m of flight after them, rails with their run-ins, pipes and dyed ramps;
- race courses, slaloms and the start;
- lifts and gondolas, with the ramps and landings on their line, and light towers;
- landmarks, whales and the middle 24 m of the run to each side, where an avalanche comes down;
- another lodge or board.

Nothing that places the rest of the mountain ever asks about a lodge. Trees grow only outside the runs, and lodges and boards stand
only inside them, so every tree stays. The random sequences are untouched, because each choice here is a hash of its own.

The midnight rail jam builds its stage wherever the snow is open. A lodge or board in its way is hidden while the stage
is up.

Looking for room costs about 9 ms a site, and up to 0.3 s where a race course has to be laid out first. `index.js` does
the start of the hill behind the loading screen, then works about 2 km ahead whenever the browser is idle. A stretch
nearer than 420 m that was never searched is searched at once, so what stands there does not depend on how fast the
computer is.

## Who advertises

| Where | Who |
|---|---|
| Billboard | One of the twelve, picture a or b. Two boards of one sponsor are at least 230 m apart on a run and 420 m across runs |
| Five framed posters on a lodge | Five different sponsors out of nine |
| Rental sign | A sixth one of those nine |
| Hatch, its awning and menu | Spare Mug |
| Departures board | <!-- vale Vale.Spelling = NO -->Longabout<!-- vale Vale.Spelling = YES --> |
| Notice by the side window | Last Run Mutual |

`signs.js` draws the menu, departures, notice and rental signs once, on a 2048 by 1024 canvas. Every word on them comes
from `brands/data.js`, except "Departures" and "Rentals".

We left out small signs at the trail's edge. Slalom flags, race gates and tower pads already stand there.

## Hitting them

Walls, posts, rails, tables and the chimney are boxes, and running into one is a bail like a tree: "Hit the lodge" or
"Hit a billboard". A rider passes under a board between its posts. Other riders and the Drifthound see circles through
`forEachSolidNear`, the same call trees and lifts answer, and steer around them.

The deck and the roof can be ridden. `solid.js` wraps `terrain.floor`, the hook the landmarks use for their tunnels, and
answers only when the player is within 18 m of a lodge. Riding off the roof is a jump.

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
trees included, and fails on any difference.

# The daily run, challenge links and remembered lines

Code: `game/src/features/daily/`. Built on 2026-12-21. There is no server: a day's mountain comes from its date, a
friend's run travels inside the link, and the player's own runs stay in the browser.

## What the player gets

- **Daily run** (a mode). One mountain for each UTC date, two minutes, the same start at 10 m/s. The first run
  finished counts for the day; later ones are marked as practice and kept in a history of their own.
- **Result card.** After a daily run, a challenge or a plain timed run, the results screen shows a few lines of text to
  paste in a chat: what was ridden, the score, a strip of up to 24 marks that draws the run, and the best trick. Buttons
  copy the card or a challenge link, and a line below them says what happened.
- **Challenge links.** Opening one shows who scored what, loads that mountain, starts the rider where they started and
  races their ghost. A line at the top of the screen compares the scores as the run goes. If the link holds a run of
  today's daily mountain, racing it is the daily run.
- **Ghosts.** A friend's ghost is magenta. The player's own best is cyan and appears whenever a run starts within 40 m
  of where the best one did ("Race your best ghost" under Game turns it off).
- **Remembered lines.** The best-scoring run on each mountain stays carved in its snow, cyan, with a friend's in
  magenta. The tint is faint by day and glows at night. Riding in a line is as fast as riding in any old track.
- **The Mountain page** in the menu says which mountain this is, and has buttons to race the best line from its start,
  clear it, or go back to the usual mountain.

## Addresses

| Address | Opens |
|---|---|
| no query | The usual mountain, seed 0 |
| `?go=daily` | Today's mountain, with the daily run ready to start |
| `?seed=9f3a01c2` | Any mountain, 1 to 8 hex digits |
| `?seed=9f3a01c2#run=...` | A challenge |

The part after `#` is never sent to the web host. Changing the mountain loads the page again.

## The seed

`core/worldSeed.js` reads the seed once at load and every copy of the placement hash mixes it in: `hash` in
`terrain/park.js`, the copy in `character/oldTracks.js`, and `parkHash` and `groomHash` on the GPU. The land's shape is
the same on every seed. Seed 0 mixes in 0, so it is the mountain from before.

A day takes its seed from a list of 400 mountains in `seeds.js`, in turn, so the list repeats after 400 days. We
checked each on the CPU before it went in: nothing solid and no feature on the first 45 m, groomed snow under it, and
every kind of feature in the first 2 km within 170 m of the line. Of 591 tried, 400 passed; the rest had a halfpipe under
the start or lacked some feature. A change to any placement rule changes these mountains, so run `node tools/checks/seeds.mjs` after one.

Not the same for everyone: how the other riders ride. Their kinds, gear, places and speeds at the start come from the
seed (`riders.js`), but from there they react to the player and draw on `Math.random` and frame times. Their clothes
vary, and "Other riders" in the menu sets how many there are. The Drifthound and the snowfall are not seeded either.

## A run in a link

`recorder.js` takes 5 samples a second of run time, at the same moments whatever the frame rate. `codec.js` rounds
them (0.1 m, 4 degrees of facing, 11 degrees of spin and flip), stores each as the difference from what the last two
predict, deflates the lot and writes it as base64url. Height is kept only off the snow; on it, the ground gives it. Lean is
worked out from the turn, so it is not stored.

| Measured on a two-minute run at 60 fps | |
|---|---|
| Length of the link's run | 2,036 to 2,075 characters |
| Distance from the true line | 0.04 m in the middle case, 0.12 m at the 95th percentile |
| Height error in the air | 0.02 m in the middle case, 0.06 m at the 95th percentile |

At 10 samples a second the run took about 3,000 characters and the error at the 95th percentile was 0.06 m. We kept 5
because a link of about 2,000 characters is easier to paste.

A link can come from anyone. The decoder caps the text at 16,000 characters and what it unpacks to at 60,000 bytes,
checks every count and value against what a real run can hold, and refuses anything else with a message. Names go
through the room rules, lose invisible characters and only reach the page as text. A link proves nothing about its
score: whoever makes one can write any number in it.

## Storage

| Key | Holds | Limit |
|---|---|---|
| `neonpowder.lines.v1` | The best run on each mountain, as link text | 30 mountains and 200,000 characters, oldest dropped |
| `neonpowder.daily.v1` | The scored run of each day | 400 days |

## Changes outside the folder

- `terrain/park.js`, `terrain/groom.js`: the seed in the hashes.
- `character/oldTracks.js`: the seed, and `addLine` and `removeLine` for ridden lines.

`game.features.by.daily` has `seed`, `date`, `recorder` (`recorder.last` is the last finished run) and `ghost`.

# Building a feature

How the parts on top of the riding plug in, and how to test them. The game itself is described in `GAMEPLAY.md`.

## Where things go

A feature is a folder in `game/src/features/` whose `index.js` exports `create(game)`. `game` is the object the page
publishes as `SNOWFLOW` (see the end of `main.js`). `features/index.js` lists the phases a feature can run in.

| To do this | Use |
|---|---|
| Add a way to ride with its own rules, clock and results | `registerMode` in `game/runs.js` |
| End the run at once, or leave it with no result | `runs.finish(cause)`, `runs.quit()` |
| Add a menu option, or a menu page | `addOption`, `addPage` in `ui/options.js` |
| Show a readout | `hud.region("left" / "right" / "top" / "bottom")` |
| Show a big card, or a line in the log | `hud.card(tone, name, points, stats)`, `hud.logLine(text, points, kind)` |
| Score something as a trick in the chain | `tricks.addTrick(name, points, { stats, fresh, tone })` |
| Score something outside the chain | `tricks.award(text, points)` |
| Multiply points for a while | `tricks.gain.all`, `tricks.gain.over` |
| Push the rider, or change top speed, gravity or jump, for this step | `character.ext`, in `pre` |
| The same until you change it back | `character.ext`, in any later phase |
| Choose the mode the run button starts | `runs.pick(id)`; never set `runs.mode`, or the mode being ridden is not ended |
| Put the Drifthound away for a while | keep `hound.mode`, `hound.setMode("off")`, then set it back |
| Light the snow and everything on it | a function in `night.extraLights` |
| Slow the world down | `game.timeScale`, and put it back to 1 |
| Hold the rider and move them yourself | `character.captor`, then `character.launchFrom(...)` |
| Move the rider somewhere else | `await game.placeRider(x, z, { facing, speed })` |
| Knock the rider down | `character.crash(what, nx, nz, rig)` |
| Add something to grind | push a `railContact` source to `character.railSources` (see `world/lifts.js`) |
| Throw snow | `spray.emit(...)` |
| Mark the snow | `terrain.deform.brush(...)` |
| Play a sound | nodes from `sfx.ctx` into `sfx.master` (both are null until the first key press) |
| Read the controls | `input` in `core/input.js` |

Styles for a feature go in a CSS file beside it, imported from its `index.js`. Colors and type come from the
variables at the top of `index.html`.

## Rules

- No allocation in per-frame code where it can be avoided, and nothing compiled after the loading screen: compile
  materials in `warmUp()`.
- Every mesh that sits in the world casts shadows and goes into the depth prepass (`registerCaster` in
  `world/lifts.js` shows both), or it will look pasted on.
- `dt` is 0 while the world stands still. Physics must behave the same at 30, 60 and 144 steps a second.
- Babylon's `setVector3` keeps a reference to the vector. `pass`, `patch` and `smooth` are reserved in WGSL.
- `terrain/groom.js` and `world/lifts.js`: groom imports lifts, so lifts must not import groom.
- Everything placed in the world comes from `hash(...)` of its cell, so the same place always holds the same thing.

## Testing

`npm run probe -- script.mjs` runs a script against the real game in headless Chromium with WebGPU and prints what it
returns. `tools/smoke.mjs` rides, ends a run and opens the menu; run it after every change. In `tools/checks/`,
`together.mjs`, `review.mjs` and `modes.mjs` cover the places where features meet; the rest have one feature each. Time moves only through
`await SNOWFLOW.ride(seconds, { fps, drive, each, render })`, so a test repeats and a minute of riding takes a few
seconds.

```js
export default async ({ run, shot }) => {
    const r = await run(async () => {
        await SNOWFLOW.ride(3, { drive: (input, t) => { input.tuck = 1; } });
        return SNOWFLOW.character.speed;
    });
    await shot("C:/path/to/picture.png");
    return r;
};
```

At most two probes use the GPU at once, across every worktree; the others wait their turn.

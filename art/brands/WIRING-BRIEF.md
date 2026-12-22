# Wiring the sponsors into the game: rules for everyone

Neon Powder is a browser snowboarding game (Babylon.js 9.40, WebGPU, WGSL). We have twelve invented sponsors, finished art
and a finished runtime. Your job is to put them on one part of the mountain. The owner asked for branding that is "more
intentional and more diverse and varied", on lodges, clothes, boards and items, with Neon Powder's own marks kept here and there.

**Read first:** `art/brands/WIRING.md` (the contract), `game/src/brands/data.js` (each brand's `places`, `ads`, `gear`,
`outfits`, `sponsor`), `docs/FEATURES.md`, `docs/MODELS.md`, and `art/brands/<id>/brand.md` for tone. Look at
`game/public/brands/*.webp` (convert a copy to PNG in your scratch to view).

## Taste
- One sponsor per kicker, course, lift or gondola, asked for with `sponsorOf`, so it reads as a sponsorship. Mixing brands
  panel by panel suits only the midnight jam's fence.
- Restraint: a brand should be readable at riding speed from 20 to 60 m, then get out of the way. Leave some things bare.
  Snow, sky and riders stay the heroes. Gate flags, hazards and race direction must stay as readable as today.
- Neon Powder keeps the wordmark on the boot page, start and finish gates, and station signs.
- Real print: cloth sags, paint sits on metal, light falls on it. No glow on a sponsor unless it is a lit sign at night.
- Never mirror lettering. Check both faces of everything. Show names, never ids.

## Engineering
- Work only in your own worktree and only in the files your part names. Another agent owns every other file. If you need a
  change elsewhere, write it in your report and do not make it.
- `game/src/brands/*` is read-only for you. Never add a draw to an existing random sequence; replays, daily runs and links
  depend on them. Placement code (terrain, trees, kickers, lifts) must give the same mountain as before.
- Sheets are sRGB textures: no `pow(c, 2.2)`. Take derivatives before any branch. No `#include` line inside a comment.
- Bind a 1 x 1 `RawTexture` until `loadBrands` answers. One extra texture per material, at most; watch WebGPU's limit of
  16 sampled textures per stage (count what the material already has).
- Budget for all five parts together: 0.5 ms of GPU at 1920 x 1080 and 25 draw calls. Yours is about a fifth of that. Measure
  before and after. No new per-frame allocation. No large buffer re-uploads.
- Numbers matter: read the code before trusting a line number in your brief.

## Checking
- `npm ci` is done in your `game` folder. From there: `npm test`, `npx eslint src tools`, and
  `node tools/probe.mjs script.mjs [--size WxH] [--url "?go=daily"] [--timeout s]`, a hidden browser. `node tools/probe.mjs
  tools/smoke.mjs` must say "smoke passed". Checks for your area are in `tools/checks/`.
- At most 2 probes run at once across all worktrees; the tool queues for you. Keep a probe to about a minute and take several
  pictures in one. Never open a visible window, never use the owner's browser tab, never start a dev server on 5173.
- Look at your pictures yourself, by day and by night, from the distance a rider sees them, moving where that matters. Compare
  with before. Iterate until you would be proud of it, then stop.
- Blender, if you need it: CPU only, `-t 3`, one at a time. `docs/MODELS.md` says how.

## Housekeeping
- Scratch goes in `.scratch/<your part>/` in your worktree and nowhere else. No shared temp folders. Delete only files you made.
- Search with `rg`, never `grep -r` or an unscoped `find`. Never `git stash`.
- Commit to your own branch when it is done and green, authored as the repository's configured user. **Commit messages carry
  no attribution line**: no Co-Authored-By, no mention of any AI or tool. Do not push, merge, rebase or deploy.
- American spelling, "we", plain sentences in docs and comments. Add a short section on your part to the doc your brief names.
- Install nothing without saying so in the report; download nothing.
- Keep one or two before/after pictures (JPEG, 1280 wide) in `.scratch/<your part>/keep/`.

## Report
Under 400 words: what carries which brand now, files changed, checks run with results, cost measured before and after, what you
are unsure of, and anything another part must know. Give the paths of your best pictures.

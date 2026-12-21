<!-- vale Deliverator.Headings = NO -->
# Neon Powder
<!-- vale Deliverator.Headings = YES -->

Neon Powder is an arcade snowboarding game for the browser: a night park with neon rails, floodlit kickers,
slalom gates and two-minute timed runs. It renders with WebGPU through Babylon.js and hand-written WGSL. The
working folder still carries the project's first name, Corduroy.

## Run it

```sh
cd game
npm install
npx vite
```

Open the printed local address in a browser with WebGPU (Chrome or Edge 113 or later on a desktop GPU). A
gamepad works; so do the keyboard and mouse. `docs/GAMEPLAY.md` lists the controls and every scoring rule.

Two tabs in one browser can ride together with no server (pause, Multiplayer, "Same computer"). Riding with
friends on other machines goes through the room relay, a small WebSocket server:

```sh
cd server
npm install
npm start          # listens on 127.0.0.1:8787
```

It binds to 127.0.0.1, so a local run exposes nothing. Hosting it for internet play means running it behind a
TLS proxy (`wss://`) with `--host` set and `--origin` limited to the game's site; `node relay.mjs --help` lists
the flags.

## Credits

- **SNOWFLOW** by Noniv (<https://github.com/Noniv/snowflow_demo>, MIT) is the snow renderer this game grew out
  of: the terrain, the deformable snow, the sky and the figure renderer. `game/LICENSE` keeps its MIT notice,
  and `game/UPSTREAM.txt` records the commit we forked from.
- **Black Crush** by Figuree Studio (<https://www.fontspace.com/black-crush-font-f163374>) sets the title and
  the trick names. We use the free demo, which allows personal use only, so the font file is not in this
  repository. Download it and save the `.ttf` as `game/public/fonts/black-crush.ttf`; without it the game falls
  back to a heavy system font. Publishing or selling the game needs a commercial license from Figuree Studio
  (<https://figureestudio.com/>) or a different font.

// Build the public site into publish/dist: the game without the Black Crush font.
//
// Black Crush is a personal-use demo font (see README), so the hosted copy must
// neither serve the file nor ask for it: we drop the .ttf from the build output
// and remove its @font-face rule, and the display text falls back to a heavy
// system face. The build fails if any trace of the font is left.
//
//   node publish/build.mjs
import { execSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const game = join(here, "..", "game");
const out = join(here, "dist");

execSync("npx vite build --logLevel error", { cwd: game, stdio: "inherit" });
rmSync(out, { recursive: true, force: true });
cpSync(join(game, "dist"), out, { recursive: true });

rmSync(join(out, "fonts", "black-crush.ttf"), { force: true });
if (existsSync(join(out, "fonts")) && readdirSync(join(out, "fonts")).length === 0) rmSync(join(out, "fonts"), { recursive: true });
const index = join(out, "index.html");
const before = readFileSync(index, "utf8");
// The built CSS is minified: match the rule itself, whatever the whitespace.
let after = before.replace(/@font-face\s*\{[^}]*black-crush\.ttf[^}]*\}/i, "");
if (after === before) throw new Error("publish/build: the Black Crush @font-face block was not found");
// And its preload link, which would only fetch a 404.
const noPreload = after.replace(/<link[^>]*black-crush\.ttf[^>]*>\s*/i, "");
if (noPreload === after) throw new Error("publish/build: the Black Crush preload link was not found");
after = noPreload;
writeFileSync(index, after);

function* walk(dir) {
    for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) yield* walk(p);
        else yield p;
    }
}
const leaks = [];
for (const f of walk(out)) {
    if (/\.(ttf|otf|woff2?)$/i.test(f)) leaks.push(f);
    else if (/\.(html|css|js)$/i.test(f) && /black-crush\.ttf/i.test(readFileSync(f, "utf8"))) leaks.push(f);
}
if (leaks.length) throw new Error("publish/build: font traces left in " + leaks.join(", "));
if (!existsSync(join(out, "robots.txt"))) writeFileSync(join(out, "robots.txt"), "User-agent: *\nAllow: /\n");
console.log("publish/dist ready, no font file or reference");

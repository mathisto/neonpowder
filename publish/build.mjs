// Build the public site into publish/dist.
//
// The game ships two OFL fonts, self-hosted under fonts/<family>/ with their
// license beside them (see docs/research/16-typography.md). The build fails on
// any font that does not meet that bar:
//   - every font file is a .woff2 under fonts/<family>/;
//   - that folder holds OFL.txt (or LICENSE.txt for an Apache font);
//   - index.html or bundled CSS references every .woff2 it ships.
// Black Crush, the personal-use demo font the game used before, may still sit
// in game/public/fonts on a dev machine (it is gitignored): it is dropped from
// the output, and any trace of it left in a file fails the build.
//
//   node publish/build.mjs
import { execSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, dirname, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const game = join(here, "..", "game");
const out = join(here, "dist");

execSync("npx vite build --logLevel error", { cwd: game, stdio: "inherit" });
rmSync(out, { recursive: true, force: true });
cpSync(join(game, "dist"), out, { recursive: true });
rmSync(join(out, "fonts", "black-crush.ttf"), { force: true });

function* walk(dir) {
    for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) yield* walk(p);
        else yield p;
    }
}

const index = readFileSync(join(out, "index.html"), "utf8");
const css = [...walk(out)].filter(f => f.endsWith(".css")).map(f => readFileSync(f, "utf8")).join("\n");
const problems = [];
const families = new Set();
for (const f of walk(out)) {
    const rel = relative(out, f).split(sep).join("/");
    if (/black-crush/i.test(rel)) problems.push(`${rel}: the Black Crush demo font`);
    else if (/\.(html|css|js)$/i.test(f) && /black[- ]crush/i.test(readFileSync(f, "utf8"))) {
        problems.push(`${rel}: mentions Black Crush`);
    } else if (/\.(ttf|otf|woff|woff2|eot)$/i.test(f)) {
        const m = /^fonts\/([^/]+)\/[^/]+\.woff2$/.exec(rel);
        if (!m) { problems.push(`${rel}: fonts ship only as fonts/<family>/<file>.woff2`); continue; }
        const dir = join(out, "fonts", m[1]);
        if (!existsSync(join(dir, "OFL.txt")) && !existsSync(join(dir, "LICENSE.txt"))) {
            problems.push(`${rel}: no OFL.txt or LICENSE.txt beside it`);
        }
        if (!index.includes("/" + rel) && !css.includes("/" + rel)) problems.push(`${rel}: not referenced from HTML or CSS`);
        families.add(m[1]);
    }
}
if (problems.length) throw new Error("publish/build: font check failed:\n  " + problems.join("\n  "));
if (!existsSync(join(out, "robots.txt"))) writeFileSync(join(out, "robots.txt"), "User-agent: *\nAllow: /\n");
console.log(`publish/dist ready, fonts: ${[...families].sort().join(", ") || "none"} (licensed, no Black Crush)`);

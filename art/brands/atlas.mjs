// Put the brands on the game's three sheets, and their facts in its data file.
//
//   node art/brands/atlas.mjs            all of it, 20 to 40 s
//   node art/brands/atlas.mjs --data     only data.js and the numbers in brandMark.wgsl
//
// Writes game/public/brands/{marks,ads,decks}.webp, game/src/brands/data.js and
// the marked block of game/src/brands/brandMark.wgsl. The same art gives the
// same bytes. Needs the kit's npm install, and Python with Pillow for WebP.
//
// What is where: game/src/brands/layout.js. Art is drawn at twice its size and
// halved in linear light. On the marks sheet, color is the mark already printed
// on its brand's cloth and alpha is how much of the texel is mark, so any mip,
// used as it is, is the right color; brandMark.wgsl takes the cloth out again.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ADS, AD_KINDS, DECKS, HOUSE, KINDS, MARKS, MARK_X, ROWS, adPx, deckPx, markPx } from "../../game/src/brands/layout.js";

const root = dirname(fileURLToPath(import.meta.url)), game = join(root, "..", "..", "game");
const out = join(game, "public", "brands"), src = join(game, "src", "brands");
/** The order of the rows, for good: saved games and shaders hold these numbers. */
const IDS = ["halflight", "wrongfoot", "obergrat", "murk", "clacker", "bigduvet", "sundayriot", "yowl", "thirdthermos", "slicks", "longway", "lastrun"];
const FILE = { a: "billboard-a", b: "billboard-b", poster: "poster" };
const QUALITY = { marks: 86, ads: 80, decks: 80 };

const facts = [...IDS.map((id) => JSON.parse(readFileSync(join(root, id, "brand.json"), "utf8"))), JSON.parse(readFileSync(join(root, "house", "house.json"), "utf8"))];
const dirs = [...IDS, "house"];

// ------------------------------------------------------------------- color
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const LIN = Float64Array.from({ length: 256 }, (_, i) => toLinear(i / 255));
const toByte = (v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
const hexLinear = (h) => [1, 3, 5].map((i) => LIN[parseInt(h.slice(i, i + 2), 16)]);
const r4 = (v) => +v.toFixed(4);

// ----------------------------------------------------------------- drawing
let Resvg;
/** An SVG at w x h as linear premultiplied r, g, b, a. */
function draw(file, w, h) {
    const svg = readFileSync(file, "utf8").replace("<svg ", `<svg width="${w * 2}" height="${h * 2}" preserveAspectRatio="none" `);
    const im = new Resvg(svg, { font: { loadSystemFonts: false } }).render();
    if (im.width !== w * 2 || im.height !== h * 2) throw new Error(`${file}: drew ${im.width} x ${im.height}`);
    const p = im.pixels, o = new Float32Array(w * h * 4);
    for (let y = 0; y < h * 2; y++) for (let x = 0; x < w * 2; x++) {
        const i = (y * w * 2 + x) * 4, k = ((y >> 1) * w + (x >> 1)) * 4, a = p[i + 3];
        if (!a) continue;
        // The renderer's bytes are premultiplied as they are, before any curve.
        for (let c = 0; c < 3; c++) o[k + c] += (LIN[Math.min(255, Math.round((p[i + c] * 255) / a))] * a) / 1020;
        o[k + 3] += a / 1020;
    }
    return o;
}

class Sheet {
    constructor({ w, h }, channels) {
        this.w = w; this.h = h; this.n = channels;
        this.data = Buffer.alloc(w * h * channels);
    }
    fill(x, y, w, h, [r, g, b], a = 0) {
        for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, r, g, b, a);
    }
    set(x, y, r, g, b, a) {
        const k = (y * this.w + x) * this.n;
        this.data[k] = toByte(r); this.data[k + 1] = toByte(g); this.data[k + 2] = toByte(b);
        if (this.n === 4) this.data[k + 3] = Math.round(a * 255);
    }
    /** Art at [x, y, w, h] on a ground, its edges carried `gx` and `gy` out: repeated if `wrap`, held if not. */
    put(art, [x, y, w, h], ground, gx = 0, gy = 0, wrap = false) {
        const at = (i, n) => (wrap ? ((i % n) + n) % n : Math.min(n - 1, Math.max(0, i)));
        for (let j = -gy; j < h + gy; j++) for (let i = -gx; i < w + gx; i++) {
            const k = (at(j, h) * w + at(i, w)) * 4, q = 1 - art[k + 3];
            this.set(x + i, y + j, art[k] + q * ground[0], art[k + 1] + q * ground[1], art[k + 2] + q * ground[2], art[k + 3]);
        }
    }
    save(name) {
        const file = join(out, name + ".webp"), mode = this.n === 4 ? "RGBA" : "RGB";
        const py = "import sys;from PIL import Image;m,w,h,q,f=sys.argv[1:];"
            + "Image.frombytes(m,(int(w),int(h)),sys.stdin.buffer.read()).save(f,'WEBP',quality=int(q),method=6,alpha_quality=100,exact=True)";
        const r = spawnSync("python", ["-c", py, mode, this.w, this.h, QUALITY[name], file].map(String), { input: this.data, maxBuffer: 1 << 26 });
        if (r.status !== 0) throw new Error(`python could not write ${file}: ${r.stderr || r.error}`);
        const mb = (this.w * this.h * 4 * 4) / 3 / 1048576;
        console.log(`${name}.webp  ${this.w} x ${this.h}  ${Math.round(statSync(file).size / 1000)} kB, ${mb.toFixed(1)} MB on the GPU`);
    }
}

// --------------------------------------------------------------- the facts
const DECK_FILES = ["deck", "deck-2", "deck-3"];
let cell = 0;
const deckCells = dirs.map((d) => {
    const have = (f) => existsSync(join(root, d, f + ".svg"));
    const list = DECK_FILES.filter(have).map((f) => ({ f, i: cell++ }));
    return { list, base: have("base") ? cell++ : -1 };
});
if (cell > DECKS.across * 2) throw new Error(`${cell} decks, but the sheet holds ${DECKS.across * 2}`);

function entry(b, i) {
    if (i < HOUSE && b.id !== IDS[i]) throw new Error(`${IDS[i]}/brand.json has the id ${b.id}`);
    const c = b.sponsor?.contact;
    // One contact is a sentence that begins with the name.
    const cut = typeof c === "string" ? c.indexOf(", ") : 0;
    const contact = typeof c === "string" ? { name: c.slice(0, cut), line: c[cut + 2].toUpperCase() + c.slice(cut + 3) } : c;
    const lin = Object.fromEntries(Object.entries(b.colors).map(([k, v]) => [k, hexLinear(v).map(r4)]));
    const e = {
        index: i, id: b.id, name: b.name, tagline: b.tagline, colors: b.colors, linear: lin, ads: b.ads ?? [],
        gear: b.gear ?? [],
        outfits: (b.outfits ?? []).map(({ name, ...o }) => ({ name, ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, hexLinear(v).map(r4)])) })),
        places: b.places ?? [], sponsor: b.sponsor ? { ...b.sponsor, contact } : null,
        decks: deckCells[i].list.map((d) => d.i), base: deckCells[i].base,
    };
    for (const k of ["reward", "menu", "policy", "tiers", "destinations", "slots"]) if (k in b) e[k] = b[k];
    return e;
}
/** JSON, with short lists and objects on one line. */
function print(v, pad = "") {
    const flat = JSON.stringify(v, null, 1)?.replace(/\n\s*/g, " ");
    if (typeof v !== "object" || v === null || flat.length < 130 - pad.length) return flat;
    const next = pad + "    ", list = Array.isArray(v);
    const rows = list ? v.map((x) => next + print(x, next)) : Object.entries(v).map(([k, x]) => `${next}${JSON.stringify(k)}: ${print(x, next)}`);
    return `${list ? "[" : "{"}\n${rows.join(",\n")},\n${pad}${list ? "]" : "}"}`;
}
function writeData() {
    const head = "// Written by art/brands/atlas.mjs from art/brands/<id>/brand.json: change those, not this.\n"
        + "// `colors` is hex, for CSS; `linear` and `outfits` are [r, g, b] in linear light, for shaders.\n"
        + "// `decks` and `base` are cells of the deck sheet (deckRect in brands.js).\n\n";
    writeFileSync(join(src, "data.js"), `${head}export const BRANDS = ${print(facts.map(entry))};\n`);

    const f = join(src, "brandMark.wgsl"), v3 = (c) => `vec3f(${c.map((v) => v.toFixed(5)).join(", ")})`, s = readFileSync(f, "utf8").replaceAll("\r\n", "\n");
    const block = [
        `const BRAND_CLOTH = array<vec3f, ${ROWS}>(`, ...facts.map((b) => `    ${v3(hexLinear(b.colors.cloth))}, // ${b.name}`), ");",
        "/// Left edge and width of a wordmark, a lockup, a pattern and a badge, texels.",
        `const BRAND_MARK_X = array<vec2f, 4>(${KINDS.map((k) => `vec2f(${MARK_X[k].map((v) => v.toFixed(1)).join(", ")})`).join(", ")});`,
        `const BRAND_MARK_Y = vec3f(${[MARKS.top, MARKS.row, MARKS.tall].map((v) => v.toFixed(1)).join(", ")}); // first row, from row to row, height`,
        "",
    ].join("\n");
    const a = s.indexOf("// <atlas>\n"), b = s.indexOf("// </atlas>");
    if (a < 0 || b < 0) throw new Error("brandMark.wgsl has lost its <atlas> marks");
    writeFileSync(f, s.slice(0, a) + "// <atlas>\n" + block + s.slice(b));
    console.log(`data.js  ${Math.round(statSync(join(src, "data.js")).size / 1000)} kB`);
}

// -------------------------------------------------------------- the sheets
writeData();
if (!process.argv.includes("--data")) {
    ({ Resvg } = createRequire(join(root, "kit", "package.json"))("@resvg/resvg-js"));
    mkdirSync(out, { recursive: true });

    const marks = new Sheet(MARKS, 4);
    facts.forEach((b, i) => {
        const cloth = hexLinear(b.colors.cloth), first = i === 0, last = i === ROWS - 1;
        const y = first ? 0 : MARKS.top - MARKS.gutter + i * MARKS.row;
        marks.fill(0, y, MARKS.w, (last ? MARKS.h : MARKS.top - MARKS.gutter + (i + 1) * MARKS.row) - y, cloth);
        for (const kind of KINDS) {
            const r = markPx(i, kind), wrap = kind === "pattern";
            marks.put(draw(join(root, dirs[i], kind + ".svg"), r[2], r[3]), r, cloth, wrap ? MARKS.side : 0, wrap ? MARKS.gutter : 0, wrap);
        }
    });
    marks.save("marks");

    const ads = new Sheet(ADS, 3);
    for (let i = 0; i < HOUSE; i++) for (const k of AD_KINDS) {
        const r = adPx(i, k);
        ads.put(draw(join(root, dirs[i], FILE[k] + ".svg"), r[2], r[3]), r, [0, 0, 0], ADS.gutter, ADS.gutter);
    }
    ads.save("ads");

    const decks = new Sheet(DECKS, 3);
    deckCells.forEach((d, i) => {
        for (const { f, i: c } of [...d.list, ...(d.base < 0 ? [] : [{ f: "base", i: d.base }])]) {
            const r = deckPx(c);
            decks.put(draw(join(root, dirs[i], f + ".svg"), r[2], r[3]), r, [0, 0, 0], DECKS.gutter, DECKS.gutter);
        }
    });
    decks.save("decks");
}

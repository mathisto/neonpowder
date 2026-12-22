// Check a brand's art and draw its review sheet.
//
//   node art/brands/kit/render.mjs <brand> [more brands]     .scratch/brands/<brand>.png
//   node art/brands/kit/render.mjs --all                     every brand, and one overview
//   node art/brands/kit/render.mjs --one file.svg out.png [width]
import { Resvg } from "@resvg/resvg-js";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const kit = dirname(fileURLToPath(import.meta.url)), root = join(kit, ".."), out = join(root, "..", "..", ".scratch", "brands");
mkdirSync(out, { recursive: true });
/** name: [width, height, needed] */
export const PIECES = {
    wordmark: [1872, 312], lockup: [936, 312], pattern: [624, 312], badge: [312, 312],
    "billboard-a": [2048, 1024], "billboard-b": [2048, 1024], poster: [1024, 1536], deck: [304, 1560], base: [304, 1560],
};
const png = (svg, width) => new Resvg(svg, { fitTo: { mode: "width", value: width }, font: { loadSystemFonts: false } }).render().asPng();
const problems = [];
function piece(brand, name) {
    const f = join(root, brand, name + ".svg");
    if (!existsSync(f)) return null;
    const s = readFileSync(f, "utf8"), say = (m) => problems.push(`${brand}/${name}.svg: ${m}`);
    const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(s), want = PIECES[name.replace(/-\d$/, "")] ?? PIECES[name];
    if (!vb || +vb[1] !== want[0] || +vb[2] !== want[1]) say(`viewBox must be 0 0 ${want.join(" ")}`);
    for (const t of ["<text", "<image", "<style", "<filter", "<script", "<foreignObject", "http://", "https://"]) if (s.replace(/xmlns(:\w+)?="[^"]*"/g, "").includes(t)) say(`no ${t}`);
    if (s.length > 700e3) say(`${Math.round(s.length / 1e3)} kB is too heavy: 700 at most`);
    return s;
}
let n = 0;
/** An SVG set into another at a place and size, its ids kept apart. */
function inset(s, x, y, w, h) {
    const k = `i${n++}_`, vb = /viewBox="([^"]*)"/.exec(s)[1];
    const body = s.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/\bid="/g, `id="${k}`).replace(/url\(#/g, `url(#${k}`).replace(/href="#/g, `href="#${k}`);
    return `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${vb}" preserveAspectRatio="xMidYMid meet">${body}</svg>`;
}
function sheet(brand) {
    const B = JSON.parse(readFileSync(join(root, brand, "brand.json"), "utf8")), cloth = B.colors.cloth;
    for (const k of ["id", "name", "tagline", "category", "story", "colors", "voice", "ads", "gear", "places", "outfits", "sponsor"]) if (!(k in B)) problems.push(`${brand}/brand.json: no ${k}`);
    const g = [], put = (name, x, y, w, h, back) => {
        const s = piece(brand, name);
        if (!s) { if (!/-\d$|^base$/.test(name)) problems.push(`${brand}: no ${name}.svg`); return; }
        if (back) g.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${back}"/>`);
        g.push(inset(s, x, y, w, h));
    };
    put("wordmark", 20, 20, 936, 156, cloth); put("lockup", 20, 196, 468, 156, cloth); put("pattern", 508, 196, 312, 156, cloth); put("badge", 840, 196, 156, 156, cloth);
    // As seen from the piste: small, on its own cloth, on black and on snow.
    put("wordmark", 976, 20, 180, 30, cloth); put("lockup", 976, 60, 90, 30, cloth); put("badge", 1086, 60, 30, 30, cloth); put("badge", 1126, 60, 30, 30, "#101014");
    put("wordmark", 976, 100, 180, 30, "#101014"); put("wordmark", 976, 140, 180, 30, "#e9eff6");
    B.outfits.forEach((o, i) => ["jacket", "panel", "pants", "trim", "hat"].forEach((k, j) => g.push(`<rect x="${1012 + i * 54}" y="${200 + j * 30}" width="48" height="28" fill="${o[k]}"/>`)));
    put("billboard-a", 20, 372, 760, 380); put("billboard-b", 800, 372, 760, 380); put("poster", 1580, 20, 488, 732);
    ["deck", "deck-2", "deck-3", "base"].forEach((d, i) => { const s = piece(brand, d); if (s) g.push(inset(s, 1180 + i * 92, 20, 66, 338)); });
    return { B, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2088 772"><rect width="2088" height="772" fill="#5b6068"/>${g.join("")}</svg>` };
}
const args = process.argv.slice(2);
if (args[0] === "--one") writeFileSync(args[2], png(readFileSync(args[1], "utf8"), Number(args[3] || 1000)));
else {
    const all = args[0] === "--all", list = all ? readdirSync(root).filter((d) => existsSync(join(root, d, "brand.json"))) : args;
    const sheets = list.map((b) => { const s = sheet(b); writeFileSync(join(out, b + ".png"), png(s.svg, 2088)); return s; });
    if (all) {
        const rows = Math.ceil(sheets.length / 2);
        writeFileSync(join(out, "_all.png"), png(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4196 ${rows * 792}">${sheets.map((s, i) => inset(s.svg, (i % 2) * 2108, Math.floor(i / 2) * 792, 2088, 772)).join("")}</svg>`, 2098));
    }
    console.log(problems.length ? problems.join("\n") : `${list.length} brand${list.length > 1 ? "s" : ""} ok`);
    process.exitCode = problems.length ? 1 : 0;
}

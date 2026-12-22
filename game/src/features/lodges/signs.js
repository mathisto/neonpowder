/**
 * The lettering on the lodges: Spare Mug's menu and the name over its hatch,
 * Longabout's departures, Last Run Mutual's notice, and a rental sign for every
 * sponsor that might have one. Drawn once on a canvas, from the companies' own
 * words (brands/data.js) and their marks. Where each piece is on the sheet is
 * known to the model too: art/lodge/build.py has the same rectangles.
 */

import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { fillMips } from "../../character/gearMaterial.js";
import { BRANDS, brandIndex, piecePx, sheetUrl } from "../../brands/brands.js";

export const SHEET = { w: 2048, h: 1024 };
const MENU = [8, 8, 576, 768], NOTICE = [600, 8, 324, 432], DEPART = [940, 8, 1100, 550], FASCIA = [8, 800, 1152, 192];
/** The first rental sign, and the step to the next one across and down. */
export const RENTALS = { x: 1180, y: 580, w: 420, h: 84, dx: 428, dy: 88 };

const by = (id) => BRANDS[brandIndex(id)];
const MUG = by("thirdthermos"), MUTUAL = by("lastrun"), LONGABOUT = by("longway");
/** Sponsors with a sign of their own on every lodge rent out no skis. */
const OWN = [MUG.index, MUTUAL.index, LONGABOUT.index];
const RENT = BRANDS.filter((b) => b.ads.length && !OWN.includes(b.index)).map((b) => b.index);
/** The rental sign of a brand, by its place on the sheet. */
export const rentalCell = (brand) => Math.max(0, RENT.indexOf(brand));

const UI = '"Barlow", "Barlow Fallback", "Arial Narrow", sans-serif';

/** Text broken into lines no wider than `w`. */
function wrap(x, text, w) {
    const out = [""];
    for (const word of text.split(" ")) {
        const last = out.length - 1, next = out[last] ? out[last] + " " + word : word;
        if (x.measureText(next).width > w && out[last]) out.push(word);
        else out[last] = next;
    }
    return out;
}

/** The largest size at which `text` is no wider than `w`. */
function fit(x, text, w, size, weight = 800) {
    x.font = `${weight} ${size}px ${UI}`;
    const k = Math.min(1, w / x.measureText(text).width);
    x.font = `${weight} ${Math.floor(size * k)}px ${UI}`;
}

/** @param {CanvasRenderingContext2D} x @param {HTMLImageElement} marks */
function draw(x, marks) {
    const cloth = ([a, b, w, h], color) => { x.fillStyle = color; x.fillRect(a - 4, b - 4, w + 8, h + 8); };
    /** A mark, `h` high, its middle at (cx, cy). The sheet's marks stand on their brand's cloth. */
    const mark = (brand, kind, cx, cy, h) => {
        const [px, py, pw, ph] = piecePx.mark(brand, kind), w = (h * pw) / ph;
        x.drawImage(marks, px, py, pw, ph, cx - w / 2, cy - h / 2, w, h);
    };
    x.textBaseline = "alphabetic";

    // --- the menu: eight things, and none of them hurried
    {
        const [a, b, w, h] = MENU, c = MUG.colors;
        cloth(MENU, c.ink);
        x.fillStyle = c.cloth;
        x.fillRect(a - 4, b - 4, w + 8, 128);
        mark(MUG.index, "wordmark", a + w / 2, b + 60, 84);
        x.textAlign = "left";
        MUG.menu.forEach((m, i) => {
            const y = b + 166 + i * 74;
            x.fillStyle = c.cloth;
            fit(x, m.name, w - 40, 37);
            x.fillText(m.name, a + 20, y);
            x.fillStyle = c.brown;
            x.font = `600 19px ${UI}`;
            // The first sentence: the rest is for people at the counter.
            const line = wrap(x, m.line.split(/(?<=\.)\s/)[0], w - 40);
            x.fillText(line[0] + (line.length > 1 ? " " : ""), a + 20, y + 24);
            if (line.length > 1) x.fillText(line[1], a + 20, y + 43);
        });
        x.strokeStyle = c.brown;
        x.lineWidth = 6;
        x.strokeRect(a + 3, b + 3, w - 6, h - 6);
    }
    // --- the name over the hatch
    cloth(FASCIA, MUG.colors.cloth);
    mark(MUG.index, "wordmark", FASCIA[0] + FASCIA[2] / 2, FASCIA[1] + FASCIA[3] / 2, 172);

    // --- departures
    {
        const [a, b, w] = DEPART, c = LONGABOUT.colors;
        cloth(DEPART, c.cloth);
        mark(LONGABOUT.index, "wordmark", a + 270, b + 58, 78);
        x.textAlign = "right";
        x.fillStyle = c.amber;
        x.font = `800 44px ${UI}`;
        x.fillText("Departures", a + w - 28, b + 74);
        x.textAlign = "left";
        LONGABOUT.destinations.forEach((d, i) => {
            const y = b + 116 + i * 70;
            x.fillStyle = i % 2 ? "#0c1e3c" : "#16305a";
            x.fillRect(a + 14, y, w - 28, 64);
            // The far mountains' colors, as a small flag.
            d.colors.forEach((q, n) => { x.fillStyle = q; x.fillRect(a + 26 + n * 16, y + 14, 16, 36); });
            x.fillStyle = c.ink;
            fit(x, d.name, 268, 45, 700);
            x.fillText(d.name, a + 92, y + 47);
            x.fillStyle = c.foam;
            x.font = `600 25px ${UI}`;
            const lines = wrap(x, d.line, w - 400);
            lines.slice(0, 2).forEach((l, n) => x.fillText(l, a + 372, y + (lines.length > 1 ? 28 + n * 26 : 41)));
        });
    }
    // --- the insurer's notice
    {
        const [a, b, w, h] = NOTICE, c = MUTUAL.colors;
        cloth(NOTICE, c.cloth);
        mark(MUTUAL.index, "lockup", a + w / 2, b + 62, 92);
        x.fillStyle = c.white;
        x.fillRect(a + 14, b + 122, w - 28, h - 136);
        x.fillStyle = c.ink;
        x.textAlign = "left";
        x.font = `700 24px ${UI}`;
        let y = b + 156;
        for (const i of [0, 4, 5]) {
            for (const l of wrap(x, MUTUAL.policy[i], w - 56)) {
                if (y > b + h - 22) break;
                x.fillText(l, a + 28, y);
                y += 27;
            }
            y += 14;
        }
    }
    // --- a rental sign for each of the others
    RENT.forEach((brand, i) => {
        const r = [RENTALS.x + (i % 2) * RENTALS.dx, RENTALS.y + Math.floor(i / 2) * RENTALS.dy, RENTALS.w, RENTALS.h], c = BRANDS[brand].colors;
        cloth(r, c.cloth);
        mark(brand, "wordmark", r[0] + 138, r[1] + r[3] / 2, 42);
        x.fillStyle = c.ink;
        x.textAlign = "center";
        fit(x, "Rentals", 124, 38);
        x.fillText("Rentals", r[0] + r[2] - 70, r[1] + 55);
    });
}

const image = (url) => new Promise((ok, fail) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => fail(new Error("no " + url));
    i.src = url;
});

/** The sheet, mipmapped. It is an sRGB texture, like the sponsors' own. */
export async function signSheet(scene) {
    const [marks] = await Promise.all([image(sheetUrl("marks")), ...[600, 700, 800].map((w) => document.fonts?.load(`${w} 20px "Barlow"`))]);
    const c = document.createElement("canvas");
    c.width = SHEET.w;
    c.height = SHEET.h;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.fillStyle = "#1b1611";
    x.fillRect(0, 0, c.width, c.height);
    draw(x, marks);
    // Rows of a raw texture run up from the bottom.
    const from = new Uint32Array(x.getImageData(0, 0, c.width, c.height).data.buffer), to = new Uint32Array(from.length);
    for (let y = 0; y < c.height; y++) to.set(from.subarray(y * c.width, (y + 1) * c.width), (c.height - 1 - y) * c.width);
    const t = new RawTexture(new Uint8Array(to.buffer), c.width, c.height, Constants.TEXTUREFORMAT_RGBA, scene, true, false,
        Texture.TRILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_UNSIGNED_BYTE, undefined, true);
    t.name = "lodge-signs";
    t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
    t.anisotropicFilteringLevel = 8;
    fillMips(t);
    return t;
}

/**
 * The sponsors' boards, printed from the shared sheets (brands/brands.js). The
 * sheets are fetched when a board is worn or the Gear page is opened, never
 * while the game is starting. Same measures as boardArt.js: millimeters, nose
 * at the top, each side as you would look at it.
 */

import { BRANDS, piecePx, sheetUrl } from "../../brands/brands.js";
import { H, W } from "./boardArt.js";

let loading = null;
/** The sheets as pictures once they are here, or null. @type {{ decks: HTMLImageElement, marks: HTMLImageElement }|null} */
export let sheets = null;

/** Fetch the sheets, once however many ask. After a failure the next one to ask tries again. */
export function loadSheets() {
    loading ||= Promise.all(["decks", "marks"].map(async (name) => {
        const img = new Image();
        img.src = sheetUrl(name);
        await img.decode();
        return img;
    })).then(([decks, marks]) => (sheets = { decks, marks }), (err) => {
        loading = null;
        throw err;
    });
    return loading;
}

/** Room a base keeps to each side: the waist is 254 wide, less the steel edges. */
const SIDE = 34;

/** What of a drawn base is ink, mm from its left edge: Obergrat's reaches past the waist. */
const REACH = { obergrat: [8, 254] };

/**
 * Last Run Mutual's front label, moved up to the edge of the binding, where it
 * can be read. The drawing has it at 470 mm, half under the boot. Printed anew,
 * because the sheet is coarse for letters this small.
 */
function coverLabel(c, [x, y, w, h], colors) {
    // The bars run straight through here: a slice of them from below hides the old one.
    c.drawImage(sheets.decks, x, y + (h * 535) / H, w, 4, 0, 428, W, 84);
    c.fillStyle = colors.white;
    c.beginPath();
    c.roundRect(32, 372, 240, 68, 6);
    c.fill();
    c.fillStyle = colors.ink;
    c.font = '700 25px "Barlow", sans-serif';
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("This area is covered.", W / 2, 407);
}

/** @param {CanvasRenderingContext2D} c @param {any} g a board with a `brand` @param {"top"|"base"} side */
export function printSponsor(c, g, side) {
    const b = BRANDS[g.brand];
    c.fillStyle = b.colors.cloth;
    c.fillRect(0, 0, W, H);
    // Until the sheets are here, a plain board in the brand's color.
    if (!sheets) return;
    c.imageSmoothingQuality = "high";
    const deck = piecePx.deck(g.brand, side === "base" ? "base" : g.deck);
    if (deck) {
        const [x, y, w, h] = deck, reach = side === "base" && REACH[b.id];
        // Squeezed in, so that no letter runs off the narrow waist.
        const k = reach ? (W - 2 * SIDE) / (reach[1] - reach[0]) : 1;
        c.drawImage(sheets.decks, x, y, w, h, reach ? SIDE - reach[0] * k : 0, 0, W * k, H);
        if (b.id === "lastrun") coverLabel(c, deck, b.colors);
        return;
    }
    // Everyone else's base is the name, tail to nose.
    const [x, y, w, h] = piecePx.mark(g.brand, "wordmark"), long = 1330, wide = (long * h) / w;
    c.save();
    c.translate(W / 2, H / 2);
    c.rotate(-Math.PI / 2);
    c.drawImage(sheets.marks, x, y, w, h, -long / 2, -wide / 2, long, wide);
    c.restore();
}

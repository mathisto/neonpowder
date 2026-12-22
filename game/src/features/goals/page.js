/**
 * Two pages in the pause menu. "Goals" has the open goals, each with a button
 * to swap it, and the gear; "Gaps" is the book. Everything a pad has to reach
 * is a button, because the menu moves its focus between buttons and scrolls
 * the focused one into view.
 */

import { TIERS } from "./goalData.js";
import { GAPS } from "./gaps.js";
import { GEAR, SLOTS, called, earned, howTo, nextBySets } from "./gear.js";
import { drawBoard, deckPath, W, H } from "./boardArt.js";
import { el } from "./hud.js";

const NUM = (v) => Math.round(v).toLocaleString("en-US");
/** A linear albedo as a screen color, lifted the way the game's light lifts it. */
const css = (c) => `rgb(${c.map((v) => Math.round(255 * Math.min(1, v * 1.7) ** (1 / 2.2))).join(" ")})`;

function button(cls, parent) {
    const b = el("button", cls, parent);
    b.type = "button";
    return b;
}

/** A jacket in its own colors, as a small drawing. */
function jacketPicture(g) {
    const c = document.createElement("canvas");
    c.width = 152;
    c.height = 116;
    const x = c.getContext("2d");
    x.scale(2, 2);
    const shape = (fill, d) => {
        x.fillStyle = fill;
        x.fill(new Path2D(d));
    };
    // Pants, sleeves and shell, yoke, gaiter.
    shape(css(g.pants), "M27 46h22v12h-9l-2-6-2 6h-9z");
    shape(css(g.shell), "M28 7L16 12 6 37l8 4 9-17v24h30V24l9 17 8-4-10-25-12-5z");
    shape(css(g.yoke), "M28 7L16 12l-4 10c8 3 15 1 17-3h18c2 4 9 6 17 3l-4-10-12-5z");
    shape(css(g.trim), "M29 4h18l-2 8c-4 3-10 3-14 0z");
    x.strokeStyle = "rgba(242, 238, 254, 0.35)";
    x.lineWidth = 0.8;
    x.stroke(new Path2D("M38 14v34"));
    return c;
}

/** Both sides of the deck, lying with the nose to the right: topsheet over base. */
function boardPicture(id) {
    const k = 2, len = 240, h = len * (W / H), gap = 6; // drawn at twice the size, for sharp screens
    const c = document.createElement("canvas");
    c.width = (len + 4) * k;
    c.height = (Math.ceil(h) * 2 + gap + 4) * k;
    const x = c.getContext("2d");
    x.scale(k, k);
    ["top", "base"].forEach((side, i) => {
        x.save();
        x.translate(2, 2 + i * (h + gap));
        deckPath(x, len);
        x.save();
        x.clip();
        x.translate(len, 0);
        x.rotate(Math.PI / 2);
        x.drawImage(drawBoard(id, side, Math.round(h * k)), 0, 0, h, len);
        x.restore();
        x.lineWidth = 1.5;
        x.strokeStyle = "#ff2bd1";
        x.stroke();
        x.restore();
    });
    return c;
}

function glowPicture(g) {
    const len = 240, h = len * (W / H);
    const c = document.createElement("canvas");
    c.width = len + 4;
    c.height = Math.ceil(h) + 4;
    const x = c.getContext("2d");
    x.translate(2, 2);
    deckPath(x, len);
    x.fillStyle = "#0a0614";
    x.fill();
    x.lineWidth = 4;
    x.strokeStyle = `rgb(${g.rgb.map((v) => Math.round(v * 255)).join(" ")})`;
    x.stroke();
    return c;
}

/** @param {any} f the feature in index.js */
export function goalsPage(f) {
    /** @type {any} */
    const ui = {};
    const build = () => {
        const page = el("section", "gl-page");
        el("h2", "", page, "Goals");
        ui.set = el("p", "gl-note", page);
        const list = el("div", "gl-list", page);
        ui.rows = TIERS.map(([, label], i) => {
            const row = el("div", "gl-item", list);
            const main = el("div", "gl-item-main", row);
            const text = el("div", "gl-item-text", main);
            const sub = el("div", "gl-item-sub", main);
            const swap = button("", row);
            swap.textContent = "Swap";
            swap.onclick = () => {
                f.board.swap(i);
                sync();
            };
            return { row, text, sub, swap, label };
        });
        el("h2", "", page, "Gear");
        ui.tiles = [];
        for (const [slot, name] of SLOTS) {
            const h = el("h3", "", page, name);
            h.id = "gl-" + slot;
            const grid = el("div", "gl-gear gl-gear-" + slot, page);
            grid.setAttribute("role", "group");
            grid.setAttribute("aria-labelledby", h.id);
            for (const g of GEAR.filter((x) => x.slot === slot)) {
                const b = button("gl-tile", grid);
                const pic = slot === "jacket" ? jacketPicture(g) : slot === "board" ? boardPicture(g.id) : glowPicture(g);
                pic.className = "gl-pic";
                pic.setAttribute("aria-hidden", "true");
                b.append(pic);
                el("span", "gl-tile-name", b, g.name);
                const state = el("span", "gl-tile-state", b);
                b.onclick = () => {
                    if (!earned(g, f.board.sets, f.book.count)) return;
                    f.wear(g.id);
                    sync();
                };
                ui.tiles.push({ g, b, state });
            }
        }
        el("p", "gl-note", page, "Friends in your room see the jacket you wear. In the Magenta Shell they see the outfit color picked under Multiplayer.");
        sync();
        return page;
    };
    const sync = () => {
        const { board, book, wardrobe } = f;
        const next = nextBySets(board.sets);
        const togo = next ? next.sets - board.sets : 0;
        ui.set.textContent = `${board.sets} ${board.sets === 1 ? "set" : "sets"} finished. `
            + (!next ? "Every set reward is yours." : togo === 1 ? `Finish all three to earn ${called(next)}.`
                : `${togo} more sets earn ${called(next)}.`);
        ui.rows.forEach((r, i) => {
            const o = board.open[i];
            if (!o) return;
            r.text.textContent = board.text(o);
            const p = board.progress(o);
            r.sub.textContent = r.label + (o.done ? ", done" : p ? `, ${p}` : "");
            r.row.classList.toggle("done", !!o.done);
            r.swap.disabled = !!o.done;
            r.swap.setAttribute("aria-label", `Swap this goal: ${board.text(o)}`);
        });
        for (const { g, b, state } of ui.tiles) {
            const own = earned(g, board.sets, book.count);
            const worn = wardrobe.worn[g.slot] === g.id;
            state.textContent = worn ? "Wearing" : own ? "Wear" : howTo(g);
            b.classList.toggle("locked", !own);
            b.setAttribute("aria-pressed", String(worn));
            // Kept in the focus order, so a pad can read what earns it.
            b.setAttribute("aria-disabled", String(!own));
        }
    };
    return { name: "Goals", build, sync };
}

/** @param {any} f the feature in index.js */
export function gapsPage(f) {
    /** @type {any} */
    const ui = {};
    const build = () => {
        const page = el("section", "gl-page");
        ui.count = el("p", "gl-count", page);
        el("p", "gl-note", page, "A gap is one landing that does what the line says. Press one to keep it on screen while you ride.");
        const list = el("div", "gl-book", page);
        ui.rows = GAPS.map((g) => {
            const b = button("gl-gap-row", list);
            const main = el("span", "gl-gap-main", b);
            const name = el("span", "gl-gap-name", main);
            el("span", "gl-gap-hint", main, g.hint);
            const side = el("span", "gl-gap-side", b);
            const best = el("span", "gl-gap-best", side);
            const times = el("span", "gl-gap-times", side);
            b.onclick = () => {
                f.book.setPin(f.book.pin === g.id ? "" : g.id);
                sync();
            };
            return { g, b, name, best, times };
        });
        sync();
        return page;
    };
    const sync = () => {
        const { book } = f;
        ui.count.textContent = `${book.count} of ${GAPS.length} found`;
        for (const { g, b, name, best, times } of ui.rows) {
            const v = book.found[g.id];
            const pinned = book.pin === g.id;
            name.textContent = v ? g.name : "";
            b.classList.toggle("found", !!v);
            b.setAttribute("aria-pressed", String(pinned));
            best.textContent = v ? `Best ${NUM(v.best)}` : `+${NUM(g.points)}`;
            times.textContent = pinned ? "On screen" : v ? `${v.n} ${v.n === 1 ? "time" : "times"}` : "";
        }
    };
    return { name: "Gaps", build, sync };
}

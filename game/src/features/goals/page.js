/**
 * Three pages in the pause menu. "Goals" has the open goals, each with a button
 * to swap it; "Gaps" is the book; "Gear" is what the rider can wear, by brand.
 * Everything a pad has to reach is a button, because the menu moves its focus
 * between buttons and scrolls the focused one into view.
 */

import { TIERS } from "./goalData.js";
import { GAPS } from "./gaps.js";
import { HOUSE_GEAR, SLOTS, called, earned, howTo, nextBySets } from "./gear.js";
import { SAYS, SPONSOR_GEAR, soFar } from "./sponsorGear.js";
import { drawBoard, deckPath, W, H } from "./boardArt.js";
import { loadSheets } from "./sponsorBoards.js";
import { BRANDS, HOUSE } from "../../brands/brands.js";
import { el, putMark } from "./hud.js";
import { hudSettings, setHudSetting } from "../../ui/hudSettings.js";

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
function boardPicture(g) {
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
        x.drawImage(drawBoard(g, side, Math.round(h * k)), 0, 0, h, len);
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
        ui.set = el("p", "gl-note", page);
        el("p", "gl-note", page, "Pin one goal to keep it on screen while you ride.");
        const list = el("div", "gl-list", page);
        ui.rows = TIERS.map(([, label], i) => {
            const row = el("div", "gl-item", list);
            const main = el("div", "gl-item-main", row);
            const text = el("div", "gl-item-text", main);
            const sub = el("div", "gl-item-sub", main);
            const pin = button("", row);
            pin.onclick = () => {
                const goal = f.board.open[i];
                if (goal) {
                    const next = hudSettings.pinnedGoal === goal.id ? "" : goal.id;
                    if (next) f.book.setPin("");
                    setHudSetting("pinnedGoal", next);
                }
                sync();
            };
            const swap = button("", row);
            swap.textContent = "Swap";
            swap.onclick = () => {
                f.board.swap(i);
                sync();
            };
            return { row, text, sub, swap, pin, label };
        });
        sync();
        return page;
    };
    const sync = () => {
        const { board } = f;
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
            const pinned = hudSettings.pinnedGoal === o.id;
            r.pin.textContent = pinned ? "Unpin" : "Pin";
            r.pin.disabled = !!o.done;
            r.pin.setAttribute("aria-pressed", String(pinned));
            r.pin.setAttribute("aria-label", `${pinned ? "Unpin" : "Pin"} goal: ${board.text(o)}`);
        });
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
                setHudSetting("pinnedGoal", "");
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

const PICTURE = { jacket: jacketPicture, board: boardPicture, glow: glowPicture };

/**
 * Our own gear, then each sponsor's under its name, with a row of badges on top
 * that jump to one. The pictures are drawn when the page is first looked at, so
 * starting the game does not wait for them.
 * @param {any} f the feature in index.js
 */
export function gearPage(f) {
    /** @type {any} */
    const ui = { tiles: [], jumps: [], marks: [] };
    let drawn = false;

    /** One brand's name on its own cloth, and a line from it. */
    const header = (parent, brand, line) => {
        const b = BRANDS[brand], box = el("div", "gl-brand", parent);
        box.style.background = b.colors.cloth;
        box.style.color = b.colors.ink;
        const h = el("h2", "", box);
        h.id = "gl-brand-" + b.id;
        // The name is there as text until the lockup covers it, and for screen readers after.
        ui.marks.push([el("span", "gl-lockup", h, b.name), brand, "lockup"]);
        el("p", "", box, line);
        return h;
    };
    const tile = (grid, g) => {
        const b = button("gl-tile", grid);
        const pic = el("span", "gl-pic", b);
        pic.setAttribute("aria-hidden", "true");
        el("span", "gl-tile-name", b, g.name);
        const state = el("span", "gl-tile-state", b), far = el("span", "gl-tile-far", b);
        b.onclick = () => {
            if (!earned(g, f.have)) return;
            f.wear(g.id);
            sync();
        };
        ui.tiles.push({ g, b, state, far, pic });
        return b;
    };
    const group = (parent, cls, label, items) => {
        const grid = el("div", "gl-gear " + cls, parent);
        grid.setAttribute("role", "group");
        grid.setAttribute("aria-labelledby", label);
        return items.map((g) => tile(grid, g))[0];
    };

    const build = () => {
        const page = el("section", "gl-page gl-gear-page");
        el("p", "gl-note", page, "Ride to earn it, press it to wear it. Friends in your room see your jacket. In the Magenta Shell they see the outfit color picked under Multiplayer.");
        const wall = el("div", "gl-wall", page);
        wall.setAttribute("role", "group");
        wall.setAttribute("aria-label", "Jump to a brand");
        const jump = (brand, items, first, h) => {
            const b = button("gl-jump", wall);
            b.style.background = BRANDS[brand].colors.cloth;
            ui.marks.push([el("span", "gl-badge", b), brand, "badge"]);
            b.onclick = () => {
                first.focus({ preventScroll: true });
                h.scrollIntoView({ block: "start" });
            };
            ui.jumps.push({ b, items, name: BRANDS[brand].name });
        };

        const own = el("div", "gl-house", page);
        const h = header(own, HOUSE, "Earned with goals and gaps.");
        let first = null;
        for (const [slot, name] of SLOTS) {
            const t = el("h3", "", own, name);
            t.id = "gl-" + slot;
            const b = group(own, "gl-gear-" + slot, t.id, HOUSE_GEAR.filter((g) => g.slot === slot));
            first ||= b;
        }
        jump(HOUSE, HOUSE_GEAR, first, h.parentElement);

        for (const b of BRANDS) {
            const items = SPONSOR_GEAR.filter((g) => g.brand === b.index);
            if (!items.length) continue;
            const box = el("div", "", page), top = header(box, b.index, SAYS[b.id]);
            jump(b.index, items, group(box, "gl-gear-brand", top.id, items), top.parentElement);
        }
        // Hidden until its tab is chosen, so the first time it can be seen is the time to draw.
        new IntersectionObserver((seen, watch) => {
            if (!seen.some((e) => e.isIntersecting)) return;
            watch.disconnect();
            draw();
        }).observe(page);
        sync();
        return page;
    };
    const paint = ({ g, pic }) => {
        const c = PICTURE[g.slot](g);
        c.className = "gl-pic-" + g.slot;
        pic.replaceChildren(c);
    };
    const draw = () => {
        if (drawn) return;
        drawn = true;
        // The sponsors' boards are plain in their color until the sheets are here.
        for (const t of ui.tiles) paint(t);
        for (const [e, brand, kind] of ui.marks) putMark(e, brand, kind);
        loadSheets().then(() => {
            for (const t of ui.tiles) if (t.g.brand !== undefined && t.g.slot === "board") paint(t);
        }, () => { drawn = false; });
    };
    const sync = () => {
        // Asked for again if the art did not come the first time.
        if (!drawn && ui.tiles[0]?.b.offsetParent) draw();
        for (const { g, b, state, far } of ui.tiles) {
            const own = earned(g, f.have);
            const worn = f.wardrobe.worn[g.slot] === g.id;
            state.textContent = worn ? "Wearing" : own ? "Wear" : howTo(g);
            far.textContent = own || !g.need ? "" : soFar(g.need, f.have);
            b.classList.toggle("locked", !own);
            b.setAttribute("aria-pressed", String(worn));
            // Kept in the focus order, so a pad can read what earns it.
            b.setAttribute("aria-disabled", String(!own));
        }
        for (const { b, items, name } of ui.jumps) {
            b.setAttribute("aria-label", `${name}, ${items.filter((g) => earned(g, f.have)).length} of ${items.length} earned`);
        }
    };
    return { name: "Gear", build, sync };
}

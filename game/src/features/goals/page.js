/**
 * Three pages in the pause menu. "Goals" has the open goals, each with a button
 * to swap it; "Gaps" is the book; "Gear" is what the rider can wear, by slot.
 * Everything a pad has to reach is a button, because the menu moves its focus
 * between buttons and scrolls the focused one into view.
 */

import { TIERS } from "./goalData.js";
import { GAPS } from "./gaps.js";
import { inCareer } from "../../core/career.js";
import { GEAR, SLOTS, called, earned, howTo, nextBySets } from "./gear.js";
import { soFar } from "./sponsorGear.js";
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
        el("p", "gl-note", page, inCareer ? "Start a run to advance these goals. Free riding is for practice." : "Pin one goal to keep it on screen while you ride.");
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
                    if (next) { f.book.setPin(""); setHudSetting("pinnedGear", ""); }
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
                setHudSetting("pinnedGear", "");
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

/** Choose a slot first. Keep the same buttons when equipping so the pad never loses its place. */
export function gearPage(f) {
    const groups = [], rows = [];
    let selected = "jacket", seen = null, artReady = false;
    const build = () => {
        const page = el("section", "gl-page gl-gear-page");
        const slots = el("div", "gl-slots", page);
        slots.setAttribute("role", "group");
        slots.setAttribute("aria-label", "Gear type");
        const summary = el("p", "gl-note", page);
        summary.setAttribute("role", "status");
        for (const [slot, name] of SLOTS) {
            const pick = button("dv-button", slots);
            pick.textContent = name;
            const list = el("div", "gl-gear gl-gear-" + slot, page);
            list.setAttribute("role", "group");
            list.setAttribute("aria-label", name);
            pick.onclick = () => { selected = slot; sync(); };
            const items = GEAR.filter(g => g.slot === slot);
            groups.push({ pick, list, items, slot, summary });
            for (const g of items) {
                const b = button("gl-tile", list);
                const pic = el("span", "gl-pic", b);
                pic.setAttribute("aria-hidden", "true");
                const details = el("span", "gl-piece", b);
                el("span", "gl-tile-name", details, g.name);
                const brand = BRANDS[g.brand ?? HOUSE];
                const maker = el("span", "gl-maker", details);
                const mark = el("span", "gl-badge", maker);
                mark.setAttribute("aria-hidden", "true");
                putMark(mark, brand.index, "badge");
                el("span", "", maker, brand.name);
                    const need = el("span", "gl-need", details);
                const state = el("span", "gl-tile-state", b);
                b.onclick = () => {
                    if (earned(g, f.have)) f.wear(g.id);
                    else {
                        const follow = hudSettings.pinnedGear !== g.id;
                        f.book.setPin(follow && g.need?.[0] === "gap" ? g.need[1] : "");
                        setHudSetting("pinnedGoal", "");
                        setHudSetting("pinnedGear", follow ? g.id : "");
                    }
                    sync();
                };
                rows.push({ g, b, state, need, pic });
            }
        }
        new IntersectionObserver((entries, watch) => {
            if (!entries.some(e => e.isIntersecting)) return;
            watch.disconnect();
            artReady = true;
            paint();
        }).observe(page);
        sync();
        return page;
    };

    function paint() {
        if (!artReady) return;
        const boards = [];
        for (const { g, pic } of rows) {
            if (g.slot !== selected || pic.firstChild) continue;
            pic.append(PICTURE[g.slot](g));
            if (g.brand !== undefined && g.slot === "board") boards.push({ g, pic });
        }
        if (boards.length) loadSheets().then(() => {
            for (const { g, pic } of boards) pic.replaceChildren(boardPicture(g));
        }, () => { /* The local color preview stays usable without the sheet. */ });
    }

    function sync() {
        const recent = f.recentGear;
        if (recent && recent !== seen) {
            seen = recent;
            selected = recent.slot;
        }
        for (const { pick, list, items, slot, summary } of groups) {
            pick.setAttribute("aria-pressed", String(selected === slot));
            pick.tabIndex = selected === slot ? 0 : -1;
            list.hidden = selected !== slot;
            if (!list.hidden) {
                const count = items.filter(g => earned(g, f.have)).length;
                summary.textContent = `${count} of ${items.length} unlocked. ` +
                    (count === items.length ? "Collection complete." : hudSettings.preset === "hidden" ? "Tracking is hidden with the HUD." : "Track a piece to see its goal while riding.");
            }
        }
        for (const { g, b, state, need } of rows) {
            const own = earned(g, f.have);
            const worn = f.wardrobe.worn[g.slot] === g.id;
            const pinned = hudSettings.pinnedGear === g.id;
            state.textContent = worn ? "Wearing" : own ? "Wear" : pinned ? "Untrack" : "Track";
            const progress = pinned && g.contract ? "Best " + Math.floor((f.have.lifetime.events?.[g.contract[0]] || 0) * (g.contract[0] === "topSpeed" ? 3.6 : 1))
                : pinned && g.need ? soFar(g.need, f.have) : "";
            need.textContent = own ? "" : howTo(g) + (progress ? ". " + progress : "");
            b.setAttribute("aria-pressed", String(own ? worn : pinned));
            // Sort in DOM order for both keyboard and controller. Avoid moving a focused row.
            const rank = own ? (g === recent ? 0 : 1) : 2;
            if (b.dataset.rank !== String(rank)) {
                b.dataset.rank = String(rank);
                const list = b.parentElement;
                const before = [...list.children].find(x => Number(x.dataset.rank) > rank);
                if (before && !(b.compareDocumentPosition(before) & Node.DOCUMENT_POSITION_FOLLOWING)) list.insertBefore(b, before);
            }
        }
        paint();
    }
    return { name: "Gear", build, sync };
}

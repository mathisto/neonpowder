/**
 * Three pages in the pause menu. "Goals" has the open goals, each with a button
 * to swap it; "Gaps" is the book; "Gear" is what the rider can wear, by slot.
 * Everything a pad has to reach is a button, because the menu moves its focus
 * between buttons and scrolls the focused one into view.
 */

import { TIERS } from "./goalData.js";
import { GAPS } from "./gaps.js";
import { GEAR, SLOTS, earned } from "./gear.js";
import { jacketCut } from "./jacketCut.js";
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
    const panel = css(g.yoke), trim = css(g.trim);
    const coat = new Path2D("M27 7 15 12 5 39 15 43 22 26 21 50 55 50 54 26 61 43 71 39 61 12 49 7Z");
    shape(css(g.pants), "M24 46h28v12H40l-2-6-2 6H24z");
    x.fillStyle = css(g.shell);
    x.fill(coat);
    x.save();
    x.clip(coat);
    switch (jacketCut(g.id)) {
        case 3: shape(panel, "M0 0h15l8 25v25H0zM76 0H61l-8 25v25h23z"); break;
        case 4: x.fillStyle = trim; x.fillRect(22, 20, 32, 8); break;
        case 5: shape(trim, "M0 54 76 5v49z"); break;
        case 6:
            x.fillStyle = panel;
            for (let y = 8; y < 50; y += 12) x.fillRect(0, y, 76, 6);
            break;
        case 9:
            x.fillStyle = panel;
            x.fillRect(38, 0, 38, 29);
            x.fillRect(0, 29, 38, 21);
            x.fillStyle = trim;
            x.fillRect(38, 29, 38, 21);
            break;
        case 10: shape(trim, "M0 3 38 26 76 3v10L38 36 0 13z"); break;
        case 11: shape(trim, "M0 29H21V42H55V29H76V55H0Z"); break;
        case 12: x.fillStyle = panel; x.fillRect(0, 29, 76, 21); break;
        default: shape(panel, "M0 0H76V24L49 18H27L0 24Z");
    }
    x.restore();
    shape(trim, "M28 3h20l-2 9q-8 6-16 0z");
    x.strokeStyle = "rgb(228 237 244 / 55%)";
    x.lineWidth = 0.7;
    x.stroke(coat);
    x.stroke(new Path2D("M38 14v36M25 40l5-6M51 40l-5-6"));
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

/** Reveal a single earned item using the same art as the locker. */
export function revealGear(row, item) {
    const preview = el("span", "gl-prize", row);
    preview.setAttribute("aria-hidden", "true");
    preview.append(PICTURE[item.slot](item));
    if (item.slot === "board" && item.brand !== undefined) {
        loadSheets().then(() => {
            if (row.isConnected) preview.replaceChildren(boardPicture(item));
        }, () => { /* Retain the local silhouette while offline. */ });
    }
}

/** @param {any} f the feature in index.js */
export function goalsPage(f) {
    /** @type {any} */
    const ui = {};
    const build = () => {
        const page = el("section", "gl-page");
        ui.set = el("p", "gl-note", page);
        const list = el("div", "gl-list", page);
        ui.rows = TIERS.map((_, i) => {
            const label = ["Technique", "Challenge", "Style"][i];
            const row = el("div", "gl-item", list);
            const main = el("div", "gl-item-main", row);
            const text = el("div", "gl-item-text", main);
            const sub = el("div", "gl-item-sub", main);
            const pin = button("dv-button", row);
            pin.onclick = () => {
                const goal = f.board.open[i];
                if (goal && !f.running) f.board.choose(goal.id === f.board.selected ? "" : goal.id);
                sync();
            };
            const swap = button("dv-button", row);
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
        ui.set.textContent = f.season && !f.season.passed ? "Pass the bunny hill lesson in Career to earn goals." :
            f.running ? "Your goal is locked until the run ends." :
            f.season ? "Finish one chosen goal in an event for a $55 clip bonus. Free riding is practice." :
            "Choose one goal for your next run. Finish with the goal met to earn gear. Free riding is for practice.";
        ui.rows.forEach((r, i) => {
            const o = board.attempt?.id === board.open[i]?.id ? board.attempt : board.open[i];
            if (!o) return;
            r.text.textContent = board.text(o);
            const p = board.progress(o);
            r.sub.textContent = r.label + (o.done ? ", done" : p ? `, ${p}` : "");
            r.row.classList.toggle("done", !!o.done);
            r.swap.disabled = !!o.done || f.running;
            r.swap.setAttribute("aria-label", `Swap this goal: ${board.text(o)}`);
            const chosen = board.selected === o.id;
            r.pin.textContent = o.done ? "Done" : chosen ? "Selected" : "Choose";
            r.pin.disabled = !!o.done || f.running || !!(f.season && !f.season.passed);
            r.pin.setAttribute("aria-pressed", String(chosen));
            r.pin.setAttribute("aria-label", `${chosen ? "Selected" : "Choose"} goal · ${board.text(o)}`);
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
                const state = el("span", "gl-tile-state", b);
                b.onclick = () => {
                    if (!earned(g, f.have)) return;
                    f.wear(g.id);
                    sync();
                };
                rows.push({ g, b, state, pic, list });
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
        for (const { g, pic, b } of rows) {
            if (!b.parentNode || g.slot !== selected || pic.firstChild) continue;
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
                summary.textContent = `${count} of ${items.length} unlocked`;
            }
        }
        for (const { g, b, state, list } of rows) {
            if (!earned(g, f.have)) {
                b.remove();
                continue;
            }
            const worn = f.wardrobe.worn[g.slot] === g.id;
            state.textContent = worn ? "Equipped" : "";
            b.setAttribute("aria-pressed", String(worn));
            if (g === recent && list.firstChild !== b) list.prepend(b);
            else if (!b.parentNode) list.append(b);
        }
        paint();
    }
    return { name: "Gear", build, sync };
}

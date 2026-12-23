/**
 * Named gaps with a book, three goals at a time, and gear earned by both.
 *
 * What other features can use, as `game.features.by.goals`:
 *   events     this frame's news, cleared at the start of each frame. Gaps are
 *              added in the `score` phase and the rest in `camera`, so read it
 *              in `draw`: { kind: "gap", id, name, points, isNew },
 *              { kind: "goal", id, text }, { kind: "set", sets }, { kind: "gear", id, name }
 *   goals      the open goals: [{ id, tier, text, v, n, done, progress }]
 *   sets       sets finished
 *   gapsFound, gapsLeft
 * A paid gap is also a "land" event of the trick system with the tone "gap".
 */

import "./goals.css";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";

import { rumble } from "../../core/input.js";
import { whaleUnder } from "../../terrain/groom.js";
import { addPage } from "../../ui/options.js";
import { AirWatch } from "./air.js";
import { GAPS, GapBook, gapsIn, paidGaps } from "./gaps.js";
import { GoalBoard } from "./goals.js";
import { BY_ID } from "./goalData.js";
import { GEAR, Wardrobe, called, earned, nextBySets } from "./gear.js";
import { fillMips } from "../../character/gearMaterial.js";
import { drawBoard } from "./boardArt.js";
import { GoalHud, resultsBlock, sponsorRow, rewardRow } from "./hud.js";
import { goalsPage, gapsPage, gearPage } from "./page.js";
import { loadSheets, sheets } from "./sponsorBoards.js";
import { sponsorLine, startGear, runReward } from "./sponsorLine.js";

/** Seconds a finished set stays on screen before the next one. */
const SET_PAUSE = 3.5;
/** What is left on a card, of its 2.6 s, when the next may take its place. */
const CARD_LEFT = 1.4;
/** Pixels across one side of the board: 2 per millimeter near enough, so a design is sharp in a grab. */
const PRINT = 512;
/** Seconds between saves of goals that only crept forward. */
const SAVE_EVERY = 5;
/** Seconds between looks at what the totals and bests have earned. */
const LOOK_EVERY = 1;

export function create(game) {
    const { tricks, hud, runs, character: ch, rig, spray, sfx } = game;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const air = new AirWatch(game, whaleUnder);
    const book = new GapBook();
    const board = new GoalBoard(game);
    const wardrobe = new Wardrobe();
    const view = new GoalHud(hud.region("right"), board, book);
    const events = [];
    /** This frame's landing and gaps, kept from `score` for the goals. */
    let landed = null, gaps = [];
    let nextSet = 0, saveIn = SAVE_EVERY, lookIn = LOOK_EVERY, chainWas = false;
    /** Cards waiting for the middle of the screen: [tone, name, points, stats]. */
    const cards = [];
    const inRun = { gear: null, goals: [], gaps: new Map() };
    let resultsEl = null, receipt = null, boardTex = null, printed = "", lastSponsor = -1;
    const frame = { game, ch, runs, tricks, speed: 0 };
    /** What gear is earned by; see `Have` in gear.js. */
    const have = {
        get sets() { return board.sets; },
        get gaps() { return book.count; },
        get found() { return book.found; },
        get records() { return tricks.records; },
        get lifetime() { return runs.lifetime; },
    };
    /** Gear that is ours and was announced, or was ours when the game started. @type {Set<string>} */
    const owned = new Set();

    // ------------------------------------------------------------- gear
    const wear = (id) => {
        wardrobe.wear(id);
        dress();
    };
    /** Both sides of board `b` on the rider's: topsheet left, base right (gear.fragment.wgsl). */
    const print = (b) => {
        const m = game.board.material, [top, base] = ["top", "base"].map((side) => drawBoard(b, side, PRINT));
        const w = PRINT * 2, h = top.height, data = new Uint8Array(w * h * 4);
        for (const [x, side] of [[0, top], [PRINT, base]]) {
            const px = side.getContext("2d").getImageData(0, 0, PRINT, h).data;
            for (let y = 0; y < h; y++) data.set(px.subarray(y * PRINT * 4, (y + 1) * PRINT * 4), (y * w + x) * 4);
        }
        if (boardTex) boardTex.update(data);
        else {
            boardTex = RawTexture.CreateRGBATexture(data, w, h, game.scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
            boardTex.wrapU = boardTex.wrapV = Texture.CLAMP_ADDRESSMODE;
            boardTex.anisotropicFilteringLevel = 8;
            m.setTexture("graphicTex", boardTex);
        }
        fillMips(boardTex);
    };
    const glow = game.board.material._floats.edgeGlow;
    /** Put on what the wardrobe says. */
    const dress = () => {
        const j = wardrobe.get("jacket"), b = wardrobe.get("board"), g = wardrobe.get("glow");
        // Slots of the character palette: shell, yoke, trim, pants.
        const pal = game.figure._matAlbedo;
        for (const [slot, c] of [[0, j.shell], [1, j.yoke], [5, j.trim], [7, j.pants]]) pal.set(c, slot * 4);
        const m = game.board.material;
        m.setColor3("edgeColor", new Color3(...g.rgb));
        // Boost turns it up for a while: a new color starts from the board's own.
        m.setFloat("edgeGlow", glow);
        if (b.id !== printed) {
            printed = b.id;
            print(b);
            // A sponsor's board is a plain one in its color until the art is here, if that takes a moment.
            if (b.brand !== undefined && !sheets) loadSheets().then(() => printed === b.id && print(b), (err) => console.warn("sponsor art:", err));
        }
        // The mark on the jacket is the figure's to draw (character/); without one it stays plain.
        game.figure.setBrand?.(j.brand ?? -1);
        if (game.net && game.net.jacket !== j.net) {
            game.net.jacket = j.net;
            // Tell the room, if we are in one.
            if (game.net.state === "in") game.net.savePrefs({ color: game.net.prefs.color });
        }
    };

    /** Tell the rider about gear that became theirs. */
    const announce = () => {
        for (const g of GEAR) {
            if (owned.has(g.id) || !earned(g, have)) continue;
            owned.add(g.id);
            events.push({ kind: "gear", id: g.id, name: g.name });
            const kind = g.slot === "glow" ? "edge glow" : g.slot;
            cards.push(["bank", `New ${kind}: ${g.name}`, "Earned", "Wear it from the Gear page of the menu"]);
            hud.logLine(`Earned ${called(g)}`, "", "bank");
        }
    };

    // ------------------------------------------------------------- gaps
    const scoreGaps = (c) => {
        const found = gapsIn(c);
        if (!found.length) return;
        const paid = paidGaps(found);
        // What the trick system paid for this air.
        let base = 0;
        for (const ev of tricks.events) if (ev.kind === "land" && !ev.extra) base = ev.points;
        const pts = paid.reduce((a, g) => a + g.points, 0);
        for (const g of found) {
            const isNew = book.land(g.id, base + pts);
            gaps.push({ gap: g, isNew });
            events.push({ kind: "gap", id: g.id, name: g.name, points: paid.includes(g) ? g.points : 0, isNew });
            if (isNew && book.pin === g.id) book.setPin("");
            if (isNew && !paid.includes(g)) hud.logLine(`New gap: ${g.name}`, "", "rank");
            if (runs.state !== "free") {
                const r = inRun.gaps.get(g) || { times: 0, isNew };
                r.times++;
                inRun.gaps.set(g, r);
            }
        }
        // The best one last, so its card is the one that stays up.
        for (const g of [...paid].reverse()) {
            const v = book.found[g.id];
            const isNew = v.n === 1;
            tricks.addTrick(g.name, g.points, {
                tone: "gap", fresh: false,
                stats: isNew ? `New gap, ${book.count} of ${GAPS.length} found` : `Landed ${v.n} times, best air ${v.best.toLocaleString("en-US")}`,
            });
            const ev = tricks.events[tricks.events.length - 1];
            if (ev?.extra) ev.grade = c.grade;
        }
        announce();
        cheer(paid[0].points);
    };

    /** The moment of a gap: a kick of the lens, a ring of snow, a buzz, a rising call. */
    const cheer = (points) => {
        const k = Math.min(1, points / 1500);
        if (!calm.matches) rig.fovKick?.(0.05 + 0.06 * k);
        rumble(0.35 + 0.5 * k, 0.9, 140 + 120 * k);
        const p = ch.position, n = 26 + 40 * k;
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2, out = 5 + 4 * k;
            spray.emit(
                p.x + Math.cos(a) * 0.7, p.y + 0.1, p.z + Math.sin(a) * 0.7,
                Math.cos(a) * out + ch.velocity.x * 0.7, 1.6 + 1.5 * k, Math.sin(a) * out + ch.velocity.z * 0.7,
                0.07, 0.9, 0, 3
            );
        }
        const notes = k > 0.6 ? [392, 587, 784, 1175, 1568] : k > 0.25 ? [392, 587, 784, 1175] : [587, 784, 1175];
        chime(notes, 0.055, 0.34, 0.1, "sawtooth");
        chime(notes.map((f) => f * 2.003), 0.055, 0.5, 0.05, "sine");
    };
    const chime = (notes, gap, dur, level, type) => {
        if (sfx.ctx && sfx.master) notes.forEach((f, i) => sfx._tone(f, dur, level, type, 0.12 + i * gap));
    };

    // ------------------------------------------------------------ goals
    const countGoals = (dt) => {
        const on = runs.state !== "free";
        frame.speed = ch.grounded || ch.rail ? ch.speed : 0;
        board.feed("tick", dt, frame, on);
        // A chain that closed and opened again in one frame starts over between the two.
        let air_ = landed;
        const rail = ch.report?.kind === "rail" ? ch.report : null;
        let railLeft = rail;
        const reports = () => {
            if (air_) board.feed("air", air_, frame, on);
            if (railLeft) board.feed("rail", railLeft, frame, on);
            for (const g of air_ ? gaps : []) board.feed("gap", g, frame, on);
            air_ = railLeft = null;
        };
        if (ch.pressReport) board.feed("press", ch.pressReport, frame, on);
        for (const ev of tricks.events) {
            if (ev.kind === "land") reports();
            board.feed("event", ev, frame, on);
            if (ev.kind === "bank" || ev.kind === "bail") board.reset("chain");
        }
        reports();
        if (chainWas && !tricks.chain) board.reset("chain");
        chainWas = !!tricks.chain;
        for (const ev of runs.events) if (ev.kind === "runEnd") board.feed("run", ev, frame, true);
        const done = board.take();
        if (done) finishGoals(done);
    };

    const finishGoals = (done) => {
        for (const o of done) {
            const text = board.text(o);
            events.push({ kind: "goal", id: o.id, text });
            hud.logLine(`Goal done: ${text}`, "", "bank");
            inRun.goals.push(text);
            view.done(o);
        }
        if (!board.complete) {
            chime([880, 1109, 1319], 0.08, 0.3, 0.1, "triangle");
            rumble(0.2, 0.5, 120);
            return;
        }
        events.push({ kind: "set", sets: board.sets });
        nextSet = SET_PAUSE;
        chime([523, 659, 784, 1047, 1319, 1568], 0.085, 0.45, 0.11, "triangle");
        rumble(0.6, 0.8, 320);
        cards.push(["bank", "All three goals done", `Set ${board.sets} finished`, "Three harder ones are on their way"]);
        announce();
    };

    const showResults = (ev) => {
        const box = game.results?.extra;
        if (!box) return;
        resultsEl?.remove();
        const next = nextBySets(board.sets);
        const togo = next ? next.sets - board.sets : 0;
        resultsEl = resultsBlock(inRun.goals, inRun.gaps,
            next && `${next.name} ${next.slot === "glow" ? "edge glow" : next.slot}, ${togo} ${togo === 1 ? "set" : "sets"} to go`);
        const night = (game.night?.amount ?? 0) >= 0.5;
        receipt?.remove();
        const reward = runReward(inRun.gear, have);
        if (reward) {
            self.recentGear = reward.item;
            receipt = rewardRow(reward);
            game.results.placeEl.after(receipt);
            lastSponsor = reward.brand?.index ?? -1;
        } else {
            const line = sponsorLine(ev.run, { night, place: ev.place, of: ev.of, nth: runs.lifetime.runs, last: lastSponsor });
            resultsEl.append(sponsorRow(line));
            lastSponsor = line.brand;
        }
        inRun.gear = null;
        box.append(resultsEl);
    };

    const self = {
        events, board, book, wardrobe, wear, have, owned,
        recentGear: null,
        beginRun() {
            board.settle();
            board.reset("run");
            inRun.gear = startGear(have, book.pin);
            inRun.goals.length = 0;
            inRun.gaps.clear();
        },
        get goals() {
            return board.open.map((o) => ({
                id: o.id, tier: BY_ID.get(o.id).tier, text: board.text(o), v: o.v, n: o.n, done: o.done, progress: board.progress(o),
            }));
        },
        get sets() { return board.sets; },
        get gapsFound() { return book.count; },
        get gapsLeft() { return GAPS.length - book.count; },

        async warmUp() {
            // Every feature is up by now, so goals about them can be judged.
            board.settle();
            wardrobe.check(have);
            dress();
            // What a rider brings along from before is theirs without a word; the Gear page shows it.
            for (const g of GEAR) if (earned(g, have)) owned.add(g.id);
        },
        pre() {
            events.length = 0;
            landed = null;
            gaps.length = 0;
        },
        step(dt) {
            if (dt > 0) air.step();
        },
        score(dt) {
            if (!(dt > 0)) return;
            landed = air.landing();
            if (landed) scoreGaps(landed);
        },
        camera(dt) {
            if (dt > 0) countGoals(dt);
            for (const ev of runs.events) {
                if (ev.kind === "runEnd") showResults(ev);
            }
            if (nextSet > 0) {
                nextSet -= dt;
                if (nextSet <= 0 && board.complete) board.next();
            }
            // A card waits until the one before it has been up for 1.2 s. Waiting for it to go would take
            // forever in a halfpipe, where the next air comes first.
            if (cards.length && dt > 0 && !(hud._card > CARD_LEFT) && (ch.grounded || ch.rail) && ch.bail <= 0) {
                hud.card(.../** @type {[string, string, string, string]} */ (cards.shift()));
            }
            view.update(dt, runs.state !== "free", have);
            lookIn -= dt;
            if (lookIn <= 0) {
                lookIn = LOOK_EVERY;
                announce();
            }
            saveIn -= dt;
            if (saveIn <= 0) {
                saveIn = SAVE_EVERY;
                board.saveIfChanged();
            }
        },
    };
    addEventListener("pagehide", () => board.saveIfChanged());
    addPage(goalsPage(self));
    addPage(gapsPage(self));
    addPage(gearPage(self));
    return self;
}

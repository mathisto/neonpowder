/**
 * Named gaps and a choice of three objectives. Finish a selected goal to earn gear.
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
import { MILL } from "../../core/course.js";
import { registerMode } from "../../game/runs.js";
import { Season, lessonMode, USED } from "./season.js";
import { seasonPanel } from "./seasonPage.js";
import { careerKey, inCareer } from "../../core/career.js";
import { jacketCut } from "./jacketCut.js";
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
import { GEAR, GEAR_BY_ID, Wardrobe, called, earned } from "./gear.js";
import { fillMips } from "../../character/gearMaterial.js";
import { drawBoard } from "./boardArt.js";
import { GoalHud, resultsBlock, rewardRow, unlockBanner, el } from "./hud.js";
import { goalsPage, gapsPage, gearPage, revealGear } from "./page.js";
import { loadSheets, sheets } from "./sponsorBoards.js";
const AWARDS = careerKey("neonpowder.awards.v1");
/** Pixels across one side of the board: 2 per millimeter near enough, so a design is sharp in a grab. */
const PRINT = 512;
export function create(game) {
    const { tricks, hud, runs, character: ch, rig, spray, sfx } = game;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const air = new AirWatch(game, whaleUnder);
    const book = new GapBook();
    const board = new GoalBoard(game);
    const wardrobe = new Wardrobe();
    const returning = board.open.length > 0 || runs.history.length > 0 || runs.lifetime.runs > 0 || book.count > 0;
    const season = inCareer ? new Season(undefined, runs.lifetime.runs > 0) : null;
    if (season && !MILL) {
        registerMode(lessonMode());
        if (!season.passed) runs.pick("lesson");
    }
    const view = new GoalHud(hud.region("right"), board, book);
    const events = [];
    /** This frame's landing and gaps, kept from `score` for the goals. */
    let landed = null, gaps = [];
    let chainWas = false;
    const inRun = { goals: [], gaps: new Map() };
    let resultsEl = null, receipt = null, objective = null, boardTex = null, printed = "";
    const unlock = unlockBanner(hud);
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
        if (!owned.has(id)) return;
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
        game.figure.setBrand?.(j.brand ?? -1, jacketCut(j.id));
        if (game.net && game.net.jacket !== j.net) {
            game.net.jacket = j.net;
            // Tell the room, if we are in one.
            if (game.net.state === "in") game.net.savePrefs({ color: game.net.prefs.color });
        }
    };

    // Snapshot legacy ownership once. Records remain useful statistics but
    // never award items again, including after reloading the page.
    const saveAwards = () => {
        try { localStorage.setItem(AWARDS, JSON.stringify([...owned])); } catch { /* session only */ }
    };
    const restoreAwards = () => {
        let ids;
        try { ids = JSON.parse(localStorage.getItem(AWARDS)); } catch { /* session only */ }
        for (const g of GEAR) {
            const starter = ["magenta", "glow-magenta", "chevron"].includes(g.id);
            if (starter || (Array.isArray(ids) ? ids.includes(g.id) : returning && earned(g, have))) owned.add(g.id);
        }
        for (const id of season?.items ?? []) if (GEAR_BY_ID.has(id)) owned.add(id);
        have.awards = owned;
        saveAwards();
    };
    const award = goal => {
        // Interleave boards, clothing and edge colors. One goal, one piece.
        const slot = ["board", "jacket", "board", "jacket", "glow"][(owned.size - 3) % 5];
        const remaining = GEAR.filter(g => !owned.has(g.id) && (!season ||
            (!USED.some(x => x.id === g.id) && (g.brand === undefined || season.teams.has(g.id.split("-")[0])))));
        // Match the first rewards to the riding discipline. A repeated
        // objective always falls through to an unowned piece.
        const maker = { creek: "bigduvet", rail: "wrongfoot", grab: "yowl", gate: "obergrat",
            manual: "lastrun", chain: "sundayriot", flip: "longway", spin: "murk",
            score: "slicks", switch: "halflight", tower: "clacker", pop: "thirdthermos" }[BY_ID.get(goal.id).fam];
        const g = remaining.find(item => item.id === maker + "-" + slot)
            || remaining.find(item => item.slot === slot) || remaining[0];
        return grant(g);
    };
    const grant = g => {
        if (!g || owned.has(g.id)) return;
        owned.add(g.id);
        saveAwards();
        events.push({ kind: "gear", id: g.id, name: g.name });
        unlock.queue(g);
        self.recentGear = g;
        hud.logLine(`Earned ${called(g)}`, "", "bank");
        return g;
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
        const practice = inCareer && runs.state === "free";
        if (!practice) for (const g of found) {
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
            const isNew = !practice && v.n === 1;
            tricks.addTrick(g.name, g.points, {
                tone: "gap", fresh: false,
                stats: practice ? "Practice" : isNew ? `New gap, ${book.count} of ${GAPS.length} found` : `Landed ${v.n} times, best air ${v.best.toLocaleString("en-US")}`,
            });
            const ev = tricks.events[tricks.events.length - 1];
            if (ev?.extra) ev.grade = c.grade;
        }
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
        if (sfx.arcadeCues && sfx.ctx && sfx.master) notes.forEach((f, i) => sfx._tone(f, dur, level, type, 0.12 + i * gap));
    };

    // ------------------------------------------------------------ goals
    const countGoals = (dt) => {
        const on = runs.state !== "free" || runs.events.some(e => e.kind === "runEnd");
        if (!on || !board.attempt) return;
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
        if (done) {
            view.done(done[0]);
            rumble(0.2, 0.5, 120);
        }
    };

    const showResults = ev => {
        const o = board.finishAttempt();
        const label = o && board.text(o);
        const clip = season?.settle(ev.run, { passed: runs.stats.lesson?.passed, goal: o?.done ? label : "", owned });
        let item = grant(clip?.item);
        if (o?.done) {
            events.push({ kind: "goal", id: o.id, text: label });
            inRun.goals.push(label);
            if (!item && (!season || (season.passed && season.hasBoard(owned)))) item = award(o);
            if (board.complete) {
                events.push({ kind: "set", sets: board.sets });
                board.next();
            }
        }
        const box = game.results?.extra;
        if (!box) return;
        resultsEl?.remove();
        receipt?.remove();
        objective?.remove();
        objective = el("p", "gl-note");
        const progress = o && board.progress(o);
        const unranked = runs.mode.id === "mill" ? (runs.stats.millBanks ? "Both creek banks cleared clean" : "Try both creek lips without a fall") : "No goal selected";
        objective.textContent = !o ? unranked : o.done ? "Goal complete · " + label :
            "Goal missed · " + label + (progress ? " (" + progress + ")" : "");
        if (season) {
            const lesson = ev.run.mode === "lesson";
            if (lesson) objective.textContent = runs.stats.lesson?.passed ? "Bunny hill complete" : "Turn both ways and ride 110 m without falling";
            else if (!season.passed) objective.textContent = "Practice only. Pass the bunny hill lesson to earn money.";
            else if (!o) objective.textContent = "";
            const note = clip ? (clip.sponsor ? clip.sponsor + " signed you. " : "") + "Clip earned $" + clip.cash + " and " + clip.fans + " followers."
                : !lesson && season.passed ? "Land a trick or finish a goal to earn clip money." : "";
            objective.textContent = [objective.textContent, note].filter(Boolean).join(" · ");
            if (!MILL) game.results.showCareer?.(lesson && season.passed ? "Continue career" :
                season.passed && !season.hasBoard(owned) && season.cash >= 80 ? "Buy a board" : "Career");
        }
        game.results.placeEl.after(objective);
        if (item) {
            receipt = rewardRow({ item, more: 0 });
            objective.after(receipt);
            revealGear(receipt, item);
        }
        resultsEl = resultsBlock(inRun.goals, inRun.gaps, "");
        box.append(resultsEl);
    };

    const self = {
        events, board, book, wardrobe, wear, have, owned, season,
        careerPanel(menu, panel) { seasonPanel(self, menu, panel); },
        buy(id) {
            if (self.running || !season?.buy(id, owned)) return false;
            grant(GEAR_BY_ID.get(id));
            wear(id);
            game.menu?._sync();
            return true;
        },
        recentGear: null,
        get running() { return runs.state !== "free"; },
        beginRun() {
            if (season && (!season.passed || runs.mode.id === "lesson")) board.attempt = null;
            else board.startAttempt();
            inRun.goals.length = 0;
            inRun.gaps.clear();
        },
        get goals() {
            return board.open.map(o => o.id === board.attempt?.id ? board.attempt : o).map((o) => ({
                id: o.id, tier: BY_ID.get(o.id).tier, text: board.text(o), v: o.v, n: o.n, done: o.done, progress: board.progress(o),
            }));
        },
        get sets() { return board.sets; },
        get gapsFound() { return book.count; },
        get gapsLeft() { return GAPS.length - book.count; },

        async warmUp() {
            // Every feature is up by now, so goals about them can be judged.
            board.settle();
            restoreAwards();
            wardrobe.check(have);
            dress();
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
            if (runs.state === "free") board.attempt = null;
            view.update(dt, runs.state !== "free", runs.state !== "free" && runs.stats.lesson);
            unlock.update(dt);
        },
    };
    addPage(goalsPage(self));
    addPage(gapsPage(self));
    addPage(gearPage(self));
    return self;
}

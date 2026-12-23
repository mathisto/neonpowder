/**
 * The Drifthound's hunts: when it comes, and how it ends.
 *
 * Timed runs of a mode with `hound: true` get it for the last stretch
 * (LAST seconds, less in a short run). It closes on the rider as the clock
 * runs down, so the last seconds are a chase, and the buzzer sends it away.
 * "hunt" is a mode of its own with no clock: it comes back again and again,
 * faster each time, until it catches the rider. A catch, in any of them or in
 * free riding, is kill.js, and the end of the run.
 */

import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { registerMode } from "../../game/runs.js";
import { addOption } from "../../ui/options.js";
import { input } from "../../core/input.js";
import { whenReady } from "../../core/gpuUtil.js";
import { fleshMaterial, pushShadows, caster } from "./flesh.js";
import { BloodField } from "./bloodField.js";
import { Droplets } from "./droplets.js";
import { Remains } from "./remains.js";
import { HuntSounds } from "./sounds.js";
import { Kill } from "./kill.js";
import { Film, Tape } from "./tape.js";

/** In a timed run: seconds left when it comes, and the most of the run that may be. */
const LAST = 30, LAST_SHARE = 0.35;
const SURVIVE_POINTS = 5000;
/** Its pace at the start and at the end of that stretch, as a share of a straight tuck's top speed. */
const PACE0 = 0.86, PACE1 = 1.015;
/** How far back it lets itself fall, m, start and end; further than that it runs harder. */
const GAP0 = 42, GAP1 = 2;
/** The hunt mode: first wait, then each one shorter; each hunt faster. */
const FIRST = 7, WAIT = 13, WAIT_LESS = 1.6, WAIT_MIN = 3;
const HUNT_PACE = 0.84, HUNT_FASTER = 0.075, HUNT_T = 24;
/** Remains and stain are cleared once the rider is this far off, m. */
const FAR = 80;
/** Scene seconds into the kill when a replay of it is asked for: the clip then runs on through the howl. */
const MARK = 2.8;

const lerp = (a, b, k) => a + (b - a) * Math.max(0, Math.min(1, k));
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function create(game) {
    const { hound, runs, character: ch, scene, lifts, shadows, depthPass, terrain, sfx, music, tricks, rig } = game;
    const gore = fleshMaterial("remains", lifts, shadows, 0);
    const field = new BloodField(scene, terrain.material);
    const drops = new Droplets(scene, lifts, terrain, field);
    const remains = new Remains(game, gore, caster("remains", scene, shadows, depthPass));
    const sounds = new HuntSounds(sfx, music);
    const kill = new Kill(game, remains, drops, field, sounds);
    const film = new Film(game, remains, drops, new BloodField(scene, terrain.material), sounds, gore);
    field.show();
    const fade = document.createElement("div");
    fade.style.cssText = "position:fixed;inset:0;z-index:35;background:#05030a;opacity:0;pointer-events:none";
    document.body.appendChild(fade);

    let blood = true;
    let stats = null, last = "free", came = false, survived = false;
    let wave = 0, wait = 0, real = 0, dark = 0, closing = false, card = false;

    const setBlood = (v) => { blood = !!v; };
    addOption({ kind: "check", key: "blood", label: "Blood", def: true, apply: (v) => setBlood(v) });
    registerMode({
        id: "hunt", name: "Hunted", order: 20, seconds: null,
        blurb: "No clock. The Drifthound comes back faster every time. Last as long as you can.",
        value: (r) => Math.round(r.elapsed * 10) / 10,
        format: clock,
        rows: (r) => [["Hunts", String(wave)], ["Score", Math.round(r.tricks.score).toLocaleString("en-US")]],
        start: () => { wave = 0; wait = FIRST; game.placeRider(0, 0); },
    });

    hound.onCatch = () => {
        kill.start(blood);
        kill.ran = runs.state !== "free";
        closing = false;
        stats = runs.stats;
    };
    const { night } = game;
    night.extraLights.push((lights) => {
        if (night.amount > 0.001) (film.on ? film : kill).light(lights, night._daySun * night.amount);
    });

    // The scene again in a replay (features/clips).
    const clips = () => game.features?.by.clips;
    /** One small state for every moment of a kill; the last one handed out is told when one begins. */
    let kept = { tape: null }, marked = false;
    kill.onStart = () => {
        marked = false;
        const tape = clips() ? new Tape(kill) : null;
        kill.tape = drops.tape = field.tape = tape;
    };
    function mark() {
        if (marked || !kill.on) return;
        marked = true;
        clips()?.mark?.("Eaten by the Drifthound", 2.5, { kind: "kill", air: kill.t, stats: kill.ran ? `Lasted ${clock(runs.elapsed)}` : "" });
    }
    const aside = new Vector3(), sweep = terrain.update;
    terrain.update = (cam, at, dt) =>
        sweep.call(terrain, cam, film.on && film.t >= 0 ? kill.aside.call(film, aside) : kill.on ? kill.aside(aside) : at, dt);
    hound.onStep = (i, p) => {
        if (kill.gore && kill.stain > 0.15 && field.covers(p.x, p.z)) field.splat(p.x, p.z, i < 2 ? 0.13 : 0.1, 0.22 * kill.stain, 0, 1.2, 0.8);
    };

    function hips(p) {
        const { skin, bind } = game.figure.figure, [x, y, z] = [bind[12], bind[13], bind[14]];
        [p.x, p.y, p.z].forEach((v, r) => { skin[12 + r] = v - (skin[r] * x + skin[4 + r] * y + skin[8 + r] * z); });
    }

    /** Clear snow near (x, z): nudged sideways off any trunk or tower. */
    function clear(x, z) {
        for (const off of [0, 3, -3, 6, -6, 10, -10]) {
            let free = true;
            for (const o of hound.obstacles) o.forEachSolidNear(x + off - 3, z - 3, x + off + 3, z + 12, () => { free = false; });
            if (free) return x + off;
        }
        return x;
    }

    /** The scene is over. The rider starts again, whole: `along` m down the hill from it. */
    function over(along) {
        const mine = ch.captor === kill.captor, { fx, fz, dx, dz, side } = kill;
        // The rider is about to be elsewhere: a clip still running out is cut here.
        if (marked) clips()?._commit?.();
        kill.tape = drops.tape = field.tape = null;
        kill.end();
        game.timeScale = 1;
        // Launched meanwhile by a restart, a replay or a mode: that is where they are.
        if (!mine) return;
        const f = Math.atan2(dx, dz), out = along < 0 ? 5 : 0;
        const x = fx + dx * along + dz * side * out, z = fz + dz * along - dx * side * out;
        game.placeRider(clear(x, z), z, { facing: f, speed: 9 });
    }

    /** Hunts by the clock: `k` is how much of the stretch is gone. */
    const chase = {
        back: 50, escape: 0, lead: 1e9, points: 0, note: "The Drifthound is coming. Outlast the clock.",
        pace: (gap) => {
            const n = Math.min(LAST, runs.seconds * LAST_SHARE), k = 1 - runs.left / n;
            return lerp(PACE0, PACE1, k) + Math.max(0, Math.min(0.35, (gap - lerp(GAP0, GAP1, k)) / 45));
        },
    };
    const waves = {
        back: 48, escape: HUNT_T, lead: 95, points: 0, note: "",
        pace: (gap) => HUNT_PACE + HUNT_FASTER * (wave - 1) + Math.max(0, Math.min(0.25, (gap - 45) / 60)),
    };

    function direct(dt) {
        const hunting = runs.state === "run" && !kill.on;
        hound.roams = runs.state === "free";
        if (runs.stats !== stats) {
            // A new run starts with nothing behind the rider.
            stats = runs.stats;
            came = survived = false;
            if (hound.state === "chase" || hound.state === "rising") hound.leave();
        }
        if (hunting && runs.mode.id === "hunt") {
            if (hound.state === "away" && (wait -= dt) <= 0) {
                wave++;
                wait = Math.max(WAIT_MIN, WAIT - WAIT_LESS * wave);
                waves.note = wave === 1 ? "The Drifthound is coming. Tuck to outrun it." : "It is back, and faster.";
                hound.surface(waves);
            }
        } else if (hunting && runs.mode.hound && hound.mode !== "off" && !came && runs.left <= Math.min(LAST, runs.seconds * LAST_SHARE)) {
            came = true;
            if (hound.state === "away" || hound.state === "leaving") hound.surface(chase);
        }
        const chasing = hound.state === "chase" || hound.state === "rising";
        if (runs.state === "ending" && last === "run" && came && chasing) {
            survived = true;
            hound.leave();
        }
        // The run ended or was left some other way.
        if (runs.state === "free" && last !== "free" && chasing) hound.leave();
        last = runs.state;
    }

    return {
        materials: [gore, drops.material],
        kill, field, remains, drops, film, setBlood,

        replay: {
            save(old) {
                // The world stands still: this is the live scene, to come back to.
                if (clips()?.playing) return { live: true };
                const tape = kill.on ? kill.tape : null;
                if (tape && !(tape.zero === tape.zero)) {
                    tape.zero = clips().recorder.time - tape.t;
                    kept.tape = tape;
                }
                kept = old && !old.live ? old : { tape: null };
                kept.tape = tape;
                return kept;
            },
            load(state) {
                if (state.live) film.close(kill);
                else film.load(state, clips()?.playback?.t ?? 0, real);
            },
        },
        /** For tests: where the hunts are. */
        get wave() { return wave; },

        async warmUp() {
            await field.warmUp();
            await film.field.warmUp();
            field.show();
            await drops.warmUp();
            const m = remains.parts.chest.mesh;
            m.setEnabled(true);
            await whenReady(gore, "remains", [m, false]);
            m.setEnabled(false);
        },

        idle(dt) {
            real = dt;
            if (dark > 0 && !closing) {
                dark = Math.max(0, dark - dt * 1.6);
                fade.style.opacity = String(dark);
            }
        },

        pre(dt) {
            // A replay has the screen, and the world waits.
            if (clips()?.playing) return;
            if (kill.on) {
                const card = game.results.isOpen;
                // Taken by something else, started over, or left through the menu.
                const lost = ch.captor !== kill.captor || (!closing && (runs.stats !== stats || (kill.ran && runs.state === "free")));
                if (lost || (closing && kill.ran && !card)) {
                    over(kill.ran ? -14 : 45);
                    closing = false;
                }
            }
            if (!kill.on) direct(dt);
            // Only during the scene: other features slow the world too (over() puts it back).
            if (kill.on) game.timeScale = kill.pace;
            if (!kill.on && field.open_ && Math.hypot(ch.position.x - field.center.x, ch.position.z - field.center.y) > FAR) {
                field.close();
                drops.clear();
                remains.hide();
            }
        },

        step(dt) {
            if (!kill.on || dt <= 0) return;
            kill.tick(dt);
            if (kill.t >= MARK) mark();
            if (closing) {
                // Free riding: to black, and on down the hill.
                if (!kill.ran && kill.t > kill.fadeAt) {
                    dark = Math.min(1, dark + real * 2.2);
                    fade.style.opacity = String(dark);
                    if (dark >= 1) { over(45); closing = false; }
                }
                return;
            }
            if (kill.done || (input.jumpPressed && kill.real > 1.4)) {
                closing = true;
                kill.fadeAt = kill.done ? kill.t + 0.6 : 0;
                if (kill.ran) mark();
                if (kill.ran) runs.finish("Eaten by the Drifthound");
            }
        },

        score(dt) {
            // The clock stops at the catch.
            if (kill.on && runs.state !== "free") {
                if (Number.isFinite(runs.left)) runs.left += dt;
                runs.elapsed -= dt;
                if (runs.state === "ending") runs._grace += dt;
            }
            if (survived) {
                survived = false;
                tricks.award("Outlasted the Drifthound", SURVIVE_POINTS);
            }
        },

        camera() {
            const held = clips()?.playing;
            if (!held) card = game.results.isOpen;
            kill.camera(held || game.menu?.isOpen ? 0 : real, card);
        },

        draw(dt) {
            if (film.on) return;
            const idle = game.menu?.isOpen || clips()?.playing;
            // The world stands still behind the results; the scene does not.
            const step = dt > 0 ? dt : kill.on && card && !idle ? real * kill.pace : 0;
            if (kill.on && dt === 0 && step > 0) kill.tick(step);
            if (kill.on) {
                ch.weapon = 0;
                remains.syncBoard();
                // The hidden figure's hips follow the scene: film cameras aim at them.
                if (dt > 0) hips(kill.focus);
            } else if (remains.shown) remains.step(step);
            remains.sync();
            drops.update(step, rig.camera.position);
            if (!idle) field.update(real);
            const wet = kill.gore ? kill.stain : 0;
            hound.material.setFloat("stain", wet);
            gore.setFloat("stain", 0.35 + 0.45 * wet);
            if (hound.active) pushShadows(hound.material, shadows);
            if (remains.shown) pushShadows(gore, shadows);
        },
    };
}

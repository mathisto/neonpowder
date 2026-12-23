/**
 * Machines on the mountain: snowcats, gondolas and a helicopter to grind, and
 * chairlift chairs to hang from. See docs/features/machines.md.
 *
 * Other features read `game.features.by.machines`: `on` (what the rider is on),
 * `cats`, `cabins` and `helicopter` (where the live machines are), `eachOver`
 * (what can be cleared) and `forEachSolidNear` (what to steer around).
 */

import "./machines.css";
import { input } from "../../core/input.js";
import { bindingLabel, getLastDevice } from "../../core/bindings.js";
import { Kit, CABIN, ROTOR } from "./meshes.js";
import { Cats } from "./cats.js";
import { Gondolas } from "./gondola.js";
import { Heli } from "./heli.js";
import { Hang } from "./hang.js";
import { MachineLights } from "./lights.js";
import { MachineSound } from "./sound.js";
import { Replay } from "./replay.js";

/** Hanging hints are shown for this many catches. */
const HINTS = 3;

/** @param {*} game */
export function create(game) {
    const { character, rig, hud, npcs, hound, lifts, overs } = game;
    const kit = new Kit(game);
    const cats = new Cats(game);
    const gondolas = new Gondolas(game, kit);
    const heli = new Heli(game, gondolas);
    const hang = new Hang(game);
    const lights = new MachineLights(game);
    const sound = new MachineSound(game.sfx);
    const film = new Replay(game, { kit, cats, gondolas, heli, lights });
    const was = { x: 0, y: 0, z: 0 };
    /** The camera's step away from the helicopter, eased. */
    const aside = { x: 0, back: 0 };

    const el = (cls, parent) => {
        const d = document.createElement("div");
        d.className = cls;
        parent.append(d);
        return d;
    };
    const heliEl = el("mach-heli", hud.region("top"));
    const gripEl = el("mach-grip", hud.region("bottom"));
    const row = el("mach-grip-row", gripEl);
    const gripName = document.createElement("span"), gripWarn = document.createElement("b");
    gripName.textContent = "Grip";
    row.append(gripName, gripWarn);
    const bar = document.createElement("i");
    el("hud-meter", gripEl).append(bar);
    const keys = el("mach-grip-keys", gripEl);
    let shown = "", warned = "", keyed = "", width = -1;

    const self = {
        kit, sound, hang, film,
        replay: {
            save: (old) => film.save(old),
            load: (state) => {
                film.load(state);
                if (film.on) hear(film.shown.cats, film.shown.heli, game.features.by.clips.stage === "film");
            },
        },
        catList: cats, gondolas, heli,
        materials: kit.materials,

        /** What the rider is on: { kind, name, machine } or null. Kinds: "snowcat", "cabin", "cable", "helicopter", "chair". */
        get on() {
            if (hang.on) return { kind: "chair", name: "chairlift chair", machine: hang.chair };
            const r = character.rail;
            if (!r) return null;
            if (r.machine === heli) return { kind: "helicopter", name: "helicopter", machine: heli };
            if (r.styleTag === "Snowcat") return { kind: "snowcat", name: "snowcat", machine: r.machine };
            if (r.styleTag === "Gondola") return { kind: "cabin", name: "gondola cabin", machine: r.machine };
            if (r.styleTag === "Gondola Cable") return { kind: "cable", name: "gondola cable", machine: r.lift };
            return null;
        },
        /** Snowcats near the rider: { key, x, y, z, yaw }. */
        get cats() { return cats.list.filter((c) => c.ready); },
        /** Gondola cabins near the rider: { key, x, y, z } (y is the roof). */
        get cabins() {
            return gondolas.cabins.map((c) => ({ key: c.key, x: c.body.m[12], y: c.body.m[13] + CABIN.deck, z: c.body.m[14] }));
        },
        /** The helicopter while it is here: { x, y, z, state }, or null. */
        get helicopter() { return heli.here ? { ...heli.p, state: heli.state } : null; },

        async warmUp() {
            await kit.warmUp();
            await lights.warmUp();
        },

        pre(dt) {
            // Held for a replay: the ground read here may be the replay's.
            if (film.held) return film.rest();
            film._moved = false;
            const p = character.position;
            was.x = p.x; was.y = p.y; was.z = p.z;
            cats.pre(dt, p);
            gondolas.pre(dt, p);
            const there = heli.here;
            heli.pre(dt);
            if (heli.here && !there) {
                hud.card("gap", "Helicopter", "", heli.kicker ? "Take the kicker it waits at and land on a skid" : "It flies low beside you: jump to a skid");
                hud.logLine("Helicopter overhead", "", "rank");
            }
            hang.pre(dt);
        },

        step(dt) {
            if (film.held) return;
            const r = character.rail;
            if (r && r.settle && dt > 0) r.settle(dt);
            for (const c of gondolas.cabins) c.ridden = r === c.rail;
            if (dt > 0 && !character.captor && !r) {
                cats.collide(character, rig);
                gondolas.collide(character, rig);
                heli.collide(character, rig, was);
            }
            hang.step(dt);
        },

        score() { if (!film.held) hang.score(); },
        camera(dt) {
            hang.camera();
            // On a skid, step back and out from the fuselage.
            const s = character.rail?.machine === heli ? character.rail.side : 0;
            aside.x += (s * 2.4 - aside.x) * (1 - Math.exp(-3 * dt));
            aside.back += ((s ? 1 : 0) - aside.back) * (1 - Math.exp(-3 * dt));
            if (aside.back < 1e-3) return;
            const c = rig.camera.position, k = aside.back;
            c.x += rig.right.x * aside.x - rig.forward.x * 3.2 * k;
            c.z += rig.right.z * aside.x - rig.forward.z * 3.2 * k;
            c.y += 0.9 * k;
        },

        draw(dt) {
            if (film.on) return; // `replay.load` draws, once the clip has set the scene
            kit.begin(rig.camera);
            cats.draw(dt, kit, rig.camera.position);
            gondolas.draw(kit);
            heli.draw(dt, kit);
            kit.end();
            lights.draw(dt, cats, heli);
            hear(cats, heli, true);
            readouts();
        },

        /** Machines a rider in the air near (x, z) may be clearing: cb(id, what, x, z, reach, top). */
        eachOver(x, z, cb) {
            for (const c of cats.list) {
                if (c.ready && Math.abs(c.x - x) < 14 && Math.abs(c.z - z) < 14) cb("m" + c.key, "snowcat", c.x, c.z, 3.4, c.y + 2.6);
            }
            for (const c of gondolas.cabins) {
                const m = c.body.m;
                if (Math.abs(m[12] - x) < 12 && Math.abs(m[14] - z) < 12) cb("m" + c.key, "gondola cabin", m[12], m[14], 2.6, m[13] + 0.1);
            }
            if (heli.here && heli.state !== "carry") cb("heli", "helicopter", heli.p.x, heli.p.z, 4, heli.p.y + ROTOR.y);
        },

        forEachSolidNear(x0, z0, x1, z1, cb) {
            cats.forEachSolidNear(x0, z0, x1, z1, cb);
            gondolas.forEachSolidNear(x0, z0, x1, z1, cb);
        },
    };

    /** Loudness, side and pitch of a source `reach` meters loud, moving at (vx, vz). */
    const ear = { level: 0, pan: 0, pitch: 1 };
    function listen(x, y, z, vx, vz, reach) {
        const c = rig.camera.position, yaw = rig.camera.rotation.y, dx = x - c.x, dy = y - c.y, dz = z - c.z;
        const d = Math.hypot(dx, dy, dz) || 1;
        const k = Math.max(0, 1 - d / reach);
        ear.level = k * k;
        ear.pan = Math.max(-0.9, Math.min(0.9, (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / Math.max(d, 6)));
        const closing = ((character.velocity.x - vx) * dx + (character.velocity.z - vz) * dz) / d;
        ear.pitch = Math.max(0.85, Math.min(1.18, 1 + closing / 240));
        return d;
    }

    function hear(cats, heli, loud) {
        let best = null, near = 90;
        for (const c of cats.list) {
            const d = c.ready ? Math.hypot(c.x - character.position.x, c.z - character.position.z) : Infinity;
            if (d < near) { near = d; best = c; }
        }
        if (best && loud) listen(best.x, best.y + 1, best.z, 0, 0, 90); else ear.level = 0;
        sound.diesel(ear.level, ear.pan, ear.pitch);
        if (heli.here && loud) listen(heli.p.x, heli.p.y, heli.p.z, heli.v.x, heli.v.z, 210); else ear.level = 0;
        sound.rotor(ear.level, ear.pan, ear.pitch);
    }

    function readouts() {
        const p = character.position;
        let text = "";
        if (heli.here && heli.state !== "leave" && heli.state !== "carry" && heli.state !== "catch") {
            const at = heli.kicker && heli.state !== "low" ? heli.kicker : heli.p;
            const dx = at.x - p.x, dz = at.z - p.z, d = Math.round(Math.hypot(dx, dz) / 10) * 10;
            const side = Math.abs(dx) < 8 ? "" : dx > 0 ? ", right" : ", left";
            text = heli.state === "low" ? "Helicopter beside you" : dz > 0 ? `Helicopter ${d} m ahead${side}` : "";
        }
        if (text !== shown) heliEl.textContent = shown = text;

        gripEl.classList.toggle("on", hang.on);
        if (!hang.on) return;
        const w = Math.round(hang.grip * 100);
        if (w !== width) {
            width = w;
            bar.style.width = Math.max(0, w) + "%";
            bar.dataset.level = w < 25 ? "low" : w < 55 ? "mid" : "";
        }
        const warn = hang.nearTop ? "Top station" : w < 25 ? "Slipping" : "";
        if (warn !== warned) gripWarn.textContent = warned = warn;
        const label = id => bindingLabel(id, { scheme: input.scheme });
        const swing = getLastDevice() === "gamepad" ? "Stick" : `${label("flipForward")} and ${label("flipBack")}`;
        const say = hang.caught > HINTS ? "" : `${swing} to swing, ${label("jump")} to let go`;
        if (say !== keyed) keys.textContent = keyed = say;
    }

    character.railSources = character.railSources || [];
    character.railSources.push(cats, gondolas, heli);
    lifts.rampSources.push(gondolas);
    npcs.obstacles.push(self);
    hound?.obstacles?.push(self);
    overs.world.machines = self;
    return self;
}

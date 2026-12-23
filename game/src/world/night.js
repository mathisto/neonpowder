/**
 * Night riding: moonlight, floodlight pylons, lit snowfall.
 *
 * Pylons stand on a deterministic grid down the endless slope, like the park,
 * so the same stretch of mountain always has the same towers. Real night runs
 * light the snow from poles about 9 m tall roughly 45 m apart (see
 * docs/research/08-park-visibility-and-night.md); ours are 10 to 13 m on a
 * 56 by 70 m grid, jittered so they do not read as a fence.
 *
 * Every lamp is a downward floodlight in the shared light pool (eight slots,
 * the nearest eight to a point ahead of the rider), so it lights the snow, the
 * rider, the board, the rails, the wake and the airborne spray through the
 * same code. A lamp fades out as it nears the cut-off, so a pool of light
 * never pops off when the set changes.
 *
 * What makes a lit run read at night is the snow in the air, so falling snow is
 * emitted only inside the lit cones: outside a beam it would be invisible
 * anyway. Each lamp also gets an additive glow at its head (for the bloom to
 * spread) and a faint beam cone.
 *
 * A kicker or rail gets a spotlight: a shorter tower 14 m before the
 * feature and off to one side, aimed at the lip, so the features read from
 * far up the hill at night. Spots share the pool with the pylon lamps; the
 * shader tells them apart by the length of their aim (see `spellRadiance`).
 */

import { BASIN, FORKS, FINISH, branch } from "../core/course.js";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Color3, Vector3 } from "@babylonjs/core/Maths/math";

import { S } from "../core/settings.js";
import { SpellLights, MAX_SPELL_LIGHTS } from "../spells/spellLights.js";
import { hash, CELL_X, CELL_Z } from "../terrain/park.js";
import { PlacementWindow } from "./placementWindow.js";
import { countEvent } from "../core/perf.js";
import { coursesIn } from "./slalom.js";
import { reservedAt } from "./reserve.js";
import { Kit, ParkMesh, parkware } from "../render/parkware/parkware.js";
import { towerKit } from "../render/parkware/towers.js";

const PX = 56;
const PZ = 70;
/** Light reach, metres: the windowed falloff is exactly zero here. */
const REACH = 30;
/** Lamp color, linear: a neutral-warm white LED, about 4500 K. */
const LAMP = [1.0, 0.89, 0.76];
/** Half-angle of the visible beam cone, radians. Matches `spellCone`. */
const BEAM = 0.86;
/** Snowfall: flakes per second per lit lamp, at full intensity. */
const FLAKES = 150;
/** Ramp spotlights: reach, visible beam half-angle, set-back, side offset, height. */
const SPOT_REACH = 42;
const SPOT_BEAM = 0.5;
const SPOT_BACK = 14;
const SPOT_SIDE = 6.5;
const SPOT_H = 7.5;
/** Towers nearer than this have their bolts, cables and lens cells, m. */
const NEAR_TOWER = 34;
/** And beyond this they are a mast, a pad and a lamp, m. */
const FAR_TOWER = 110;

const NIGHT = {
    sunIntensity: 0.32,
    sunElevation: 34,
    sunTempWarm: 0,
    // Between the day's and the eye's: moonlit snow stays well under middle gray.
    exposure: 0.195,
    // The day's contrast would sink everything but the snow into black.
    contrast: 1.18,
    showLightShafts: false,
};
const STORE = "corduroy.night.v1";

const _right = new Vector3();
const _up = new Vector3();

// Each side has its own rhythm. Follow the outside bank of the fork,
// leaving both landings and the traverse between them clear.
function basinLamp(ci, cj) {
    if (ci < -2 || ci > 1 || cj < -1 || cj > Math.floor(FINISH / PZ)) return null;
    const side = ci < 0 ? -1 : 1;
    const z = cj * PZ + (side < 0 ? 18 : 53) + (hash(side, cj, 63) - 0.5) * 9;
    if (z < -23 || z > FINISH) return null;
    const bank = (at) => branch(FORKS[side < 0 ? 0 : 1], at);
    const x = bank(z) + side * (23 + 1.4 * hash(side, cj, 62));
    if (Math.floor(x / PX) !== ci) return null;
    const tz = z + 11;
    return {
        key: "basin:" + side + "," + cj, x, z, h: 11 + 1.5 * hash(side, cj, 64),
        spot: true, tx: bank(tz) + side * 2, tz, tH: 0.25, spread: 1.55, power: 2.5,
    };
}

/** The pylon in grid cell (ci, cj), or null. */
export function pylonAt(ci, cj, park) {
    if (BASIN) return basinLamp(ci, cj);
    if (hash(ci, cj, 61) < 0.12) return null;
    const x = (ci + 0.15 + 0.7 * hash(ci, cj, 62)) * PX;
    const z = (cj + 0.1 + 0.8 * hash(ci, cj, 63)) * PZ;
    if (Math.abs(x) < 8 && Math.abs(z) < 30) return null; // keep the start clear
    if (reservedAt(x, z, 4)) return null; // a landmark brings its own lights
    // Never in a feature's run-in, lead-in paint or landing: measured in the
    // feature's own frame (u down its line, v across).
    for (const k of park.featuresIn(x - 12, z - 60, x + 12, z + 60)) {
        const dx = x - k.x, dz = z - k.z;
        const sy = Math.sin(k.yaw), cy = Math.cos(k.yaw);
        const u = dx * sy + dz * cy, v = dx * cy - dz * sy;
        const far = k.L + (k.rail ? k.railLen : 0) + 22;
        if (u > -50 && u < far && Math.abs(v) < k.W * 0.5 + 6) return null;
    }
    if (coursesIn(x - 6, z - 6, x + 6, z + 6).length) return null;
    return { key: ci + "," + cj, x, z, h: 10 + 3 * hash(ci, cj, 64) };
}

/**
 * The ramp spotlight tower for a park feature: where it stands and where it
 * aims. Exported so the lifts can keep their lines clear of these towers.
 */
export function spotFor(k) {
    const sy = Math.sin(k.yaw), cy = Math.cos(k.yaw);
    const side = hash(k.ci, k.cj, 66) < 0.5 ? -1 : 1;
    if (k.pipe) {
        // Preserve the original mast. Its old 36 m throw plus the cross-slope
        // offset and elevation put the aim beyond the lamp's 42 m cutoff.
        return pipeLight(k, 1, side, k.W * 0.5 + SPOT_SIDE, k.L * 0.3);
    }
    // A park line has one tower per pair of features, beside the first of the
    // pair: both report the same spot, and the shared key keeps it single.
    const f = k.lead || k;
    const u = -SPOT_BACK, v = side * (f.W * 0.5 + SPOT_SIDE);
    const x = f.x + u * sy + v * cy, z = f.z + u * cy - v * sy;
    // Aim: the lip, or a third of the way along a rail.
    const ua = f.rail ? f.L + f.railLen * 0.35 : f.L;
    const tx = f.x + ua * sy, tz = f.z + ua * cy;
    const key = "s" + k.ci + "," + k.cj + (k.lead ? "," + f.n : "");
    return { key, spot: true, x, z, h: SPOT_H, tx, tz, tH: f.rail ? 0.6 : f.H * 0.7 };
}

// Aim obliquely across the floor, leaving a strip of shade under the near
// lip. Alternate banks so that each wall gets light on the next traverse.
function pipeLight(k, i, side, offset, u) {
    return {
        key: "s" + k.ci + "," + k.cj + (i === 1 ? "" : ",deck" + i),
        x: k.x + side * offset, z: k.z + u, h: 10.5,
        spot: true, tx: k.x - side * 1.5, tz: k.z + u + 11, tH: 0.5,
        spread: 1.55, power: i === 1 ? 2.2 : 1.6,
    };
}

// New poles stay in the feature's own cell column, clear of the 56 m
// lift corridors (5.2 m clearance plus up to 1.5 m of cable-line jitter).
function clearBank(k, x) {
    return Math.abs(x - (k.ci + 0.5) * CELL_X) <= CELL_X * 0.5 - 1.5 &&
        Math.abs(x - Math.round(x / PX) * PX) >= 6.8;
}

/** The extra lamps are generated only at a park window change. */
export function fillLights(k) {
    if (k.pipe) {
        const out = [];
        const base = hash(k.ci, k.cj, 66) < 0.5 ? -1 : 1;
        for (const i of [0, 2, 3]) {
            const offset = k.W * 0.5 + 1.2 + 0.8 * hash(k.ci, k.cj, 840 + i);
            const preferred = i === 3 ? base : -base;
            const side = clearBank(k, k.x + preferred * offset) ? preferred : -preferred;
            const u = k.L * (0.05 + i * 0.25) + (hash(k.ci, k.cj, 850 + i) - 0.5) * 4;
            out.push(pipeLight(k, i, side, offset, u));
        }
        return out;
    }
    // The second takeoff can be 62 m past the first. Keep the landing
    // clear by sitting beside its own approach, never on a runout.
    if (!k.lead || k.runout || k.n % 2 !== 1) return [];
    const sy = Math.sin(k.yaw), cy = Math.cos(k.yaw);
    const aim = k.L + (k.rail ? 0.3 * k.railLen : 0);
    const side = hash(k.ci, k.cj, 66) < 0.5 ? 1 : -1;
    const back = k.rail ? 10 : 16;
    for (const v of [side * 10, -side * 10, side * 8, -side * 8]) {
        const x = k.x - back * sy + v * cy, z = k.z - back * cy - v * sy;
        if (!clearBank(k, x)) continue;
        return [{
            key: "fill" + k.id, x, z, h: 9.5, spot: true, spread: 1.65, power: k.rail ? 1 : 1.45,
            tx: k.x + aim * sy, tz: k.z + aim * cy, tH: k.rail ? 0.6 : k.H * 0.7,
        }];
    }
    return [];
}

export class Night {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../terrain/terrain.js").Terrain} terrain
     * @param {import("../vfx/particles.js").SprayField} spray
     */
    constructor(scene, sky, terrain, spray) {
        this.scene = scene;
        this.sky = sky;
        this.terrain = terrain;
        this.park = terrain.heightfield.park;
        this.spray = spray;
        this.lights = new SpellLights();
        /** Lights features add, day and night, before the lamps: fn(lights) each frame. */
        this.extraLights = [];
        /** Materials that read the light pool. */
        this.consumers = [];
        /** Materials that glow like LED strips at night (the rails). */
        this.glowMats = [];
        /** 0 by day, 1 at night; eased so the switch is a fade. */
        this.amount = 0;
        this.enabled = false;
        /** Nearby pylons by key, with ground height and lamp position. */
        this.pylons = new Map();
        /** Light towers from elsewhere (features/landmarks): { key, x, z, h }. */
        this.extra = [];
        this._pylonWindow = new PlacementWindow();
        this._spotBounds = [NaN, NaN, NaN, NaN];
        this._spots = [];
        this._keep = new Set();
        this._towerKits = [];
        this._nearest = Array.from({ length: MAX_SPELL_LIGHTS + 1 }, () => ({ d: 0, p: null }));
        this._dirty = true;
        /** A set of lamps (as in `spotFor`) to stand instead of the mountain's, or null: a lit stage. */
        this.only = null;
        this._day = null;
        // Daylight sun radiance, captured before any night switch: the lamps
        // are sized against it so they hold up whatever the sun slider says.
        const sr = sky.sunRadiance;
        this._daySun = Math.max(sr.r, sr.g, sr.b) || 20;
        this._flakeDebt = new Float32Array(MAX_SPELL_LIGHTS);

        this.poles = null; // made by `attach`, once there are shadows and a depth pass to put it in

        this.fx = new Mesh("floodFx", scene);
        this.fx.renderingGroupId = 2;
        this.fx.alwaysSelectAsActiveMesh = true;
        this.fx.doNotSyncBoundingInfo = true;
        const fm = new ShaderMaterial(
            "floodFx", scene, { vertex: "floodFx", fragment: "floodFx" },
            {
                attributes: ["position", "normal", "uv"],
                uniforms: [
                    "viewProjection", "camRight", "camUp", "cameraPos",
                    "lampColor", "glowStrength", "beamStrength",
                ],
                shaderLanguage: ShaderLanguage.WGSL,
                needAlphaBlending: true,
            }
        );
        fm.backFaceCulling = false;
        fm.disableDepthWrite = true;
        fm.alphaMode = Constants.ALPHA_ADD;
        fm.needAlphaBlending = () => true;
        fm.setColor3("lampColor", new Color3(LAMP[0], LAMP[1], LAMP[2]));
        this.fxMat = fm;
        this.fx.material = fm;

        this._apply(this.fx, { pos: [], nrm: [], uv: [], idx: [] });
        this.fx.isVisible = false;

        let saved = false;
        try { saved = localStorage.getItem(STORE) === "1"; } catch { /* storage blocked */ }
        if (saved) this.setEnabled(true, true);
    }

    /** @param {...ShaderMaterial} mats */
    addConsumers(...mats) {
        for (const m of mats) if (m) this.consumers.push(m);
    }

    /**
     * Switch night riding. Swaps the sun for moonlight through the settings,
     * so the sky, the fog and the ambient all follow from one solve.
     */
    setEnabled(on, instant = false) {
        if (on === this.enabled) return;
        this.enabled = on;
        if (on) {
            this._day = {};
            for (const k in NIGHT) {
                this._day[k] = S[k];
                S[k] = NIGHT[k];
            }
        } else if (this._day) {
            for (const k in this._day) S[k] = this._day[k];
            this._day = null;
        }
        this.sky._dirty = true;
        if (instant) this.amount = on ? 1 : 0;
        try { localStorage.setItem(STORE, on ? "1" : "0"); } catch { /* storage blocked */ }
    }

    /**
     * @param {number} dt
     * @param {import("@babylonjs/core/Cameras/camera").Camera} camera
     * @param {Vector3} rider
     * @param {boolean} toggle
     */
    update(dt, camera, rider, toggle) {
        if (toggle) this.setEnabled(!this.enabled);
        const target = this.enabled ? 1 : 0;
        this.amount += Math.sign(target - this.amount) * Math.min(Math.abs(target - this.amount), dt * 1.5);

        this.lights.begin();
        for (const add of this.extraLights) add(this.lights);
        const on = this.amount > 0.001;
        if (this.poles) this.poles.mesh.isVisible = on;
        this.fx.isVisible = on;
        if (on) {
            this._place(rider);
            this._light(dt, camera, rider);
        }

        for (const m of this.consumers) this.lights.apply(m);
        // Rails light up as LED strips, scaled like the lamps against the day sun.
        for (const m of this.glowMats) m.setFloat("glow", this._daySun * 0.05 * this.amount * (this.only ? 0.1 : 1));

        if (on) this.poles?.push(camera.position);

        const v = camera.getViewMatrix();
        _right.set(v.m[0], v.m[4], v.m[8]);
        _up.set(v.m[1], v.m[5], v.m[9]);
        const fm = this.fxMat;
        fm.setVector3("camRight", _right);
        fm.setVector3("camUp", _up);
        fm.setVector3("cameraPos", camera.position);
        // Scaled against the daylight sun, so the lamps hold up at any exposure.
        fm.setFloat("glowStrength", this._daySun * 2.2 * this.amount);
        fm.setFloat("beamStrength", this._daySun * 0.014 * this.amount);
    }

    /** The spotlight for one park feature: a tower before it, aimed at its lip. */
    _spotFor(k) {
        return spotFor(k);
    }

    /** Keep pylons built for the stretch around the rider. */
    _place(rider) {
        if (this.only) {
            if (this.only.every((p) => this.pylons.get(p.key) === p) && this.pylons.size === this.only.length) return;
            this.pylons.clear();
            for (const p of this.only) {
                this._ground(p);
                this.pylons.set(p.key, p);
            }
            this._rebuild();
            return;
        }
        const ci0 = Math.floor((rider.x - 160) / PX), ci1 = Math.floor((rider.x + 160) / PX);
        const cj0 = Math.floor((rider.z - 90) / PZ), cj1 = Math.floor((rider.z + 260) / PZ);
        const keep = this._keep;
        keep.clear();
        const hf = this.terrain.heightfield;
        if (this._pylonWindow.update(ci0, cj0, ci1, cj1, this.park, (ci, cj) => pylonAt(ci, cj, this.park))) countEvent("night pylon cell transitions");
        for (const p of this._pylonWindow.cells.values()) {
            if (!p || !hf.covers(p.x, p.z)) continue;
            keep.add(p.key);
            if (!this.pylons.has(p.key)) {
                this._ground(p);
                this.pylons.set(p.key, p);
                this._dirty = true;
            }
        }
        // featuresIn enumerates complete park cells, including one cell of
        // padding. Cache that exact rectangle, not a rounded rider position:
        // crossing either edge must still reveal precisely the same features.
        const sx0 = Math.floor((rider.x - 160) / CELL_X), sz0 = Math.floor((rider.z - 90) / CELL_Z);
        const sx1 = Math.floor((rider.x + 160) / CELL_X), sz1 = Math.floor((rider.z + 260) / CELL_Z), sb = this._spotBounds;
        if (sb[0] !== sx0 || sb[1] !== sz0 || sb[2] !== sx1 || sb[3] !== sz1 || this._spotSource !== this.park.featuresIn || this._spotPark !== this.park) {
            this._spots = [];
            for (const k of this.park.featuresIn(rider.x - 160, rider.z - 90, rider.x + 160, rider.z + 260)) {
                this._spots.push(this._spotFor(k));
                if (k.pipe || k.lead) this._spots.push(...fillLights(k));
            }
            sb[0] = sx0; sb[1] = sz0; sb[2] = sx1; sb[3] = sz1;
            this._spotSource = this.park.featuresIn;
            this._spotPark = this.park;
            countEvent("night spot cell transitions");
        }
        for (const p of this._spots) {
            if (!hf.covers(p.x, p.z) || !hf.covers(p.tx, p.tz)) continue;
            keep.add(p.key);
            if (!this.pylons.has(p.key)) {
                this._ground(p);
                this.pylons.set(p.key, p);
                this._dirty = true;
            }
        }
        // Light towers the landmarks bring with them.
        for (const p of this.extra) {
            if (p.z < rider.z - 90 || p.z > rider.z + 420 || !hf.covers(p.x, p.z)) continue;
            keep.add(p.key);
            if (this.pylons.has(p.key)) continue;
            this._ground(p);
            this.pylons.set(p.key, p);
            this._dirty = true;
        }
        for (const k of this.pylons.keys()) {
            if (!keep.has(k)) {
                this.pylons.delete(k);
                this._dirty = true;
            }
        }
        // Heights come from the CPU mirror; re-read them when it moves.
        if (hf.cpuVersion !== this._cpuVersion) {
            this._cpuVersion = hf.cpuVersion;
            for (const p of this.pylons.values()) this._ground(p);
            this._dirty = true;
        }
        // Towers get their detail as they come near.
        for (const p of this.pylons.values()) {
            const d = Math.hypot(p.x - rider.x, p.z - rider.z), out = (edge, i) => d > edge + ((p.far ?? 0) > i ? 0 : 8), far = out(FAR_TOWER, 1) ? 2 : out(NEAR_TOWER, 0) ? 1 : 0;
            if (far !== p.far) { p.far = far; p.kit = null; this._towers = true; countEvent("night tower LOD transitions"); }
        }
        if (this._dirty) {
            this._dirty = false;
            this._rebuild();
        } else if (this._towers) this._raise();
    }

    /** Draw the towers, once there are shadows and a depth pass to put them in. */
    attach(game) {
        this.poles = new ParkMesh("pylons", { scene: this.scene, sky: this.sky, ...game }, {
            // About 8.3 MB, allocated before warmup rather than at LOD changes.
            // The growth counter exposes a route exceeding this reserve.
            cascades: 2, room: { v: 160000, i: 480000 },
        });
        this.poles.mesh.isVisible = false;
        this.consumers.push(this.poles.material);
        this.glowMats.push(this.poles.material);
        this._towers = true;
    }

    async warmUp() {
        this.poles.reserve();
        await this.poles.warmUp();
    }

    _raise() {
        if (!this.poles || !parkware()) return;
        this._towers = false;
        const kits = this._towerKits;
        kits.length = 0;
        for (const p of this.pylons.values()) {
            if (!p.kit) {
                const levels = (p.kits ||= []);
                if (!levels[p.far]) {
                    levels[p.far] = towerKit(new Kit(p.far ? 1200 : 5000), p, (x, z) => this.terrain.heightAt(x, z), p.far).trim();
                    countEvent("night tower kits built");
                }
                p.kit = levels[p.far];
            }
            kits.push(p.kit);
        }
        const space = this.poles._space;
        this.poles.swap(kits);
        if (space !== this.poles._space) countEvent("night tower buffer growth");
        countEvent("night tower patch batches");
    }

    /** Ground height, lamp height and aim for a pylon or a spot. */
    _ground(p) {
        const was = p.g;
        p.g = this.terrain.heightAt(p.x, p.z);
        p.ly = p.g + p.h;
        if (!(Math.abs(p.g - was) < 0.01)) { p.kit = null; p.kits = null; }
        if (p.spot) {
            const ty = this.terrain.heightAt(p.tx, p.tz) + p.tH;
            const dx = p.tx - p.x, dy = ty - p.ly, dz = p.tz - p.z;
            const l = Math.hypot(dx, dy, dz) || 1;
            p.dir = [dx / l, dy / l, dz / l];
            p.len = l * 1.15;
        } else {
            p.dir = [0, -1, 0];
            p.len = p.h * 0.95;
        }
    }

    /**
     * Light towers are solid: a rider who runs into a pole crashes. Only
     * while they stand, at night.
     * @param {import("../character/controller.js").CharacterController} ch
     */
    collide(ch, rig) {
        if (this.amount < 0.5 || ch.rail || !this.poles?.mesh.isVisible) return;
        const p = ch.position;
        for (const t of this.pylons.values()) {
            if (!t.kit) continue; // The model may still be loading.
            const dx = p.x - t.x, dz = p.z - t.z;
            const r = t.spot ? 0.1 : 0.13;
            const reach = r + 0.32;
            const d2 = dx * dx + dz * dz;
            if (d2 > reach * reach) continue;
            if (p.y > t.ly + 0.5) continue; // cleared the top
            const d = Math.sqrt(d2) || 1e-3;
            const nx = dx / d, nz = dz / d;
            // Out of the pole, then down.
            p.x = t.x + nx * reach;
            p.z = t.z + nz * reach;
            // Drifting or sliding into it slowly (getting up after a crash,
            // scraping round it) just leans on it: only a real hit crashes.
            const into = ch.velocity.x * nx + ch.velocity.z * nz;
            if (-into < 4 || ch.bail > 0) {
                if (into < 0) {
                    ch.velocity.x -= nx * into;
                    ch.velocity.z -= nz * into;
                }
                return;
            }
            ch.crash(t.spot ? "Hit a spotlight tower" : "Hit a light tower", nx, nz, rig);
            // Knocked aside and turned past it, so getting up is not a
            // second run at the same pole.
            const side = (Math.sin(ch.facing) * nz - Math.cos(ch.facing) * nx) >= 0 ? 1 : -1;
            ch.facing += side * 0.9;
            p.x = t.x + nx * (reach + 0.5);
            p.z = t.z + nz * (reach + 0.5);
            return;
        }
    }

    /** Feed the nearest lamps into the light pool, and snow into their beams. */
    _light(dt, camera, rider) {
        // Ahead of the rider, where the eye is looking.
        const v = camera.getViewMatrix().m;
        const fl = Math.hypot(v[2], v[10]) || 1;
        const cx = rider.x + (v[2] / fl) * 22, cz = rider.z + (v[10] / fl) * 22;
        const near = this._nearest;
        let count = 0;
        for (const p of this.pylons.values()) {
            // A deck or approach lamp can be behind the rider while its
            // beam is still ahead. Rank those lamps by the snow they light.
            const d = p.spread ? Math.hypot(p.tx - cx, p.tz - cz) : Math.hypot(p.x - cx, p.z - cz);
            if (d >= 140) continue;
            // Stable bounded insertion retains only the pool and one extra
            // lamp for the fade cutoff, without per-frame arrays or sorting.
            let i = Math.min(count, near.length - 1);
            if (count >= near.length && d >= near[i].d) continue;
            while (i > 0 && d < near[i - 1].d) {
                near[i].d = near[i - 1].d; near[i].p = near[i - 1].p; i--;
            }
            near[i].d = d; near[i].p = p;
            count = Math.min(count + 1, near.length);
        }
        const n = Math.min(MAX_SPELL_LIGHTS - this.lights.count, count);
        // Fade toward the first lamp left out, so a swap is never a pop.
        const cut = count > n ? near[n].d : 140;
        const I = this._daySun * 95;
        for (let i = 0; i < n; i++) {
            const { d, p } = near[i];
            const t = Math.min(1, Math.max(0, (cut - d) / Math.max(8, cut * 0.25)));
            const w = t * t * (3 - 2 * t) * this.amount;
            if (w <= 0.001) continue;
            // The aim rides in the color slot; its length picks the cone.
            const a = p.spread ?? (p.spot ? 2 : 1);
            const o = p.spot ? 0.5 : 0.4;
            this.lights.add(p.x + p.dir[0] * o, p.ly + p.dir[1] * o, p.z + p.dir[2] * o, p.spot ? SPOT_REACH : REACH,
                p.dir[0] * a, p.dir[1] * a, p.dir[2] * a, -I * w * (p.power || 1));
            this._snow(i, dt, p, w);
        }
    }

    /** Flakes inside one lamp's cone. */
    _snow(slot, dt, p, w) {
        this._flakeDebt[slot] += FLAKES * w * dt;
        const wind = 1.2 * S.windStrength;
        const wa = (S.windDirection * Math.PI) / 180;
        while (this._flakeDebt[slot] >= 1) {
            this._flakeDebt[slot] -= 1;
            // A point inside the cone: along the aim, then out across it.
            const t = 0.12 + 0.88 * Math.random();
            const half = p.spread ? 0.68 : p.spot ? SPOT_BEAM : BEAM;
            const r = Math.sqrt(Math.random()) * t * p.len * Math.tan(half) * 0.8;
            const a = Math.random() * Math.PI * 2;
            const [ex, ey, ez] = basis(p.dir);
            const ca = Math.cos(a) * r, sa = Math.sin(a) * r;
            const x = p.x + p.dir[0] * t * p.len + ex[0] * ca + ez[0] * sa;
            const y = p.ly + p.dir[1] * t * p.len + ex[1] * ca + ez[1] * sa;
            const z = p.z + p.dir[2] * t * p.len + ex[2] * ca + ez[2] * sa;
            if (y < this.terrain.heightAt(x, z) + 0.3) continue;
            this.spray.emit(
                x, y, z,
                Math.sin(wa) * wind, -0.6, Math.cos(wa) * wind,
                0.03 + 0.03 * Math.random(), 3.5 + 2.5 * Math.random(), 0, 2.5
            );
        }
    }

    _rebuild() {
        const F = { pos: [], nrm: [], uv: [], idx: [] };
        for (const p of this.pylons.values()) {
            const top = p.ly;
            if (p.spot) {
                // One lamp head turned to the feature.
                const [dx, dy, dz] = p.dir;
                sprite(F, p.x + dx * 0.45, top + dy * 0.45, p.z + dz * 0.45, 1.5);
                cone(F, p.x + dx * 0.4, top + dy * 0.4, p.z + dz * 0.4, p.len, p.spread ? 0.68 : SPOT_BEAM, p.dir);
                continue;
            }
            // A lamp on each end of a crossbar.
            for (const s of [-1, 1]) sprite(F, p.x + s * 0.85, top - 0.22, p.z, 1.3);
            cone(F, p.x, top - 0.25, p.z, p.h * 0.95, BEAM);
        }
        this._raise();
        this._apply(this.fx, F);
    }

    _apply(mesh, g) {
        let { pos, nrm, idx } = g;
        let uv = g.uv;
        if (!idx.length) {
            pos = [0, -1e4, 0, 0, -1e4, 0, 0, -1e4, 0];
            nrm = [0, 1, 0, 0, 1, 0, 0, 1, 0];
            uv = uv ? [0, 0, 0, 0, 0, 0] : undefined;
            idx = [0, 1, 2];
        }
        const vd = new VertexData();
        vd.positions = pos;
        vd.normals = nrm;
        if (uv) vd.uvs = uv;
        vd.indices = idx;
        vd.applyToMesh(mesh, true);
    }
}

/** A flat-shaded box along A-B with half-sizes hw (side) and hh (up). */
export function box(g, ax, ay, az, bx, by, bz, hw, hh) {
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l; dy /= l; dz /= l;
    // Side axis: horizontal and perpendicular to the segment, or +x when vertical.
    let sx = -dz, sz = dx;
    let sl = Math.hypot(sx, sz);
    if (sl < 1e-3) { sx = 1; sz = 0; sl = 1; }
    sx /= sl; sz /= sl;
    // Up axis: d x s.
    const ux = dy * sz, uy = dz * sx - dx * sz, uz = -dy * sx;
    const corners = [];
    for (const [px, py, pz] of [[ax, ay, az], [bx, by, bz]]) {
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            corners.push([px + sx * hw * a + ux * hh * b, py + uy * hh * b, pz + sz * hw * a + uz * hh * b]);
        }
    }
    const faces = [
        [[0, 1, 2, 3], [-dx, -dy, -dz]], [[5, 4, 7, 6], [dx, dy, dz]],
        [[1, 5, 6, 2], [sx, 0, sz]], [[4, 0, 3, 7], [-sx, 0, -sz]],
        [[3, 2, 6, 7], [ux, uy, uz]], [[4, 5, 1, 0], [-ux, -uy, -uz]],
    ];
    for (const [q, n] of faces) {
        const base = g.pos.length / 3;
        for (const c of q) {
            g.pos.push(...corners[c]);
            g.nrm.push(...n);
        }
        g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
}

/** A glow sprite: four corners at the lamp, expanded in the vertex shader. */
function sprite(g, x, y, z, s) {
    const base = g.pos.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        g.pos.push(x, y, z);
        g.nrm.push(a * s, b * s, s);
        g.uv.push(1, 0);
    }
    g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** Two unit vectors across an axis. */
function basis(d) {
    const up = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let ex = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]];
    const l = Math.hypot(...ex) || 1;
    ex = ex.map((v) => v / l);
    const ez = [d[1] * ex[2] - d[2] * ex[1], d[2] * ex[0] - d[0] * ex[2], d[0] * ex[1] - d[1] * ex[0]];
    return [ex, d, ez];
}

/** A cone from the lamp along `dir` (down by default): apex t = 0, rim t = 1. */
function cone(g, x, y, z, h, half, dir = [0, -1, 0]) {
    const N = 24;
    const r = h * Math.tan(half);
    const ca = Math.cos(half), sa = Math.sin(half);
    const [ex, , ez] = basis(dir);
    const base = g.pos.length / 3;
    for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        const c = Math.cos(a), s = Math.sin(a);
        // Radial direction, and the outward normal: radial tipped back toward
        // the lamp by the half-angle.
        const rx = ex[0] * c + ez[0] * s, ry = ex[1] * c + ez[1] * s, rz = ex[2] * c + ez[2] * s;
        const nx = rx * ca - dir[0] * sa, ny = ry * ca - dir[1] * sa, nz = rz * ca - dir[2] * sa;
        g.pos.push(x, y, z);
        g.nrm.push(nx, ny, nz);
        g.uv.push(0, 0);
        g.pos.push(x + dir[0] * h + rx * r, y + dir[1] * h + ry * r, z + dir[2] * h + rz * r);
        g.nrm.push(nx, ny, nz);
        g.uv.push(0, 1);
    }
    for (let i = 0; i < N; i++) {
        const k = base + i * 2;
        g.idx.push(k, k + 1, k + 3, k, k + 3, k + 2);
    }
}

/**
 * The Drifthound: a low, wide, four-legged snow beast that comes out of the
 * snow behind the rider and hunts them down the hill.
 *
 * Pace. It runs at PACE of the speed a straight tuck reaches on the snow the
 * rider is on (the controller's own thrust and drag, solved for the terminal
 * speed), so a clean tuck pulls away and a glide, a slow carve or a stop gets
 * caught. Measured on the run below the start (2026-12-21): a straight tuck
 * holds about 35 m/s, a glide without the tuck about 23 m/s, and the
 * Drifthound about 30 m/s. It bursts out of the snow already running at
 * RISE_PACE of the rider's speed and settles to its pace over RAMP_T.
 *
 * What slows it: it runs straight at the rider and never steers around
 * anything, so trees and lift towers stagger it, and so does a rider in its
 * path (it bowls a standing one over, and trips on one already down). The
 * rider's swings, shoves and snowballs land on it through the fight system
 * (combat.js): each hit staggers it, and enough of them (GRIT) knock it down.
 *
 * Endings. Caught (it lunges inside LUNGE_RANGE; a rider high enough in the
 * air goes over the top): the rider is knocked down and it leaves. A lead of
 * ESCAPE_GAP, or CHASE_T seconds without being caught, shakes it off for
 * ESCAPE_POINTS. Either way it sinks back into the snow and comes again after
 * a while of riding (WAIT_*).
 *
 * The body is built from the chairlifts' geometry helpers and drawn with their
 * shader (lit, fogged, shadowed), on its own copy of the material so its eyes
 * (the beacon mask, magenta) and the ice along its spine and horns (the glow
 * mask, cyan) glow by day as well as at night.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";

import { rumble } from "../core/input.js";
import { whenReady } from "../core/gpuUtil.js";
import { geo, aabb, tube, apply } from "../world/lifts.js";

// ------------------------------------------------------------------ tuning

/** Share of the rider's straight-tuck terminal speed it runs at. */
const PACE = 0.86;
/** Seconds after surfacing to come up from RAMP_FROM to PACE. */
const RAMP_T = 4;
const RAMP_FROM = 0.7;
/** It never runs slower than this, m/s (flats, uphill). */
const MIN_SPEED = 9;
const ACCEL = 8;
const DECEL = 16;
/** Turn rate, rad/s. A hard carve at the last moment can make it overshoot. */
const TURN = 2.1;
/** Surfaces this far behind the rider, m, already running at RISE_PACE of their speed. */
const SPAWN_BACK = 55;
const RISE_PACE = 0.8;
const RISE_T = 1.0;
/** Riding before the first chase, and after being caught or escaping, s. */
const WAIT_FIRST = 35;
const WAIT_CAUGHT = 60;
const WAIT_ESCAPED = 75;
/** Riding counts toward the wait only above this speed, m/s. */
const WAIT_SPEED = 6;
/** Shaken off: a lead this long, or this long a chase. */
const ESCAPE_GAP = 100;
const CHASE_T = 50;
/** No escape counts before this much of the chase, s. */
const ESCAPE_GRACE = 6;
const ESCAPE_POINTS = 1500;
const KNOCKDOWN_POINTS = 800;
/** The lunge: starts inside LUNGE_RANGE, adds LUNGE_SPEED for LUNGE_T. */
const LUNGE_RANGE = 5;
const LUNGE_SPEED = 7;
const LUNGE_T = 0.45;
const LUNGE_CD = 1.1;
/** A catch: this close on the snow, m, and not this far above it. */
const CATCH_R = 1.9;
const CATCH_DY = 1.5;
/** A missed lunge this close (the rider jumped it or carved away) scores. */
const DODGE_R = 3.2;
const DODGE_POINTS = 300;
/** Hits it takes before it goes down, in weapon damage (a shovel is 48). */
const GRIT = 110;
/** Its body against the trees, towers and riders, m. */
const BODY_R = 1.0;
/** How long each thing staggers it, s, and its speed meanwhile (share). */
const STAGGER_TREE = 1.1;
const STAGGER_BOWL = 0.45;
const STAGGER_TRIP = 1.4;
const STAGGER_DOWN = 3.0;
const STAGGER_SLOW = 0.25;

/** The straight-tuck terminal speed (controller.js: CRUISE, TUCK, SLOPE_PULL, DRAG, RIDE_MAX). */
function tuckTerminal(slope, snowDrag) {
    const thrust = 1.5 + 5.0 + slope * 26;
    const k = 0.42 * 0.7 * snowDrag * 0.02;
    return Math.min(36, Math.sqrt(Math.max(0, thrust - 0.9) / k));
}

// ---------------------------------------------------------------- the body

const FUR = [0.84, 0.86, 0.94];
const FUR_TIP = [0.95, 0.96, 1.0];
const FUR_DARK = [0.42, 0.4, 0.55];
const SKIN = [0.16, 0.1, 0.2];
const MOUTH = [0.32, 0.03, 0.12];
const TOOTH = [0.96, 0.95, 0.9];
const ICE = [0.55, 0.9, 1.0];
const EYE = [1.0, 0.15, 0.65];

/** A UV ellipsoid. */
function blob(g, cx, cy, cz, rx, ry, rz, c, a = 0, seg = 10) {
    const base = g.pos.length / 3;
    const rings = Math.max(4, seg >> 1);
    for (let i = 0; i <= rings; i++) {
        const v = (i / rings) * Math.PI, sv = Math.sin(v), cv = Math.cos(v);
        for (let j = 0; j <= seg; j++) {
            const u = (j / seg) * Math.PI * 2, su = Math.sin(u), cu = Math.cos(u);
            const nx = sv * cu, ny = cv, nz = sv * su;
            g.pos.push(cx + rx * nx, cy + ry * ny, cz + rz * nz);
            const l = Math.hypot(nx / rx, ny / ry, nz / rz) || 1;
            g.nrm.push(nx / rx / l, ny / ry / l, nz / rz / l);
            g.col.push(c[0], c[1], c[2], a);
        }
    }
    for (let i = 0; i < rings; i++) {
        for (let j = 0; j < seg; j++) {
            const p = base + i * (seg + 1) + j, q = p + seg + 1;
            g.idx.push(p, q, p + 1, p + 1, q, q + 1);
        }
    }
}

/** A deterministic random stream, so the beast looks the same every time. */
function rng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

/**
 * Shaggy fur over an ellipsoid: tapered tufts along the surface normal, swept
 * back (-z) and down, longer on the back and the neck ruff.
 */
function fur(g, cx, cy, cz, rx, ry, rz, n, len, rnd, opt = {}) {
    for (let i = 0; i < n; i++) {
        const u = rnd() * Math.PI * 2, v = Math.acos(1 - 2 * rnd());
        const nx = Math.sin(v) * Math.cos(u), ny = Math.cos(v), nz = Math.sin(v) * Math.sin(u);
        if (opt.skipBelow !== undefined && ny < opt.skipBelow) continue;
        const bx = cx + rx * nx * 0.95, by = cy + ry * ny * 0.95, bz = cz + rz * nz * 0.95;
        const L = len * (0.5 + 0.5 * rnd()) * (1 + 0.4 * Math.max(0, ny));
        // Hanging fur: out a little, mostly down and back.
        let dx = nx * 0.55, dy = ny * 0.25 - 0.8, dz = nz * 0.55 - (opt.sweep ?? 0.9) * 0.6;
        const l = Math.hypot(dx, dy, dz) || 1;
        dx /= l; dy /= l; dz /= l;
        const tip = rnd() < 0.18 ? FUR_DARK : rnd() < 0.5 ? FUR_TIP : FUR;
        tube(g, bx, by, bz, bx + dx * L, by + dy * L, bz + dz * L, 0.08 + 0.05 * rnd(), 0.02, 5, tip, 0, false);
    }
}

function torsoGeo() {
    const g = geo(), r = rng(11);
    blob(g, 0, 0, 0, 0.72, 0.55, 1.12, FUR, 0, 14);
    // Shoulder hump and the neck ruff.
    blob(g, 0, 0.18, 0.55, 0.66, 0.5, 0.55, FUR, 0, 12);
    fur(g, 0, 0, 0, 0.72, 0.55, 1.12, 260, 0.34, r);
    fur(g, 0, 0.18, 0.62, 0.66, 0.52, 0.55, 130, 0.42, r, { sweep: 1.3 });
    // A ridge of ice shards down the spine: the glow mask.
    for (let i = 0; i < 9; i++) {
        const z = 0.85 - i * 0.22, h = 0.16 + 0.12 * Math.sin((i / 8) * Math.PI);
        const y = 0.52 + 0.14 * Math.cos(((z - 0.2) / 1.2) * 1.3);
        tube(g, 0, y, z, 0, y + h, z - 0.12, 0.06, 0.005, 4, ICE, 1, false);
    }
    return g;
}

function headGeo() {
    const g = geo(), r = rng(23);
    blob(g, 0, 0, 0.3, 0.4, 0.34, 0.46, FUR, 0, 12);
    // Muzzle, nose, and the upper teeth along it.
    aabb(g, 0, -0.08, 0.72, 0.2, 0.13, 0.18, SKIN);
    aabb(g, 0, 0.02, 0.9, 0.09, 0.05, 0.03, SKIN);
    for (let i = 0; i < 5; i++) {
        const z = 0.58 + i * 0.07;
        for (const s of [-1, 1]) tube(g, s * 0.16, -0.18, z, s * 0.15, -0.3 - (i === 4 ? 0.06 : 0), z + 0.01, 0.025, 0.004, 4, TOOTH, 0, false);
    }
    // Eyes: the beacon mask, set deep under a heavy brow.
    for (const s of [-1, 1]) {
        aabb(g, s * 0.2, 0.1, 0.62, 0.06, 0.035, 0.03, EYE, 2);
        aabb(g, s * 0.2, 0.17, 0.6, 0.11, 0.04, 0.08, FUR_DARK);
    }
    // Horns of ice, curling back.
    for (const s of [-1, 1]) {
        tube(g, s * 0.22, 0.26, 0.25, s * 0.42, 0.52, 0.05, 0.07, 0.04, 5, ICE, 1, true);
        tube(g, s * 0.42, 0.52, 0.05, s * 0.5, 0.58, -0.35, 0.04, 0.005, 5, ICE, 1, false);
    }
    fur(g, 0, 0, 0.25, 0.4, 0.34, 0.42, 70, 0.22, r, { sweep: 1.1 });
    return g;
}

function jawGeo() {
    const g = geo();
    aabb(g, 0, -0.04, 0.24, 0.17, 0.05, 0.24, SKIN);
    aabb(g, 0, 0.0, 0.2, 0.14, 0.02, 0.2, MOUTH);
    for (let i = 0; i < 4; i++) {
        const z = 0.1 + i * 0.08;
        for (const s of [-1, 1]) tube(g, s * 0.13, 0.0, z, s * 0.13, 0.1, z, 0.02, 0.004, 4, TOOTH, 0, false);
    }
    return g;
}

function upperLegGeo() {
    const g = geo(), r = rng(37);
    tube(g, 0, 0.08, 0, 0, -0.52, 0.02, 0.2, 0.14, 8, FUR, 0, true);
    fur(g, 0, -0.18, 0, 0.2, 0.34, 0.2, 40, 0.2, r, { sweep: 0.6 });
    return g;
}

function lowerLegGeo() {
    const g = geo(), r = rng(41);
    tube(g, 0, 0, 0, 0, -0.5, 0.06, 0.13, 0.1, 8, FUR, 0, false);
    fur(g, 0, -0.2, 0.02, 0.13, 0.28, 0.13, 22, 0.14, r, { sweep: 0.3 });
    // A broad paw and black claws.
    blob(g, 0, -0.54, 0.12, 0.16, 0.08, 0.22, FUR_DARK, 0, 8);
    for (const s of [-1, 0, 1]) tube(g, s * 0.08, -0.56, 0.3, s * 0.09, -0.62, 0.42, 0.025, 0.004, 4, SKIN, 0, false);
    return g;
}

function tailGeo() {
    const g = geo(), r = rng(53);
    tube(g, 0, 0, 0, 0, 0.1, -0.75, 0.16, 0.05, 6, FUR, 0, true);
    fur(g, 0, 0.05, -0.38, 0.16, 0.14, 0.4, 40, 0.24, r, { sweep: 1.4 });
    return g;
}

const _n = new Vector3();

export class Drifthound {
    /**
     * @param {object} o
     * @param {import("@babylonjs/core/scene").Scene} o.scene
     * @param {import("../world/lifts.js").Lifts} o.lifts its material maker and helpers
     * @param {any} o.shadows
     * @param {any} o.depthPass
     * @param {any} o.terrain
     * @param {import("../character/controller.js").CharacterController} o.player
     * @param {any} o.npcs
     * @param {any[]} o.obstacles things with forEachSolidNear (trees, lifts)
     * @param {any} o.sfx
     * @param {any} o.spray
     * @param {any} o.rig
     * @param {any} [o.night]
     */
    constructor(o) {
        Object.assign(this, {
            scene: o.scene, terrain: o.terrain, player: o.player, npcs: o.npcs, obstacles: o.obstacles,
            sfx: o.sfx, spray: o.spray, rig: o.rig, night: o.night || null,
        });
        this.name = "the Drifthound";
        this.enabled = true;
        /** "away" | "rising" | "chase" | "feast" | "leaving" */
        this.state = "away";
        this.wait = WAIT_FIRST;
        this.t = 0;
        this.x = 0; this.z = 0; this.y = 0;
        this.heading = 0;
        this.speed = 0;
        this.grit = GRIT;
        this.stagger = 0;
        this.lunge = 0;
        this.lungeCd = 0;
        this._closest = 1e9;
        this._ignore = 0;
        this._phase = 0;
        this._sink = 1;
        this._jaw = 0;
        this._shake = 0;
        this._growl = 0;
        this._noteT = 0;
        /** The player's distance to it along the snow, m, while it hunts. */
        this.gap = 0;
        /** What the fight system sees: a rider-like body. */
        this.ch = {
            position: { x: 0, y: -1e4, z: 0 }, velocity: { x: 0, y: 0, z: 0 },
            bail: 1, grounded: true, rail: null, facing: 0,
        };
        /** Its fighter entry (combat.js reads `beast`). */
        this.fighter = { beast: this, name: this.name, kind: "beast", ch: this.ch, f: null };
        this._notes = [];
        this._pending = [];
        this._build(o.lifts, o.shadows, o.depthPass);
    }

    /** Hunting (or rising, about to): it can be hit and it is drawn. */
    get active() {
        return this.state !== "away";
    }

    /** Its grit for the fight HUD, 0..1. */
    get grit01() {
        return Math.max(0, this.grit / GRIT);
    }

    setEnabled(v) {
        this.enabled = !!v;
        if (!this.enabled && this.state !== "away") this._gone(WAIT_FIRST);
    }

    // ---------------------------------------------------------------- body

    _build(lifts, shadows, depth) {
        const scene = this.scene;
        // Its own copy of the lifts' material: same shader, its own glow.
        this.material = lifts._makeMaterial("drifthound", true);
        lifts.extraMaterials.push(this.material);
        const depthMat = (c) => {
            const m = new ShaderMaterial(
                "drifthoundDepth" + c, scene, { vertex: "liftDepth", fragment: "terrainDepth" },
                {
                    attributes: ["position"], uniforms: ["world", "lightViewProjection"],
                    shaderLanguage: ShaderLanguage.WGSL, defines: ["BOARD_CASCADE " + c],
                }
            );
            m.backFaceCulling = false;
            return m;
        };
        const pre = new ShaderMaterial(
            "drifthoundPrepass", scene, { vertex: "liftPrepass", fragment: "prepassMoving" },
            { attributes: ["position"], uniforms: ["world", "viewProjection"], shaderLanguage: ShaderLanguage.WGSL }
        );
        pre.backFaceCulling = false;

        this.root = new TransformNode("drifthound", scene);
        this.root.rotationQuaternion = new Quaternion();
        const part = (name, g, parent, x, y, z) => {
            const m = new Mesh("drifthound-" + name, scene);
            apply(m, g);
            m.material = this.material;
            m.isPickable = false;
            m.alwaysSelectAsActiveMesh = true;
            m.parent = parent;
            m.position.set(x, y, z);
            m.rotationQuaternion = new Quaternion();
            shadows.registerCaster(m, depthMat, 2);
            depth.registerCaster(m, pre);
            return m;
        };
        this.body = part("torso", torsoGeo(), this.root, 0, 1.2, 0);
        this.head = part("head", headGeo(), this.body, 0, 0.22, 1.02);
        this.jaw = part("jaw", jawGeo(), this.head, 0, -0.2, 0.42);
        this.tail = part("tail", tailGeo(), this.body, 0, 0.15, -1.05);
        const up = upperLegGeo(), lo = lowerLegGeo();
        this.legs = [
            [0.48, -0.2, 0.72, 0], [-0.48, -0.2, 0.72, 0.35],
            [0.46, -0.18, -0.72, Math.PI], [-0.46, -0.18, -0.72, Math.PI + 0.35],
        ].map(([x, y, z, ph], i) => {
            const u = part("leg" + i, up, this.body, x, y, z);
            const l = part("shin" + i, lo, u, 0, -0.52, 0.02);
            return { u, l, ph };
        });
        this.meshes = [this.body, this.head, this.jaw, this.tail, ...this.legs.flatMap((L) => [L.u, L.l])];
        this.root.setEnabled(false);
    }

    async warmUp() {
        this.root.setEnabled(true);
        await whenReady(this.material, "drifthound", [this.body, false]);
        this.root.setEnabled(false);
    }

    // ---------------------------------------------------------------- frame

    /** @param {number} dt 0 while the menu or the results are up */
    update(dt) {
        if (dt <= 0) return;
        this.t += dt;
        this._noteT -= dt;
        const p = this.player;
        if (this.state === "away") {
            if (!this.enabled) return;
            if (p.speed > WAIT_SPEED && p.bail <= 0) this.wait -= dt;
            if (this.wait <= 0 && p.grounded && !p.rail && p.bail <= 0) this._surface();
            return;
        }
        if (this.state === "rising") this._rise(dt);
        else if (this.state === "chase") this._chase(dt);
        else if (this.state === "feast") this._feast(dt);
        else if (this.state === "leaving") this._leave(dt);
        this._sync();
    }

    /** Points and log lines, into the trick system's events (after its update). */
    report(tricks) {
        for (const k of this._pending) {
            if (k.kind === "down") tricks.knockdown(this.name, k.points, "");
            else tricks.award(k.text, k.points);
        }
        for (const n of this._notes) tricks.events.push({ kind: "note", text: n[0], tone: n[1] });
        this._pending.length = 0;
        this._notes.length = 0;
    }

    _note(text, tone = "bail") {
        this._notes.push([text, tone]);
    }

    /** Up out of the snow behind the rider. */
    _surface() {
        const p = this.player, v = p.velocity;
        let dx = v.x, dz = v.z;
        const l = Math.hypot(dx, dz);
        if (l < 1) { dx = Math.sin(p.facing); dz = Math.cos(p.facing); } else { dx /= l; dz /= l; }
        const hf = this.terrain.heightfield;
        let back = SPAWN_BACK;
        while (back > 25 && !hf.covers(p.position.x - dx * back, p.position.z - dz * back)) back -= 10;
        const side = (Math.random() - 0.5) * 16;
        this.x = p.position.x - dx * back + dz * side;
        this.z = p.position.z - dz * back - dx * side;
        this.y = this.terrain.heightAt(this.x, this.z);
        this.heading = Math.atan2(p.position.x - this.x, p.position.z - this.z);
        this.speed = 0;
        this.grit = GRIT;
        this.stagger = 0;
        this.lunge = 0;
        this.lungeCd = 2;
        this._closest = 1e9;
        this.chaseT = 0;
        this._sink = 1;
        this.state = "rising";
        this._stateT = 0;
        this.root.setEnabled(true);
        this._puff(40, 4);
        this.sfx.beast?.("roar", this._level(1.2));
        rumble(0.4, 0.3, 400);
        this._note("The Drifthound is coming. Tuck to outrun it.", "bail");
    }

    /** Bursting up out of the snow at a run. */
    _rise(dt) {
        const p = this.player;
        this._stateT += dt;
        this._sink = Math.max(0, 1 - this._stateT / RISE_T);
        this._face(dt, 4, Math.atan2(p.position.x - this.x, p.position.z - this.z));
        this.speed = Math.max(MIN_SPEED, p.speed * RISE_PACE);
        this.x += Math.sin(this.heading) * this.speed * dt;
        this.z += Math.cos(this.heading) * this.speed * dt;
        this.y = this.terrain.heightAt(this.x, this.z);
        if (Math.random() < 0.6) this._puff(3, 2);
        if (this._stateT >= RISE_T) {
            this.state = "chase";
            this._stateT = 0;
        }
        this._gapNow();
    }

    _chase(dt) {
        const p = this.player;
        this.chaseT += dt;
        this._stateT += dt;
        this.stagger = Math.max(0, this.stagger - dt);
        this.lunge = Math.max(0, this.lunge - dt);
        this.lungeCd -= dt;
        this._ignore -= dt;

        // Pace: a share of the straight-tuck speed on the rider's snow.
        this.terrain.normalAt(p.position.x, p.position.z, _n);
        const slope = Math.hypot(_n.x, _n.z);
        const term = tuckTerminal(slope, p.snowDrag || 1);
        const ramp = Math.min(1, this._stateT / RAMP_T);
        let want = Math.max(MIN_SPEED, term * (RAMP_FROM + (PACE - RAMP_FROM) * ramp));
        // Out of the snow it keeps up with the rider until it finds its pace.
        if (ramp < 1) want = Math.max(want, p.speed * RISE_PACE * (1 - ramp));
        if (this.stagger > 0) want *= STAGGER_SLOW;
        if (this.lunge > 0) want += LUNGE_SPEED;
        this.wantSpeed = want;
        const a = want > this.speed ? ACCEL : DECEL;
        this.speed += Math.sign(want - this.speed) * Math.min(Math.abs(want - this.speed), a * dt);

        // Aim a little ahead of the rider, more the further off it is.
        const g = this._gapNow();
        const lead = Math.min(0.6, g / 40);
        const tx = p.position.x + p.velocity.x * lead, tz = p.position.z + p.velocity.z * lead;
        this._face(dt, this.stagger > 0 ? TURN * 0.4 : TURN, Math.atan2(tx - this.x, tz - this.z));
        this.x += Math.sin(this.heading) * this.speed * dt;
        this.z += Math.cos(this.heading) * this.speed * dt;
        this.y = this.terrain.heightAt(this.x, this.z);

        this._bump();
        this._riders();

        // Close in: the lunge, and the catch.
        const dx = p.position.x - this.x, dz = p.position.z - this.z;
        const d = Math.hypot(dx, dz);
        if (this.lunge > 0) this._closest = Math.min(this._closest, d);
        if (d < LUNGE_RANGE && this.lunge <= 0 && this.lungeCd <= 0 && this.stagger <= 0 && p.bail <= 0) {
            this.lunge = LUNGE_T;
            this.lungeCd = LUNGE_CD + LUNGE_T;
            this._closest = d;
            this.sfx.beast?.("snap", this._level(1));
        }
        const above = p.position.y - this.terrain.heightAt(p.position.x, p.position.z);
        if (this.lunge > 0 && d < CATCH_R && above < CATCH_DY && p.bail <= 0 && this.stagger <= 0) {
            this._catch(dx / (d || 1), dz / (d || 1));
            return;
        }
        if (this.lunge <= 0 && this._closest < DODGE_R && p.bail <= 0) {
            this._closest = 1e9;
            this._pending.push({ text: "Dodged the Drifthound", points: DODGE_POINTS });
        } else if (this.lunge <= 0) {
            this._closest = 1e9;
        }

        // Growls as it closes.
        this._growl -= dt;
        if (this._growl <= 0 && g < 40) {
            this._growl = 0.6 + g / 25;
            this.sfx.beast?.("growl", this._level(0.8));
        }

        if (p.bail > 0 && d < 12) {
            // Down already (a tree, a fight): it has what it came for.
            this._feastStart();
        } else if (this.chaseT > ESCAPE_GRACE && (g > ESCAPE_GAP || this.chaseT > CHASE_T)) {
            this._pending.push({ text: "Shook off the Drifthound", points: ESCAPE_POINTS });
            this._leaveStart(WAIT_ESCAPED, true);
        }
    }

    _catch(nx, nz) {
        const p = this.player;
        p.crash("Caught by the Drifthound", nx, nz, this.rig);
        // crash() picks a site from the impact; from behind, a mauling goes for the back.
        if (p.crashReport) p.crashReport.site = Math.random() < 0.6 ? "back" : "shoulder";
        this.rig.addTrauma?.(0.6);
        rumble(1, 1, 450);
        this.sfx.beast?.("maul", 1);
        this._feastStart();
    }

    _feastStart() {
        this._closest = 1e9;
        this.lunge = 0;
        this.state = "feast";
        this._stateT = 0;
        this.wait = WAIT_CAUGHT;
    }

    _feast(dt) {
        this._stateT += dt;
        this.speed = Math.max(0, this.speed - 20 * dt);
        this.x += Math.sin(this.heading) * this.speed * dt;
        this.z += Math.cos(this.heading) * this.speed * dt;
        this.y = this.terrain.heightAt(this.x, this.z);
        if (this._stateT > 1.6) this._leaveStart(WAIT_CAUGHT, true);
    }

    _leaveStart(wait, howl) {
        this.state = "leaving";
        this._stateT = 0;
        this.wait = wait;
        if (howl) this.sfx.beast?.("howl", this._level(1));
    }

    _leave(dt) {
        this._stateT += dt;
        this.speed = Math.max(0, this.speed - 18 * dt);
        this.x += Math.sin(this.heading) * this.speed * dt;
        this.z += Math.cos(this.heading) * this.speed * dt;
        this.y = this.terrain.heightAt(this.x, this.z);
        // Howl, then sink back into the snow.
        if (this._stateT > 1.4) {
            this._sink = Math.min(1, (this._stateT - 1.4) / 1.2);
            if (Math.random() < 0.6) this._puff(3, 2);
        }
        if (this._stateT > 2.7) this._gone(this.wait);
    }

    _gone(wait) {
        this.state = "away";
        this.wait = wait;
        this.speed = 0;
        this.gap = 0;
        this.ch.bail = 1;
        this.ch.position.y = -1e4;
        this.root.setEnabled(false);
    }

    _face(dt, rate, target = this.heading) {
        let d = target - this.heading;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        this.heading += Math.max(-rate * dt, Math.min(rate * dt, d));
    }

    _gapNow() {
        const p = this.player.position;
        this.gap = Math.hypot(p.x - this.x, p.z - this.z);
        return this.gap;
    }

    _level(k) {
        const c = this.rig.camera.position;
        const d = Math.hypot(this.x - c.x, this.y - c.y, this.z - c.z);
        return k * Math.max(0.12, 1 - d / 90);
    }

    /** Trees and lift towers: it runs into them. */
    _bump() {
        if (this._ignore > 0) return;
        const x = this.x, z = this.z, R = BODY_R + 1.5;
        let hit = null;
        for (const o of this.obstacles) {
            o.forEachSolidNear(x - R, z - R, x + R, z + R, (ox, oz, r) => {
                if (hit) return;
                const d = Math.hypot(x - ox, z - oz);
                if (d < r + BODY_R) hit = { ox, oz, r, d };
            });
            if (hit) break;
        }
        if (!hit) return;
        const nx = (x - hit.ox) / (hit.d || 1), nz = (z - hit.oz) / (hit.d || 1);
        this.x = hit.ox + nx * (hit.r + BODY_R + 0.05);
        this.z = hit.oz + nz * (hit.r + BODY_R + 0.05);
        this._staggered(STAGGER_TREE);
        this.speed *= 0.4;
        this._ignore = 0.6;
        this.sfx.beast?.("thud", this._level(1));
        this._puff(14, 3);
        if (this._noteT <= 0 && this.gap < 80) {
            this._noteT = 4;
            this._note("The Drifthound ran into a tree", "rank");
        }
    }

    /** Riders in its path: it bowls the standing ones over and trips on the ones down. */
    _riders() {
        for (const r of this.npcs.riders) {
            const c = r.ch, q = c.position;
            const dx = q.x - this.x, dz = q.z - this.z;
            if (Math.abs(dx) > 2.4 || Math.abs(dz) > 2.4 || Math.abs(q.y - this.y) > 1.8) continue;
            const d = Math.hypot(dx, dz);
            if (d > BODY_R + 0.7 || (r._houndT || 0) > this.t) continue;
            r._houndT = this.t + 3;
            if (c.bail > 0) {
                this._staggered(STAGGER_TRIP);
                this.speed *= 0.5;
                this.sfx.beast?.("yelp", this._level(1));
                if (this._noteT <= 0 && this.gap < 80) {
                    this._noteT = 4;
                    this._note("The Drifthound tripped over a downed rider", "rank");
                }
            } else {
                r.brain.knock(dx / (d || 1), dz / (d || 1), 8);
                this._staggered(STAGGER_BOWL);
                this.sfx.beast?.("thud", this._level(0.8));
            }
            this._puff(10, 3);
        }
    }

    _staggered(s) {
        this.stagger = Math.max(this.stagger, s);
        this.lunge = 0;
        this._shake = 1;
    }

    /**
     * A hit from the fight system: a stagger by its damage, and down when its
     * grit runs out.
     */
    hurt(att, dmg, kx, kz, how) {
        if (this.state !== "chase" && this.state !== "rising") return;
        this.grit -= dmg;
        this.x += kx * 0.15;
        this.z += kz * 0.15;
        this.sfx.beast?.("yelp", this._level(0.9));
        if (this.grit <= 0) {
            this.grit = GRIT;
            this._staggered(STAGGER_DOWN);
            this.speed *= 0.2;
            if (att?.player) this._pending.push({ kind: "down", points: KNOCKDOWN_POINTS });
            else this._note("The Drifthound went down", "rank");
        } else {
            this._staggered(how === "Snowball" ? 0.3 : Math.min(1.4, 0.4 + dmg / 45));
        }
    }

    _puff(n, force) {
        const s = this.spray;
        if (!s) return;
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, out = force * (0.3 + Math.random() * 0.7);
            s.emit(this.x + Math.cos(a) * 0.8, this.y + 0.2, this.z + Math.sin(a) * 0.8,
                Math.cos(a) * out, 1 + Math.random() * 2, Math.sin(a) * out,
                0.05 + Math.random() * 0.08, 0.6 + Math.random() * 0.8, 0, 3.5);
        }
    }

    // ---------------------------------------------------------------- pose

    /** Root on the snow, the gallop, the jaw; and the body the fight system sees. */
    _sync() {
        const dt = this.scene.getEngine().getDeltaTime() / 1000 || 0.016;
        const ch = this.ch;
        ch.position.x = this.x; ch.position.y = this.y; ch.position.z = this.z;
        ch.velocity.x = Math.sin(this.heading) * this.speed;
        ch.velocity.z = Math.cos(this.heading) * this.speed;
        ch.facing = this.heading;
        ch.bail = this.state === "chase" || this.state === "rising" ? 0 : 1;

        // Pitch with the slope under it, along its heading.
        const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
        const ahead = this.terrain.heightAt(this.x + fx, this.z + fz) - this.terrain.heightAt(this.x - fx, this.z - fz);
        const pitch = -Math.atan2(ahead, 2);
        this._shake = Math.max(0, this._shake - dt * 1.5);
        const roll = this._shake * 0.25 * Math.sin(this.t * 31);
        Quaternion.FromEulerAnglesToRef(pitch, this.heading, roll, this.root.rotationQuaternion);
        this.root.position.set(this.x, this.y - this._sink * 2.2, this.z);

        // Gallop: a rotary gait, the stride from the speed.
        const run = Math.min(1, this.speed / 12);
        this._phase += dt * (2.2 + this.speed / 2.6);
        const ph = this._phase;
        const bob = 0.09 * Math.abs(Math.sin(ph)) * run;
        this.body.position.y = 1.2 + bob;
        Quaternion.FromEulerAnglesToRef(0.07 * Math.sin(ph) * run, 0, 0, this.body.rotationQuaternion);
        for (const L of this.legs) {
            const s = Math.sin(ph + L.ph);
            Quaternion.FromEulerAnglesToRef(-0.75 * s * run, 0, 0, L.u.rotationQuaternion);
            const knee = Math.max(0, Math.sin(ph + L.ph + 1.4)) * 1.1 * run;
            Quaternion.FromEulerAnglesToRef(L.ph > 1 ? -knee : knee, 0, 0, L.l.rotationQuaternion);
        }
        // Head low and forward in the hunt; the jaw opens as it closes in.
        const near = this.state === "chase" ? Math.max(0, 1 - this.gap / 14) : 0;
        const wantJaw = this.lunge > 0 ? 0.75 + 0.15 * Math.sin(this.t * 40)
            : this.state === "leaving" && this._stateT < 1.4 ? 0.6 : 0.12 + 0.35 * near;
        this._jaw += (wantJaw - this._jaw) * Math.min(1, dt * 12);
        const howl = this.state === "leaving" && this._stateT < 1.4 ? -0.7 : 0;
        Quaternion.FromEulerAnglesToRef(0.15 + howl - 0.08 * Math.sin(ph) * run + this._shake * 0.3 * Math.sin(this.t * 23), 0, 0, this.head.rotationQuaternion);
        Quaternion.FromEulerAnglesToRef(this._jaw, 0, 0, this.jaw.rotationQuaternion);
        Quaternion.FromEulerAnglesToRef(0.3 + 0.25 * Math.sin(ph * 0.5), 0.35 * Math.sin(ph * 0.5), 0, this.tail.rotationQuaternion);

        // Eyes and ice glow by day too; at night as bright as the rails (night.js).
        const n = this.night;
        const sun = (n && n._daySun) || 17;
        this.material.setFloat("glow", sun * (0.03 + 0.02 * (n ? n.amount : 0)));
    }
}

export { tuckTerminal };

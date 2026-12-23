/**
 * Showing a clip in the live scene, and putting the live game back.
 *
 * The world is held (dt 0) the whole time. Most of the game then does nothing,
 * so playback only has to do three things:
 *
 *  1. Remember the live state. `begin` copies the rider, the camera rig, the
 *     cloth, the spray and the rest; `end` writes the same numbers back.
 *  2. Stand in for the systems that would draw the live rider: for as long as
 *     a clip is on, a few `update` methods are covered by an own property on
 *     the instance (`cover`), and uncovered by deleting it.
 *  3. Late in each frame, after everything that judges and scores has run on
 *     the live rider, put the recorded rider in the live one's place, so the
 *     lights, the lifts and the snow gather round the replay.
 *
 * The rider's tracks are drawn into a second snow field, so the live one keeps
 * its marks. Spray is thrown again from the recorded motion.
 */

import { Matrix, Quaternion, Vector2, Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";
import { DeformationField } from "../../terrain/deformation.js";
import { MAX_SPELL_LIGHTS } from "../../spells/spellLights.js";
import { S } from "../../core/settings.js";
import { CROWD_RATE, F, NF, NODE_F, Recorder, SURFACES } from "./recorder.js";

/** Texels across the replay's snow field: 7.8 cm each, 16 MB for the pair. */
const FIELD_RES = 1024;
/** Seconds of the clip ridden before its first frame, so a trench trails the rider into shot. */
export const LEAD_IN = 1.1;

const MATHS = [Vector3, Quaternion, Matrix, Vector2, Vector4];

/** Every field of an object: numbers and vectors by value, the rest by reference. */
function remember(o) {
    const list = [];
    for (const k of Object.keys(o)) {
        const v = o[k];
        const math = v && MATHS.some((M) => v instanceof M);
        list.push([k, v, math ? v.clone() : null]);
    }
    return () => {
        for (let i = 0; i < list.length; i++) {
            const [k, v, copy] = list[i];
            if (o[k] !== v) o[k] = v;
            if (copy) v.copyFrom(copy);
        }
    };
}

/** Copies of typed arrays, and a way to put them back. */
function rememberArrays(arrays) {
    const copies = arrays.map((a) => a.slice());
    return () => arrays.forEach((a, i) => a.set(copies[i]));
}

const lerp = (a, b, u) => a + (b - a) * u;
const NO_CROWD = { visible: false, puppets: [] };
const QUIET = { events: [], chain: null };
const RAIL = { replay: true }; // a stand-in: only "is there a rail" is read
const _qa = new Quaternion(), _qb = new Quaternion();

/** The film lamp at night: how far from the rider, m, and its strength. */
const LAMP = 2.6, LAMP_POWER = 4;

export class Playback {
    /** @param {any} game */
    constructor(game) {
        this.game = game;
        this.clip = null;
        /** Clip time now, and how far it moved this frame. */
        this.t = 0;
        this.dt = 0;
        this._swapped = false;
        this._covered = [];
        /** The recorded rider's place, for what follows it. */
        this.at = new Vector3();
    }

    /** Behind the loading screen: the second snow field. */
    async warmUp() {
        const res = S.deformResolution;
        S.deformResolution = FIELD_RES; // read once, by the constructor
        try {
            this.field = new DeformationField(this.game.scene);
        } finally {
            S.deformResolution = res;
        }
        await this.field.warmUp();
    }

    /** Cover a method for as long as a clip is on. */
    _cover(obj, name, fn) {
        obj[name] = fn;
        this._covered.push([obj, name]);
    }

    /** The world has just been held: from here to `end` nothing live may move. */
    hold() {
        const g = this.game, ch = g.character;
        // One-frame events were dealt with in the frame that set them. Held at
        // dt 0 they would fire again every frame, so they go now, as the next
        // live frame would have cleared them.
        ch.report = ch.pressReport = ch.crashReport = null;
        ch.crustBreak = ch.landImpact = ch.bailHit = ch.thud = ch.bermHop = ch.jumped = 0;
        ch.perfect = false;
        if (ch.boostStart) ch.boostStart = false;
        ch.pop = -1;
        for (const r of g.npcs.riders) r.ch.thud = 0;
        this._restoreRider = remember(ch);
        this._restoreRig = remember(g.rig);
        // Grains lying on the snow lose speed on every frame drawn, held or not.
        const sp = g.spray;
        this._restoreSpray = rememberArrays([sp.pos, sp.vel, sp.age, sp.life, sp.size, sp.seed, sp.kind, sp.drag, sp.opacity]);
        const clods = g.clods;
        if (clods) {
            const state = remember(clods.anchors), data = rememberArrays([clods.anchors.data]);
            const visible = clods.mesh.isVisible;
            this._restoreClods = () => {
                state(); data();
                clods.dataTex.update(clods.anchors.data);
                clods.mesh.isVisible = visible;
            };
            clods.mesh.isVisible = false;
            this._cover(clods, "update", () => {});
        }
        // The cloth solver moves a little even at dt 0, so it rests too.
        this._cover(g.figure, "update", () => {});
    }

    /** Put `clip` on. The screen is black: the next frames load what it needs. */
    begin(clip) {
        const g = this.game, fig = g.figure;
        const proto = (o) => Object.getPrototypeOf(o);
        this.clip = clip;
        this.t = clip.start;
        this.dt = 0;

        const sp = g.spray;
        this._undo = [
            () => this._restoreSpray(),
            () => this._restoreClods?.(),
            remember(sp), remember(sp.snowfall), remember(g.contact), remember(g.tracks), remember(g.wake),
            rememberArrays([fig.figure.skin, fig.figure.world, fig.figure.joint, ...fig.panels.map((p) => p.pos)]),
            rememberArrays([g.npcs.crowd._tex, g.npcs.crowd._albedo]),
        ];
        const put = (o, k, v) => {
            const old = o[k];
            this._undo.push(() => { o[k] = old; });
            if (v !== undefined) o[k] = v;
        };
        // Whoever was hidden (buried, eaten) is in the replay, and hidden again after it.
        const shown = [[g.figure, g.figure._visible], [g.board, g.board.mesh.isVisible]];
        for (const [o] of shown) o.setVisible(S.showCharacter !== false);
        this._undo.push(() => { for (const [o, v] of shown) o.setVisible(v); });
        put(g.lifts, "time");
        put(g.lifts, "_tick");
        put(g.trees, "_time");
        put(g.guns, "_t");
        put(g.guns, "whiteout");
        for (const k of ["focusDist", "speedStreak", "time", "lens"]) put(g.post, k);
        for (const k of ["_gust", "_wasRail", "_grab", "overs", "runs"]) put(g.sfx, k);
        this._nodes = Recorder.beastNodes(g.hound);
        for (const n of this._nodes) {
            const on = n.isEnabled(false), p = n.position.clone(), q = n.rotationQuaternion?.clone();
            this._undo.push(() => {
                n.position.copyFrom(p);
                if (q) n.rotationQuaternion.copyFrom(q);
                n.setEnabled(on);
            });
        }
        // Other features' own states, to give back at the end.
        this._others = g.features.list.filter((e) => e.f.replay?.save && e.f.replay.load)
            .map((e) => ({ e, live: e.f.replay.save(null) ?? null }));

        // An empty sky and unmarked snow to replay in.
        sp.age.fill(1);
        sp.life.fill(0);
        if (g.clods) {
            g.clods.anchors.clear();
            g.clods.anchors.time = 0;
            g.clods.dataTex.update(g.clods.anchors.data);
        }
        g.wake._owed = [0, 0, 0];
        g.npcs.crowd._albedo.set(clip.albedo);
        const live = g.terrain.deform;
        g.terrain.deform = this.field;
        this._undo.push(() => { g.terrain.deform = live; });
        g.contact.field = this.field;
        g.tracks.field = this.field;
        g.tracks._prev = null;
        g.tracks._queue = [];
        // Rails and gates near the replay are built in maps of their own: a
        // rail being ground, and a course half ridden, wait untouched.
        const rails = g.park.rails;
        g.park.rails = new Map();
        const courses = g.slalom.courses;
        g.slalom.courses = new Map();
        g.slalom._dirty = true;
        this._undo.push(() => {
            g.park.rails = rails;
            g.park.version++;
            g.slalom.courses = courses;
            g.slalom._dirty = true;
            g.slalom._cpuVersion = -1;
        });

        const at = this.at;
        const guest = Object.create(g.character, { position: { value: at } });
        this._cover(g.contact, "update", () => {});
        this._cover(g.tracks, "update", () => {});
        this._cover(g.wake, "update", () => {});
        this._cover(sp, "update", (dt, cam) => proto(sp).update.call(sp, this.dt, cam));
        if (g.clods) this._cover(g.clods, "update", (_dt, ch, cam) => proto(g.clods).update.call(g.clods, this.dt, ch, cam));
        this._cover(g.night, "update", (dt, cam, who) => {
            proto(g.night).update.call(g.night, this.dt, cam, who, false);
            this._filmLamp(cam.position);
        });
        this._cover(g.guns, "update", (dt, cam, who) => proto(g.guns).update.call(g.guns, this.dt, cam, who));
        this._cover(g.park, "update", (x, z, t) => proto(g.park).update.call(g.park, at.x, at.z, t));
        this._cover(g.slalom, "_judge", () => {});
        this._cover(g.slalom, "update", (dt, ch, tricks, cam, sky) => proto(g.slalom).update.call(g.slalom, 0, guest, tricks, cam, sky));
        this._cover(g.trees, "_judge", () => {});
        this._cover(g.trees, "_branches", () => {});
        this._cover(g.weapons, "update", (w, id, crowd, combat, grip) =>
            proto(g.weapons).update.call(g.weapons, w, id, NO_CROWD, combat, grip));

        this._ridden = clip.start;
        this._place(clip.start);
        g.contact.resetStroke();
        g.contact._prevX = at.x;
        g.contact._prevZ = at.z;
        this._loading = 0;
    }

    /**
     * At night whoever films brings a lamp. It hangs near the rider on the
     * camera's side: between the floodlights they are a black shape otherwise.
     */
    _filmLamp(cam) {
        const n = this.game.night, a = this.at;
        if (!(n.amount > 0.01)) return;
        const dx = cam.x - a.x, dz = cam.z - a.z, d = Math.hypot(dx, dz) || 1, r = Math.min(LAMP, d * 0.6) / d;
        n.lights.count = Math.min(n.lights.count, MAX_SPELL_LIGHTS - 1);
        n.lights.add(a.x + dx * r + dz * r * 0.35, a.y + 2.9, a.z + dz * r - dx * r * 0.35, LAMP * 3.4,
            1, 0.93, 0.9, n._daySun * LAMP_POWER * n.amount);
        for (const m of n.consumers) n.lights.apply(m);
    }

    /**
     * While the screen is black: true once the ground, the trees and the old
     * tracks round the clip are in. Also rides the lead-in into the snow.
     */
    ready() {
        const g = this.game, hf = g.terrain.heightfield, c = this.clip;
        const n = c.n - 1;
        this._loading++;
        const ground = !hf._busy && hf.covers(c.f[F.x], c.f[F.z], 60) && hf.covers(c.f[n * NF], c.f[n * NF + F.z], 60);
        if (!ground) return this._loading > 600; // ten seconds: show what there is
        const trees = !g.trees._missing?.length && !g.trees._dirty;
        return trees && this._ridden >= Math.min(c.end, c.start + LEAD_IN) && this._loading > 14;
    }

    /** Move the clip on. `t` is clip time. */
    seek(t) {
        const c = this.clip;
        this._from = this.t;
        this.t = Math.max(this.t, Math.min(c.end, t));
        this.dt = this.t - this._from;
        this._place(this.t);
    }

    _place(t) {
        const c = this.clip;
        this.at.set(c.at(F.x, t), c.at(F.y, t), c.at(F.z, t));
    }

    /** Before the live systems run: the live rider back in place. */
    unswap() {
        if (!this._swapped) return;
        this._swapped = false;
        this._restoreRider();
    }

    /** In the camera phase, after everything that judges the rider: the recorded one. */
    swap() {
        const g = this.game, ch = g.character, c = this.clip, t = this.t;
        this._swapped = true;
        ch.position.copyFrom(this.at);
        ch.velocity.set(c.at(F.vx, t), c.at(F.vy, t), c.at(F.vz, t));
        ch.boardNormal.set(c.at(F.nx, t), c.at(F.ny, t), c.at(F.nz, t));
        ch.facing = c.at(F.facing, t);
        ch.bodyYaw = c.at(F.bodyYaw, t);
        for (const k of ["edge", "carve", "lean", "speed", "airTime", "spinRate", "flipRate", "boardLift"]) ch[k] = c.at(F[k], t);
        const o = c.index(t) * NF;
        ch.grounded = c.f[o + F.grounded] > 0.5;
        ch.rail = c.f[o + F.rail] > 0.5 ? RAIL : null;
        ch.surface = SURFACES[c.f[o + F.surface]] || "powder";
        ch.weapon = c.f[o + F.weapon];
        ch.bail = c.f[o + F.bail];
        ch.trickActive = false;
        ch.streak01 = 0; // the radial smear belongs to the chase view
        // What happened between the last frame shown and this one.
        ch.pop = -1;
        ch.landImpact = ch.bailHit = ch.thud = ch.bermHop = 0;
        ch.perfect = false;
        ch.boostStart = false;
        if (this.dt > 0) {
            for (let i = c.index(this._from) + 1; i < c.n && c.t[i] <= t; i++) {
                const q = i * NF;
                ch.pop = Math.max(ch.pop, c.f[q + F.pop]);
                ch.landImpact = Math.max(ch.landImpact, c.f[q + F.landImpact]);
                ch.bailHit = Math.max(ch.bailHit, c.f[q + F.bailHit]);
                ch.thud = Math.max(ch.thud, c.f[q + F.thud]);
                ch.bermHop = Math.max(ch.bermHop, c.f[q + F.bermHop]);
                if (c.f[q + F.perfect]) ch.perfect = true;
                if (c.f[q + F.boostStart]) ch.boostStart = true;
            }
        }
        g.lifts.time = c.at(F.liftTime, t);
        g.trees._time += this.dt;
        // The forest re-sorts itself on a timer, which has to run while held.
        g.trees._sinceBuild += 1 / 60;
        g.post.time += this.dt;
    }

    /** In the draw phase: everything the recording drew, drawn again. */
    draw(camPos, quiet) {
        const g = this.game, c = this.clip, t = this.t, fig = g.figure;
        const i = c.index(t), j = Math.min(c.n - 1, i + 1);
        const u = c.t[j] > c.t[i] ? Math.max(0, Math.min(1, (t - c.t[i]) / (c.t[j] - c.t[i]))) : 0;

        // ---- the rider: bones, cloth, board
        const B = c.sizes.body, b = c.body;
        let p = i * B, q = j * B;
        const skin = fig.figure.skin;
        for (let k = 0; k < skin.length; k++) skin[k] = lerp(b[p + k], b[q + k], u);
        p += skin.length; q += skin.length;
        for (const panel of fig.panels) {
            const n = panel.count * 3, pos = panel.pos;
            for (let k = 0; k < n; k++) pos[k] = lerp(b[p + k], b[q + k], u);
            p += n; q += n;
        }
        boneWorlds(fig.figure);
        fig._uploadTransforms();
        const bm = g.board.mesh;
        bm.position.set(lerp(b[p], b[q], u), lerp(b[p + 1], b[q + 1], u), lerp(b[p + 2], b[q + 2], u));
        _qa.set(b[p + 3], b[p + 4], b[p + 5], b[p + 6]);
        _qb.set(b[q + 3], b[q + 4], b[q + 5], b[q + 6]);
        Quaternion.SlerpToRef(_qa, _qb, u, bm.rotationQuaternion);

        this._drawCrowd(t);
        this._drawBeast(i, j, u, camPos);

        // ---- the snow: his groove, the old tracks, what he throws
        this._ride(this.dt > 0 ? t : this._ridden);
        Object.getPrototypeOf(g.tracks).update.call(g.tracks);
        const ch = g.character;
        if (this.dt > 0) {
            Object.getPrototypeOf(g.wake)._edgeSpray.call(g.wake, this.dt);
            if (ch.bailHit > 0) burst(g.spray, ch, 60 + 120 * ch.bailHit, 3.5 + 3 * ch.bailHit);
            else if (ch.pop > 0.15) burst(g.spray, ch, 10 + 40 * ch.pop, 1.2 + 1.8 * ch.pop);
            else if (ch.landImpact > 4) burst(g.spray, ch, Math.min(110, ch.landImpact * 7), 1.4 + ch.landImpact * 0.16);
            else if (ch.thud > 0.1) burst(g.spray, ch, 12 + 40 * ch.thud, 1.5 + 2 * ch.thud);
        }

        // ---- the sound of it
        g.sfx.overs = g.sfx.runs = null;
        if (quiet) {
            ch.speed = ch.spinRate = ch.flipRate = 0;
            ch.grounded = true;
            ch.rail = null;
        }
        g.sfx.update(quiet ? 0 : this.dt, ch, QUIET, g.rig.camera.position, g.lifts.solids);

        const k = c.crowdIndex(t);
        for (const { e } of this._others) {
            const s = c.extra.get(e.name)?.[k];
            if (s) e.f.replay.load(s);
        }
    }

    /** Stamp the rider's line up to clip time `t`, in the steps it was ridden. */
    _ride(t) {
        const g = this.game, ch = g.character, c = this.clip;
        const loading = this.dt <= 0;
        if (loading) {
            // The lead-in, a few steps a frame while the screen is black.
            t = Math.min(this._ridden + 0.1, c.start + LEAD_IN, c.end);
            if (t <= this._ridden) return;
        }
        const update = Object.getPrototypeOf(g.contact).update;
        const keep = this.at.clone();
        const imp = ch.landImpact, hit = ch.bailHit;
        const n = Math.max(1, Math.min(8, Math.round((t - this._ridden) * 60)));
        const from = this._ridden;
        if (t < from || t - from > 0.15) g.contact.resetStroke();
        for (let k = 1; k <= n; k++) {
            const s = from + ((t - from) * k) / n;
            ch.position.set(c.at(F.x, s), c.at(F.y, s), c.at(F.z, s));
            ch.facing = c.at(F.facing, s);
            ch.speed = c.at(F.speed, s);
            ch.carve = c.at(F.carve, s);
            ch.grounded = c.f[c.index(s) * NF + F.grounded] > 0.5;
            ch.rail = c.f[c.index(s) * NF + F.rail] > 0.5 ? RAIL : null;
            ch.landImpact = k === n ? imp : 0;
            ch.bailHit = k === n ? hit : 0;
            update.call(g.contact, 1 / 60);
        }
        ch.position.copyFrom(keep);
        this._ridden = t;
    }

    _drawCrowd(t) {
        const g = this.game, c = this.clip;
        if (!c.cn) return;
        const S0 = c.sizes.crowd, slots = c.sizes.slots, per = S0 / slots;
        const i = c.crowdIndex(t), j = Math.min(c.cn - 1, i + 1);
        const u = Math.max(0, Math.min(1, (t - c.ct[i]) * CROWD_RATE));
        const out = g.npcs.crowd._tex, a = i * S0, b = j * S0;
        for (let s = 0; s < slots; s++) {
            const o = s * per;
            // The same rider in both samples: blend. Otherwise show the first.
            if (c.seeds[i * slots + s] === c.seeds[j * slots + s] && u > 0) {
                for (let k = o; k < o + per; k++) out[k] = lerp(c.crowd[a + k], c.crowd[b + k], u);
            } else {
                for (let k = o; k < o + per; k++) out[k] = c.crowd[a + k];
            }
        }
    }

    _drawBeast(i, j, u, camPos) {
        const c = this.clip, nodes = this._nodes, span = c.beastSpan;
        if (!nodes.length) return;
        const na = c.f[i * NF + F.beast], nb = c.f[j * NF + F.beast];
        const out = na > 0;
        nodes[0].setEnabled(out);
        if (!out) return;
        const v = nb === na ? u : 0;
        const w = c.nodes;
        for (let k = 0; k < Math.min(na, nodes.length); k++) {
            const p = i * span + k * NODE_F, q = j * span + k * NODE_F, n = nodes[k];
            n.position.set(lerp(w[p], w[q], v), lerp(w[p + 1], w[q + 1], v), lerp(w[p + 2], w[q + 2], v));
            if (n.rotationQuaternion) {
                _qa.set(w[p + 3], w[p + 4], w[p + 5], w[p + 6]);
                _qb.set(w[q + 3], w[q + 4], w[q + 5], w[q + 6]);
                Quaternion.SlerpToRef(_qa, _qb, v, n.rotationQuaternion);
            }
            if (k > 0) n.setEnabled(w[p + 7] > 0.5);
        }
    }

    /** Back to the live game. The rider and the rig stay held until `release`. */
    end() {
        if (!this.clip) return;
        this.unswap();
        const g = this.game;
        // All but the figure, which rests until the world moves again.
        for (const [o, k] of this._covered) if (o !== g.figure) delete o[k];
        this._covered = this._covered.filter(([o]) => o === g.figure);
        for (const e of this._others) if (e.live) e.e.f.replay.load(e.live);
        for (let i = this._undo.length - 1; i >= 0; i--) this._undo[i]();
        this._undo = null;
        this._others = null;
        this._restoreRider();
        this._restoreRig();
        g.figure._uploadTransforms();
        g.post.resetHistory();
        this.clip = null;
        this._home = 0;
    }

    /** True once the ground under the live rider is back. */
    home() {
        const g = this.game, hf = g.terrain.heightfield, p = g.character.position;
        this._home++;
        if (this._home > 600) return true;
        return !hf._busy && hf.covers(p.x, p.z, 40) && !g.trees._missing?.length && this._home > 3;
    }

    /** The world moves again this frame. */
    release() {
        for (const [o, k] of this._covered) delete o[k];
        this._covered.length = 0;
        this._restoreRider?.();
        this._restoreRig?.();
        this._restoreSpray?.();
        this._restoreClods?.();
        this._restoreRider = this._restoreRig = this._restoreSpray = null;
        this._restoreClods = null;
    }
}

/** Bone world matrices from the skinning ones, for what hangs off the hands. */
function boneWorlds(f) {
    const { skin: a, bind: b, world: o, joint } = f;
    for (let m = 0; m < o.length; m += 16) {
        for (let c = 0; c < 16; c += 4) {
            const x = b[m + c], y = b[m + c + 1], z = b[m + c + 2], w = b[m + c + 3];
            for (let r = 0; r < 4; r++) o[m + c + r] = a[m + r] * x + a[m + 4 + r] * y + a[m + 8 + r] * z + a[m + 12 + r] * w;
        }
        const k = (m / 16) * 3;
        joint[k] = o[m + 12]; joint[k + 1] = o[m + 13]; joint[k + 2] = o[m + 14];
    }
}

/** The ring of powder main.js throws for a jump, a landing or a bail. */
function burst(spray, ch, count, force) {
    const p = ch.position;
    for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2, r = 0.2 + Math.random() * 0.7;
        const out = force * (0.3 + Math.random() * 0.7);
        spray.emit(
            p.x + Math.cos(a) * r, p.y + 0.05 + Math.random() * 0.3, p.z + Math.sin(a) * r,
            Math.cos(a) * out + ch.velocity.x * 0.35, 0.8 + Math.random() * force * 0.8,
            Math.sin(a) * out + ch.velocity.z * 0.35,
            0.06 + Math.random() * 0.1, 0.8 + Math.random() * 1.4, 0, 3.5
        );
    }
}

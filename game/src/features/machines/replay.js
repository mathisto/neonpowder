/**
 * The machines in a replay (features/clips has the contract).
 *
 * Nothing live is touched: while a clip plays the live machines rest, and the
 * recorded ones are drawn from a second set of cats, cabins and helicopter that
 * no rider can meet. Giving back the live game is then a matter of a few
 * references.
 *
 * States come 20 times a second and the rider is played at 60, which at the
 * helicopter's speed is most of a meter apart. So each state knows the one after
 * it, and the pose is worked out in between on the lift clock, which the replay
 * sets to the moment shown.
 */

import { Cats } from "./cats.js";
import { Heli, ROTOR_RATE } from "./heli.js";
import { Body } from "./body.js";
import { HELI_BOXES } from "./meshes.js";

/** Gondola lines a state holds, and cabins near the rider whose pitch it holds. */
const LINES = 16;
const CABINS = 6;
const CABIN_NEAR = 70;
/** States further apart than this are not neighbors, s. */
const GAP = 0.2;
/** The helicopter does not move further than this between two states, m. */
const HOP = 8;
/** Filmed from further off than this, the gondola lines are looked up around the replay, m. */
const FAR = 100;

const lerp = (a, b, u) => a + (b - a) * u;
const turn = (a, b, u) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * u;
/** Between two places passed at these speeds, `h` seconds apart. */
function hermite(a, va, b, vb, h, u) {
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * h * va + (3 * u2 - 2 * u3) * b + (u3 - u2) * h * vb;
}

const blank = () => ({
    /** The lift clock at this moment, and the state after this one. */
    at: 0, next: null,
    cats: 0, beat: 0, sway: 0,
    lines: 0, line: new Array(LINES).fill(""), clock: new Float64Array(LINES),
    cabins: 0, cabin: new Array(CABINS).fill(""), pitch: new Float32Array(CABINS), ridden: "",
    heli: "away", kicker: null,
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitchUp: 0, roll: 0, rotor: 0,
    /** The chair held: its lift's key, its number and its tilt. */
    lift: "", chair: 0, tilt: 0,
    /** Set on the state saved as a replay begins: what the live game goes back to. */
    live: null,
});

/** The line from a to c through a box, with a hand's width round it. */
function crosses(a, c, q) {
    let u0 = 0, u1 = 1;
    for (const k of ["x", "y", "z"]) {
        const d = c[k] - a[k], lo = q[k + "0"] - 0.2 - a[k], hi = q[k + "1"] + 0.2 - a[k];
        if (Math.abs(d) < 1e-6) {
            if (lo > 0 || hi < 0) return false;
            continue;
        }
        u0 = Math.max(u0, Math.min(lo / d, hi / d));
        u1 = Math.min(u1, Math.max(lo / d, hi / d));
    }
    return u0 < u1;
}

export class Replay {
    /** @param {*} game @param {{ kit: any, cats: any, gondolas: any, heli: any, lights: any }} parts */
    constructor(game, parts) {
        this.game = game;
        Object.assign(this, parts);
        /** A clip is on, and the machines drawn are the recorded ones. */
        this.on = false;
        this.shown = { cats: new Cats(game, Infinity), heli: new Heli(game, parts.gondolas), cabins: { _pool: new Map(), cabins: [], time: 0, pitches: new Map(), ridden: "" } };
        this._hung = { L: null, c: 0, tilt: 0 };
        this._last = null;
        /** Where the live rider waits, and whether the gondola lines in reach are the replay's. */
        this._live = { x: 0, z: 0 };
        this._moved = false;
        this._was = new Body();
        this._a = { x: 0, y: 0, z: 0 };
        this._b = { x: 0, y: 0, z: 0 };
        this._line = (G) => {
            const s = this._to;
            if (!G.H || s.lines >= LINES) return;
            s.line[s.lines] = G.key;
            s.clock[s.lines++] = G.clock;
        };
    }

    /** The world is held for a replay, from the fade out to the ride going on. */
    get held() { return !!this.game.features.by.clips?.stage; }

    /** While the world is held but no clip is on: the lines around the live rider again, once their ground is back. */
    rest() {
        if (this._moved && !this.on) this.gondolas._gather(this.game.character.position);
    }

    /**
     * Whether the helicopter's body stood between `cam` and the point x, y, z at
     * time `t` of a clip. The film's director asks, to put the camera on the
     * rider's side.
     */
    hides(clip, t, cam, x, y, z) {
        const s = clip.extra.get("machines")?.[clip.crowdIndex(t)];
        if (!s || s.heli === "away" || Math.abs(s.x - x) > 14 || Math.abs(s.z - z) > 14) return false;
        const b = this._was;
        b.setEuler(s.x, s.y, s.z, s.yaw, s.pitchUp, s.roll);
        const a = b.into(cam.x, cam.y, cam.z, this._a), c = b.into(x, y, z, this._b);
        for (const q of HELI_BOXES) if (crosses(a, c, q)) return true;
        return false;
    }

    save(old) {
        const { gondolas, heli, lights, game } = this, { lifts } = game;
        const s = old || blank();
        s.at = lifts.time;
        s.next = null;
        s.cats = this.cats.time;
        s.beat = lights.time;
        s.sway = gondolas.time;
        s.lines = s.cabins = 0;
        this._to = s;
        gondolas.live.forEach(this._line);
        s.ridden = "";
        const p = game.character.position;
        for (const c of gondolas.cabins) {
            const m = c.body.m;
            if (c.ridden) s.ridden = c.key;
            if (s.cabins >= CABINS || Math.abs(m[14] - p.z) > CABIN_NEAR || Math.abs(m[12] - p.x) > CABIN_NEAR) continue;
            s.cabin[s.cabins] = c.key;
            s.pitch[s.cabins++] = c.pitch;
        }
        s.heli = heli.state;
        s.kicker = heli.kicker;
        s.x = heli.p.x; s.y = heli.p.y; s.z = heli.p.z;
        s.vx = heli.v.x; s.vy = heli.v.y; s.vz = heli.v.z;
        s.yaw = heli.yaw; s.pitchUp = heli.pitch; s.roll = heli.roll; s.rotor = heli.rotor;
        const h = lifts.hung;
        s.lift = h ? h.L.key : "";
        if (h) { s.chair = h.c; s.tilt = h.tilt; }
        s.live = null;
        if (this.held) {
            s.live = { hung: h };
            this.on = true;
            this._live.x = p.x;
            this._live.z = p.z;
        } else {
            if (this._last && this._last !== s) this._last.next = s;
            this._last = s;
        }
        return s;
    }

    load(s) {
        const { game, lights, shown, kit } = this, { lifts } = game;
        if (s.live) {
            lifts.hung = s.live.hung;
            lights.time = s.beat;
            this.on = false;
            return;
        }
        const n = s.next && s.next.at > s.at && s.next.at - s.at < GAP ? s.next : null;
        const h = n ? n.at - s.at : 0;
        const past = Math.max(0, Math.min(n ? h : 0.06, lifts.time - s.at)), u = n ? past / h : 0;
        const pb = game.features.by.clips.playback, dt = pb.dt, p = game.character.position;

        // The best of a run plays from wherever the run ended.
        if (this._moved || Math.hypot(p.x - this._live.x, p.z - this._live.z) > FAR) {
            this._moved = true;
            this.gondolas._gather(p);
        }
        shown.cats.time = s.cats + past;
        shown.cats.pre(0, p);
        this._cabins(s, n, u, past, p);
        this._heli(s, n, u, h, past);
        // The lifts draw the held chair before this runs, so it is a frame late.
        const L = s.lift ? lifts.active.get(s.lift) : null;
        lifts.hung = L ? this._hung : null;
        if (L) {
            this._hung.L = L;
            this._hung.c = s.chair;
            this._hung.tilt = n && n.lift === s.lift && n.chair === s.chair ? lerp(s.tilt, n.tilt, u) : s.tilt;
        }

        kit.begin(this.game.rig.camera);
        shown.cats.draw(dt, kit, game.rig.camera.position);
        this.gondolas.draw(kit, shown.cabins.cabins);
        shown.heli.draw(dt, kit);
        kit.end();
        lights.time = s.beat + past;
        lights.draw(0, shown.cats, shown.heli);
    }

    _cabins(s, n, u, past, p) {
        const to = this.shown.cabins;
        to.time = s.sway + past;
        to.ridden = s.ridden;
        to.cabins.length = 0;
        to.pitches.clear();
        for (let i = 0; i < s.cabins; i++) {
            const j = n ? n.cabin.indexOf(s.cabin[i]) : -1;
            to.pitches.set(s.cabin[i], j >= 0 && j < n.cabins ? lerp(s.pitch[i], n.pitch[j], u) : s.pitch[i]);
        }
        for (let i = 0; i < s.lines; i++) {
            const G = this.gondolas.live.get(s.line[i]);
            if (!G?.H) continue;
            const j = n ? n.line.indexOf(s.line[i]) : -1;
            this.gondolas._cabins(G, 0, p, j >= 0 && j < n.lines ? lerp(s.clock[i], n.clock[j], u) : s.clock[i] + past, to);
        }
    }

    _heli(s, n, u, h, past) {
        const o = this.shown.heli;
        o.state = s.heli;
        if (!o.here) return;
        const near = n && n.heli !== "away" && Math.hypot(n.x - s.x, n.y - s.y, n.z - s.z) < HOP;
        o.kicker = s.kicker;
        for (const k of ["x", "y", "z"]) {
            const v = "v" + k;
            o.p[k] = near ? hermite(s[k], s[v], n[k], n[v], h, u) : s[k] + s[v] * past;
            o.v[k] = near ? lerp(s[v], n[v], u) : s[v];
        }
        o.yaw = near ? turn(s.yaw, n.yaw, u) : s.yaw;
        o.pitch = near ? lerp(s.pitchUp, n.pitchUp, u) : s.pitchUp;
        o.roll = near ? lerp(s.roll, n.roll, u) : s.roll;
        o.rotor = (s.rotor + past * ROTOR_RATE) % (Math.PI * 2);
        o.body.fresh = false;
        o.body.setEuler(o.p.x, o.p.y, o.p.z, o.yaw, o.pitch, o.roll);
    }
}

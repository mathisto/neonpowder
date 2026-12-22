/**
 * What a replay is made of: a ring of the last RING seconds, and clips cut
 * from it.
 *
 * A sample is what was on screen, not what caused it: the rider's bone
 * matrices and cloth nodes, the board, the other riders' pose texture, the
 * beast's parts, and the few numbers the snow, the sound and the lights need.
 * Playing one back therefore cannot drift from what happened.
 *
 * Everything is allocated once. The rider goes in at 60 Hz, the crowd at 20.
 * Sizes are in docs/features/clips.md; `bytes` adds them up.
 */

export const RATE = 60;
export const CROWD_RATE = 20;
/** Seconds the ring holds, and the longest clip cut from it. */
export const RING = 12;
export const CLIP_MAX = 10;

/** Scalars in a sample, by name. */
const NAMES = [
    "x", "y", "z", "vx", "vy", "vz", "facing", "nx", "ny", "nz", "edge", "carve", "lean", "speed",
    "grounded", "rail", "airTime", "surface", "spinRate", "flipRate", "boardLift", "bail", "weapon", "bodyYaw",
    // Things that last one frame: the strongest since the last sample.
    "pop", "landImpact", "bailHit", "thud", "perfect", "bermHop", "boostStart",
    // Clocks that move the scenery, and the live camera.
    "liftTime", "cx", "cy", "cz", "crx", "cry", "crz", "fov", "beast",
];
export const F = Object.fromEntries(NAMES.map((n, i) => [n, i]));
export const NF = NAMES.length;
export const SURFACES = ["powder", "groomed", "track", "whale"];
/** The beast's nodes a sample can hold, and the floats each takes. */
const NODES = 40, NODE_F = 8;

/** A run of samples: the ring, or a clip cut from it. */
class Tape {
    constructor(seconds, sizes) {
        this.cap = Math.ceil(seconds * RATE) + 2;
        this.crowdCap = Math.ceil(seconds * CROWD_RATE) + 2;
        this.sizes = sizes;
        this.t = new Float64Array(this.cap);
        this.f = new Float32Array(this.cap * NF);
        this.body = new Float32Array(this.cap * sizes.body);
        this.nodes = new Float32Array(this.cap * NODES * NODE_F);
        this.ct = new Float64Array(this.crowdCap);
        this.crowd = new Float32Array(this.crowdCap * sizes.crowd);
        /** Who sat in each crowd slot, so a slot handed to a new rider is not blended across the hill. */
        this.seeds = new Float64Array(this.crowdCap * sizes.slots);
        /** Other features' states, by name: arrays of whatever their `save` returned. */
        this.extra = new Map();
        this.lent = new Uint8Array(this.crowdCap);
        this.clear();
    }

    clear() {
        this.n = 0; // samples written since the last clear
        this.cn = 0;
    }

    get bytes() {
        let b = 0;
        for (const k of ["t", "f", "body", "nodes", "ct", "crowd", "seeds"]) b += this[k].byteLength;
        return b;
    }
}

export class Recorder {
    /** @param {any} game */
    constructor(game) {
        this.game = game;
        const fig = game.figure, crowd = game.npcs.crowd;
        this.skinN = fig.figure.skin.length;
        this.sizes = {
            body: this.skinN + fig.panels.reduce((a, p) => a + p.count * 3, 0) + 7,
            crowd: crowd._tex.length,
            slots: crowd.puppets.length,
        };
        this.ring = new Tape(RING, this.sizes);
        /** Game seconds since the page loaded. */
        this.time = 0;
        this._next = 0;
        this._nextCrowd = 0;
        this._acc = new Float32Array(NF);
        this._resetAcc();
        this._job = null;
        /** Milliseconds the last call took, eased, for the docs and the checks. */
        this.ms = 0;
    }

    get bytes() {
        return this.ring.bytes;
    }

    _resetAcc() {
        this._acc.fill(0);
        this._acc[F.pop] = -1;
    }

    /** The beast's nodes, whatever parts it has today. */
    static beastNodes(hound) {
        return hound?.root ? [hound.root, ...(hound.meshes || [])].slice(0, NODES) : [];
    }

    /**
     * Once a frame while the game runs, when everything has moved and been
     * posed. One-frame events are kept from the frames between samples.
     */
    frame(dt) {
        const t0 = performance.now();
        const ch = this.game.character, a = this._acc;
        this.time += dt;
        a[F.pop] = Math.max(a[F.pop], ch.pop);
        a[F.landImpact] = Math.max(a[F.landImpact], ch.landImpact);
        a[F.bailHit] = Math.max(a[F.bailHit], ch.bailHit);
        a[F.thud] = Math.max(a[F.thud], ch.thud || 0);
        a[F.bermHop] = Math.max(a[F.bermHop], ch.bermHop);
        if (ch.perfect) a[F.perfect] = 1;
        if (ch.boostStart) a[F.boostStart] = 1;
        if (this.time >= this._next) {
            this._next = Math.max(this._next + 1 / RATE, this.time + 0.4 / RATE);
            this._sample();
            this._resetAcc();
        }
        if (this.time >= this._nextCrowd) {
            this._nextCrowd = Math.max(this._nextCrowd + 1 / CROWD_RATE, this.time + 0.4 / CROWD_RATE);
            this._sampleCrowd();
        }
        this._copySome(40);
        this.ms += (performance.now() - t0 - this.ms) * 0.05;
    }

    _sample() {
        const g = this.game, ch = g.character, r = this.ring;
        const p = ch.position;
        // Moved to another place (a new run, a respawn): what came before is
        // not the same moment.
        if (r.n > 0) {
            const q = ((r.n - 1) % r.cap) * NF;
            const jump = Math.hypot(p.x - r.f[q + F.x], p.z - r.f[q + F.z]);
            if (jump > 6 + ch.speed * 0.2) {
                this.flush();
                r.clear();
            }
        }
        const i = r.n % r.cap;
        r.t[i] = this.time;
        const f = r.f, o = i * NF;
        for (let k = F.pop; k <= F.boostStart; k++) f[o + k] = this._acc[k];
        const v = ch.velocity, n = ch.boardNormal, cam = g.rig.camera;
        f[o] = p.x; f[o + 1] = p.y; f[o + 2] = p.z;
        f[o + 3] = v.x; f[o + 4] = v.y; f[o + 5] = v.z;
        f[o + F.facing] = ch.facing;
        f[o + F.nx] = n.x; f[o + F.ny] = n.y; f[o + F.nz] = n.z;
        f[o + F.edge] = ch.edge; f[o + F.carve] = ch.carve; f[o + F.lean] = ch.lean; f[o + F.speed] = ch.speed;
        f[o + F.grounded] = ch.grounded ? 1 : 0;
        f[o + F.rail] = ch.rail ? 1 : 0;
        f[o + F.airTime] = ch.airTime;
        f[o + F.surface] = Math.max(0, SURFACES.indexOf(ch.surface));
        f[o + F.spinRate] = ch.spinRate; f[o + F.flipRate] = ch.flipRate;
        f[o + F.boardLift] = ch.boardLift; f[o + F.bail] = ch.bail;
        f[o + F.weapon] = ch.weapon | 0; f[o + F.bodyYaw] = ch.bodyYaw;
        f[o + F.liftTime] = g.lifts.time;
        f[o + F.cx] = cam.position.x; f[o + F.cy] = cam.position.y; f[o + F.cz] = cam.position.z;
        f[o + F.crx] = cam.rotation.x; f[o + F.cry] = cam.rotation.y; f[o + F.crz] = cam.rotation.z;
        f[o + F.fov] = cam.fov;

        // The body: bones, cloth, board.
        const b = r.body;
        let w = i * this.sizes.body;
        b.set(g.figure.figure.skin, w);
        w += this.skinN;
        for (const panel of g.figure.panels) {
            b.set(panel.pos, w);
            w += panel.count * 3;
        }
        const bp = g.board.mesh.position, bq = g.board.mesh.rotationQuaternion;
        b[w] = bp.x; b[w + 1] = bp.y; b[w + 2] = bp.z;
        b[w + 3] = bq ? bq.x : 0; b[w + 4] = bq ? bq.y : 0; b[w + 5] = bq ? bq.z : 0; b[w + 6] = bq ? bq.w : 1;

        // The beast, when it is out.
        const h = g.hound, out = h?.root?.isEnabled?.() ? 1 : 0;
        let count = 0;
        if (out) {
            if (!this._nodes || this._nodes.length !== Math.min(NODES, 1 + h.meshes.length)) this._nodes = Recorder.beastNodes(h);
            count = this._nodes.length;
            for (let k = 0, q = i * NODES * NODE_F; k < count; k++, q += NODE_F) {
                const m = this._nodes[k], s = m.position, e = m.rotationQuaternion;
                r.nodes[q] = s.x; r.nodes[q + 1] = s.y; r.nodes[q + 2] = s.z;
                if (e) { r.nodes[q + 3] = e.x; r.nodes[q + 4] = e.y; r.nodes[q + 5] = e.z; r.nodes[q + 6] = e.w; }
                else { r.nodes[q + 3] = r.nodes[q + 4] = r.nodes[q + 5] = 0; r.nodes[q + 6] = 1; }
                r.nodes[q + 7] = m.isEnabled(false) ? 1 : 0;
            }
        }
        f[o + F.beast] = count;
        r.n++;
    }

    _sampleCrowd() {
        const g = this.game, r = this.ring;
        const i = r.cn % r.crowdCap;
        r.ct[i] = this.time;
        r.crowd.set(g.npcs.crowd._tex, i * this.sizes.crowd);
        const s = i * this.sizes.slots;
        r.seeds.fill(-1, s, s + this.sizes.slots);
        for (const n of g.npcs.riders) r.seeds[s + n.puppet.slot] = n.seed;
        // Whatever other features need to show their part again.
        for (const e of g.features.list) {
            const rp = e.f.replay;
            if (!rp?.save || !rp.load) continue;
            let list = r.extra.get(e.name);
            if (!list) r.extra.set(e.name, (list = new Array(r.crowdCap).fill(null)));
            list[i] = rp.save(r.lent[i] ? null : list[i]) ?? null;
        }
        r.lent[i] = 0;
        r.cn++;
    }

    /** Seconds of history behind the present moment. */
    get held() {
        const r = this.ring;
        if (!r.n) return 0;
        const first = Math.max(0, r.n - r.cap + 1);
        return this.time - r.t[first % r.cap];
    }

    /**
     * Cut the last `seconds` into `clip`, a slice a frame so it costs nothing
     * to notice. `flush()` finishes it at once.
     */
    cut(clip, seconds) {
        this.flush();
        const r = this.ring;
        const from = this.time - Math.min(seconds, CLIP_MAX);
        let a = Math.max(0, r.n - r.cap + 1);
        while (a < r.n - 1 && r.t[a % r.cap] < from) a++;
        let c = Math.max(0, r.cn - r.crowdCap + 1);
        while (c < r.cn - 1 && r.ct[(c + 1) % r.crowdCap] <= r.t[a % r.cap]) c++;
        clip.clear();
        clip.albedo.set(this.game.npcs.crowd._albedo);
        clip.start = r.t[a % r.cap];
        clip.end = r.t[(r.n - 1) % r.cap];
        this._job = { clip, a, end: Math.min(r.n, a + clip.cap), c, cend: Math.min(r.cn, c + clip.crowdCap) };
    }

    flush() {
        if (this._job) this._copySome(1e9);
    }

    _copySome(n) {
        const j = this._job;
        if (!j) return;
        const { clip } = j, r = this.ring, S = this.sizes, NN = NODES * NODE_F;
        for (let k = 0; k < n && j.a < j.end; k++, j.a++) {
            const s = j.a % r.cap, d = clip.n++;
            clip.t[d] = r.t[s];
            clip.f.set(r.f.subarray(s * NF, s * NF + NF), d * NF);
            clip.body.set(r.body.subarray(s * S.body, (s + 1) * S.body), d * S.body);
            clip.nodes.set(r.nodes.subarray(s * NN, (s + 1) * NN), d * NN);
        }
        for (let k = 0; k * 3 < n && j.c < j.cend; k++, j.c++) {
            const s = j.c % r.crowdCap, d = clip.cn++;
            clip.ct[d] = r.ct[s];
            clip.crowd.set(r.crowd.subarray(s * S.crowd, (s + 1) * S.crowd), d * S.crowd);
            clip.seeds.set(r.seeds.subarray(s * S.slots, (s + 1) * S.slots), d * S.slots);
            // The clip keeps the ring's own state objects, so the ring must
            // not write over them: `lent` makes its next save start afresh.
            for (const [name, list] of r.extra) {
                let to = clip.extra.get(name);
                if (!to) clip.extra.set(name, (to = new Array(clip.crowdCap).fill(null)));
                to[d] = list[s];
            }
            r.lent[s] = 1;
        }
        if (j.a >= j.end && j.c >= j.cend) this._job = null;
    }

    makeClip() {
        const c = new Clip(CLIP_MAX + 0.2, this.sizes);
        c.skinN = this.skinN;
        return c;
    }
}

/** A clip: a tape read by time. */
export class Clip extends Tape {
    constructor(seconds, sizes) {
        super(seconds, sizes);
        this.start = 0;
        this.end = 0;
        /** What it shows: { kind, title, points, stats, weight, t0, t1 } (see moments.js). */
        this.info = null;
        this.albedo = new Float32Array(sizes.slots * 32);
    }

    /** Index of the last sample at or before `t`. */
    index(t) {
        const T = this.t, n = this.n;
        if (n < 2) return 0;
        let i = Math.max(0, Math.min(n - 2, Math.floor((t - T[0]) * RATE)));
        while (i > 0 && T[i] > t) i--;
        while (i < n - 2 && T[i + 1] <= t) i++;
        return i;
    }

    crowdIndex(t) {
        const T = this.ct, n = this.cn;
        let i = Math.max(0, Math.min(n - 1, Math.floor((t - T[0]) * CROWD_RATE)));
        while (i > 0 && T[i] > t) i--;
        while (i < n - 1 && T[i + 1] <= t) i++;
        return i;
    }

    /** One scalar at time `t`, blended (angles the short way round). */
    at(k, t) {
        const i = this.index(t), j = Math.min(this.n - 1, i + 1);
        const a = this.f[i * NF + k], b = this.f[j * NF + k];
        const u = this.t[j] > this.t[i] ? Math.max(0, Math.min(1, (t - this.t[i]) / (this.t[j] - this.t[i]))) : 0;
        if (k === F.facing || k === F.bodyYaw || k === F.cry) return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * u;
        return a + (b - a) * u;
    }

    get beastSpan() {
        return NODES * NODE_F;
    }
}
export { NODE_F };

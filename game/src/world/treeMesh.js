/**
 * The conifers: six kinds of tree, bough by bough, and the meshes that carry
 * them.
 *
 * A tree is a trunk and up to ninety boughs. A bough is a card cut from the maps
 * that art/trees/build.py makes in Blender, bent by the vertex shader into an
 * arc that leaves the trunk, reaches out and hangs, cupped so its sides droop.
 * `treeData` holds what tells one kind from another: where each bough grows, how
 * long it is, how it hangs, which card it wears. The mesh itself is the same for
 * every tree, so the whole forest near the camera is one draw.
 *
 * Units: the tree is one unit tall, y from just under the ground to the tip
 * at 1, x and z in the same units. The vertex shader scales each instance to
 * its height and width, turns it, leans it and puts its foot on the snow.
 */

/** Crown shape, shared with the CPU so brushing the branches matches the mesh. */
export const CROWN_BASE = 0.13;
export const CROWN_R = 0.215;
export const TRUNK_R = 0.019;

/** Crown radius (units of height) at relative height t, before width scaling. */
export function crownRadius(t) {
    if (t < CROWN_BASE - 0.06 || t > 1) return 0;
    return CROWN_R * Math.pow(Math.max(0, 1 - Math.max(t, CROWN_BASE)), 0.9) + 0.02;
}

/** Texels across `treeData`: the boughs, then the trunk. */
export const BOUGH_MAX = 96;
export const DATA_W = BOUGH_MAX + 1;

/** Kinds of tree. The gate trees of a tree run are SPRUCE, so the lights have boughs to sit on. */
export const FIR = 0, SPRUCE = 1, FLAG = 2, YOUNG = 3, GHOST = 4, SNAG = 5;
export const KINDS = 6;

/** Cards in the maps. */
const LOADED = 0, LADEN = 1, DUSTED = 2, BARE = 3;

const mix = (a, b, t) => a + (b - a) * t;
const pick = (r, list) => list[Math.min(list.length - 1, Math.floor(r * list.length))];

/**
 * What makes each kind. `n` boughs (without the leader's), from `y0` to `y1` up
 * the trunk, crowding toward the top by `crowd` and gathered in whorls by `whorl`. `R` is the crown's radius as a
 * share of `crownRadius`; `taper` over 1 narrows it to a spire. `rise` and `bend`
 * (radians, foot then top): how a bough leaves the trunk and how far it turns
 * down on the way out. `wide` is width over length. `rag`: how uneven the lengths.
 */
const SPECS = [
    { // A tall subalpine fir: a spire with short boughs that hang like shingles.
        n: 87, y0: 0.045, y1: 0.965, crowd: 1.75, whorl: 0.25, R: 0.82, taper: 0.92, rise: [-0.10, 0.55], bend: [0.95, 1.35],
        wide: [1.15, 1.45], cup: 0.85, rag: 0.20, cards: [LOADED, LADEN, LADEN, DUSTED], girth: 0.9, top: 1,
    },
    { // A spruce: full skirts, boughs that sweep down and out.
        n: 84, y0: 0.04, y1: 0.955, crowd: 1.7, whorl: 0.35, R: 1.04, taper: 0.95, rise: [0.0, 0.60], bend: [0.75, 1.30],
        wide: [1.05, 1.3], cup: 0.7, rag: 0.14, cards: [LADEN, LOADED, LADEN, LADEN, DUSTED], girth: 0.95, top: 1,
    },
    { // Up in the wind: thin, one-sided, the weather side stripped.
        n: 62, y0: 0.09, y1: 0.96, crowd: 1.5, whorl: 0.3, R: 0.92, taper: 0.75, rise: [0.0, 0.40], bend: [0.7, 1.0],
        wide: [1.0, 1.3], cup: 0.65, rag: 0.34, cards: [LADEN, DUSTED, LADEN, BARE], girth: 1.05, top: 1, flag: true,
    },
    { // Young: few tiers, fat pillows, boughs that still reach up.
        n: 58, y0: 0.05, y1: 0.95, crowd: 1.55, whorl: 0.4, R: 1.08, taper: 0.95, rise: [0.25, 0.85], bend: [1.1, 1.4],
        wide: [1.2, 1.5], cup: 0.8, rag: 0.14, cards: [LOADED, LOADED, LADEN], girth: 0.7, top: 1,
    },
    { // A snow ghost: rime and snow have closed it in, boughs pressed to the trunk.
        n: 87, y0: 0.05, y1: 0.97, crowd: 1.45, whorl: 0.15, R: 0.82, taper: 0.62, rise: [-0.10, 0.35], bend: [1.15, 1.5],
        wide: [1.25, 1.55], cup: 0.8, rag: 0.22, cards: [LOADED], girth: 1.6, top: 1,
    },
    { // A snag: dead, broken off short, a few stubs with a line of snow.
        n: 24, y0: 0.16, y1: 0.80, crowd: 0.9, whorl: 0.3, R: 0.80, taper: 0.5, rise: [-0.15, 0.35], bend: [0.35, 0.5],
        wide: [0.9, 1.1], cup: 0.15, rag: 0.75, cards: [BARE], girth: 1.5, top: 0.84, dead: true,
    },
];

/** Deterministic noise for the models themselves. */
function rnd(a, b) {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
}

/**
 * The boughs of one kind, best first: any first part of the list is spread over
 * the whole tree, because a far tree draws only that part (`treeKeep`).
 * @returns {{ y: number, turn: number, len: number, wide: number, rise: number, bend: number, cup: number, card: number }[]}
 */
export function boughs(kind) {
    const s = SPECS[kind];
    const list = [];
    for (let i = 0; i < s.n; i++) {
        const f = (i + 0.5) / s.n;
        const t = 1 - Math.pow(1 - f, s.crowd);
        // Whorls, not a spiral staircase: five or so boughs start close together.
        const whorl = Math.round(t * (s.n / 5)) / (s.n / 5);
        const y = mix(s.y0, s.y1, mix(t, Math.min(1, whorl), s.whorl));
        // The golden angle never stacks one bough on another.
        let turn = i * 2.39996 + 0.5 * (rnd(i, kind + 20) - 0.5);
        const envelope = CROWN_R * Math.pow(1 - y, s.taper) + 0.024;
        let len = envelope * s.R * (1 + s.rag * 2 * (rnd(i, kind + 30) - 0.62));
        let card = pick(rnd(i, kind + 40), s.cards);
        // The skirts carry the most: what slides off the rest lands on them.
        if (y < 0.24 && card === DUSTED) card = LADEN;
        const rise = mix(s.rise[0], s.rise[1], Math.pow(t, 1.3)) + 0.16 * (rnd(i, kind + 50) - 0.5);
        const bend = mix(s.bend[0], s.bend[1], t);
        if (s.flag) {
            // -x is the weather side: trees.js turns the kind to the wind.
            const lee = Math.cos(turn);
            len *= mix(0.30, 1.12, Math.max(0, Math.min(1, 0.55 + 0.75 * lee)));
            turn -= 0.45 * Math.sin(turn);
            if (lee < -0.3) card = BARE;
        }
        // An arc is shorter across than along: lengths are given as reach.
        const reach = (Math.sin(rise) - Math.sin(rise - bend)) / bend;
        list.push({
            y, turn, len: len / Math.max(0.6, reach), wide: mix(s.wide[0], s.wide[1], rnd(i, kind + 60)) * mix(1, 1.15, t),
            rise, bend, cup: s.cup, card,
        });
    }
    // Bit-reversed: every first part has all heights and, since the golden angle is
    // not a power of two, all sides. (Sorting by the golden ratio picks one side.)
    const rev = (i) => { let v = 0; for (let b = 0; b < 7; b++) v = v * 2 + ((i >> b) & 1); return v; };
    const order = list.map((b, i) => [rev(i), b]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
    if (!s.dead) {
        // The leader: slim sprays up the last of the trunk, so the tip is a brush.
        for (let i = 0; i < 3; i++) {
            order.unshift({
                y: 0.915 + 0.012 * i, turn: i * 1.05 + kind, len: 0.085, wide: kind === GHOST ? 0.9 : 0.5,
                rise: 1.57, bend: 0.06, cup: 0.5, card: kind === GHOST || kind === YOUNG ? LOADED : LADEN,
            });
        }
    }
    return order;
}

/** `treeData`: DATA_W x 2 * KINDS texels of four floats. Layout in lib/treeInstance.wgsl. */
export function buildTreeData() {
    const d = new Float32Array(DATA_W * KINDS * 2 * 4);
    for (let k = 0; k < KINDS; k++) {
        const s = SPECS[k], list = boughs(k);
        const a = k * 2 * DATA_W * 4, b = a + DATA_W * 4;
        list.forEach((q, i) => {
            d.set([q.y, q.turn, q.len, q.wide], a + i * 4);
            d.set([q.rise, q.bend, q.cup, q.card], b + i * 4);
        });
        d.set([s.girth, s.top, CROWN_R * s.R, list.length], a + BOUGH_MAX * 4);
        d.set([s.dead ? 0.95 : 0.5, 0, 0, 0], b + BOUGH_MAX * 4);
    }
    return d;
}

/** Meshes: near, middle, and the few wide cards that cast a near tree's shadow. */
const LODS = [
    { boughs: 90, across: 6, out: 5, trunk: 8, ribbon: true },
    { boughs: 60, across: 2, out: 3, trunk: 5, ribbon: true },
    { boughs: 36, across: 2, out: 2, trunk: 4, ribbon: false },
];

/**
 * The cards, trunk and tape of one level of detail.
 * @param {number} lod 0 near, 1 middle, 2 shadow
 * @returns {{ positions: number[], part: number[], indices: number[], triangles: number }}
 */
export function buildTree(lod) {
    const s = LODS[lod];
    const pos = [], part = [], idx = [];
    for (let i = 0; i < s.boughs; i++) {
        const base = pos.length / 3;
        for (let v = 0; v <= s.out; v++) {
            for (let u = 0; u <= s.across; u++) {
                pos.push((u / s.across) * 2 - 1, v / s.out, i);
                part.push(1);
            }
        }
        const w = s.across + 1;
        for (let v = 0; v < s.out; v++) {
            for (let u = 0; u < s.across; u++) {
                const a = base + v * w + u;
                // Split along the ribs, so both sides of the cup fold alike.
                if (u < s.across / 2) idx.push(a, a + 1, a + w + 1, a, a + w + 1, a + w);
                else idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
            }
        }
    }
    // A small closed pillow follows the same bough frame as the needle cards.
    // The first part of the bit-reversed list spans the whole crown. Only the
    // nearest band and its shadow proxy carry these; the shader folds them
    // flat beyond 15 m and on branches with no substantial snow load.
    if (lod !== 1) for (let i = 0; i < 16; i++) snowPillow(pos, part, idx, i, lod === 0 ? 24 : 12, lod === 0 ? 8 : 6);
    tube(pos, part, idx, [-0.07, 0.03, 0.3, 0.65, 1], () => 1, s.trunk, 0);
    // Tape round the trunk at chest height, just proud of the bark. The shader
    // shows it only on trees that carry a color; elsewhere it folds away.
    if (s.ribbon) tube(pos, part, idx, [0.11, 0.135], () => 1.25, s.trunk, 3);
    return { positions: pos, part, indices: idx, triangles: idx.length / 3 };
}

/** Closed snow, encoded in the existing streams: part - 2 is height/bough length. */
function snowPillow(pos, part, idx, branch, along, around) {
    const first = pos.length / 3;
    pos.push(0, 0, branch); part.push(2);
    for (let j = 1; j < along; j++) {
        const v = j / along * 0.94;
        for (let a = 0; a < around; a++) {
            const angle = a / around * Math.PI * 2, y = Math.sin(angle);
            pos.push(Math.cos(angle), v, branch);
            part.push(2 + y * (y > 0 ? 0.057 : 0.008));
        }
    }
    const last = pos.length / 3;
    pos.push(0, 0.94, branch); part.push(2);
    for (let a = 0; a < around; a++) {
        const b = (a + 1) % around;
        idx.push(first, first + 1 + b, first + 1 + a);
        for (let j = 0; j < along - 2; j++) {
            const p = first + 1 + j * around;
            idx.push(p + a, p + b, p + around + b, p + a, p + around + b, p + around + a);
        }
        const p = first + 1 + (along - 2) * around;
        idx.push(p + a, p + b, last);
    }
}

function tube(pos, part, idx, ys, radius, sides, id) {
    const base = pos.length / 3, n = ys.length;
    for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        for (const y of ys) {
            pos.push(Math.cos(a) * radius(y), y, Math.sin(a) * radius(y));
            part.push(id);
        }
    }
    for (let i = 0; i < sides; i++) {
        for (let r = 0; r < n - 1; r++) {
            const a = base + i * n + r, b = a + n;
            idx.push(a, b, b + 1, a, b + 1, a + 1);
        }
    }
}

// ------------------------------------------------------------ decorations
/**
 * Decorations are drawn in metres for a tree this tall, and scaled with
 * the tree, so a small pine gets small bulbs.
 */
export const DECOR_REF_H = 9;

function norm3(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
}

/**
 * A solid of revolution round axis `d` from `base`: `profile` is a list of
 * [distance along the axis, radius] pairs, in metres.
 */
function lathe(g, anchor, aux, base, d, profile, sides) {
    const up = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = norm3([d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]);
    const v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const first = g.pos.length / 3;
    const n = profile.length;
    for (let i = 0; i < n; i++) {
        const [t, r] = profile[i];
        // The outline's normal in the (axis, radius) plane, from its neighbors.
        const p0 = profile[Math.max(0, i - 1)], p1 = profile[Math.min(n - 1, i + 1)];
        const dt = p1[0] - p0[0], dr = p1[1] - p0[1];
        const nl = Math.hypot(dt, dr) || 1;
        const na = -dr / nl, nr = dt / nl;
        for (let k = 0; k <= sides; k++) {
            const a = (k / sides) * Math.PI * 2;
            const ca = Math.cos(a), sa = Math.sin(a);
            const rx = u[0] * ca + v[0] * sa, ry = u[1] * ca + v[1] * sa, rz = u[2] * ca + v[2] * sa;
            g.pos.push(base[0] + d[0] * t + rx * r, base[1] + d[1] * t + ry * r, base[2] + d[2] * t + rz * r);
            const nn = norm3([d[0] * na + rx * nr, d[1] * na + ry * nr, d[2] * na + rz * nr]);
            g.nrm.push(nn[0], nn[1], nn[2]);
            g.anc.push(...anchor);
            g.aux.push(...aux);
        }
    }
    for (let i = 0; i < n - 1; i++) {
        for (let k = 0; k < sides; k++) {
            const a = first + i * (sides + 1) + k, b = a + sides + 1;
            g.idx.push(a, b, b + 1, a, b + 1, a + 1);
        }
    }
}

/** The tree-top star, in a plane facing +z; the shader turns it to the camera. */
function star(g, size) {
    const rim = [];
    for (let i = 0; i < 10; i++) {
        const a = Math.PI / 2 + (i / 10) * Math.PI * 2;
        const r = (i % 2 === 0 ? 0.36 : 0.15) * size;
        rim.push([Math.cos(a) * r, 0.24 * size + Math.sin(a) * r, 0]);
    }
    const anchor = [0, 1, -1];
    const aux = [6, 0, 0, 0];
    for (const side of [1, -1]) {
        const apex = [0, 0.24 * size, 0.08 * size * side];
        for (let i = 0; i < 10; i++) {
            const p = rim[i], q = rim[(i + 1) % 10];
            const e1 = [p[0] - apex[0], p[1] - apex[1], p[2] - apex[2]];
            const e2 = [q[0] - apex[0], q[1] - apex[1], q[2] - apex[2]];
            let n = norm3([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
            if (n[2] * side < 0) n = [-n[0], -n[1], -n[2]];
            const at = g.pos.length / 3;
            for (const w of [apex, p, q]) {
                g.pos.push(w[0], w[1], w[2]);
                g.nrm.push(n[0], n[1], n[2]);
                g.anc.push(...anchor);
                g.aux.push(...aux);
            }
            g.idx.push(at, at + 1, at + 2);
        }
    }
}

/** Strand order of the bulb colors: red, green, amber, blue, warm white. */
const STRAND = [1, 2, 4, 3, 0];

/**
 * Christmas decorations for one level of detail of the spruce: string-light
 * bulbs along its boughs, glass baubles hanging under their tips, and a star on
 * the leader. trees.js draws them as their own thin-instanced mesh, for decorated
 * trees only.
 *
 * Vertex `anchor` = (across, out, bough), a place on a card, or bough -1 for the
 * tip of the tree: the shader finds it as it finds the card's own vertices, so
 * the decorations ride the same droop, lean and sway. `position` and `normal` are
 * an offset in metres for a DECOR_REF_H tree, turned by the tree's yaw and scaled
 * to its height. `aux` = (part, color, ball radius, phase): parts 4 bulb, 5 bauble, 6
 * star; bulb colors 0 warm white, 1 red, 2 green, 3 blue, 4 amber; bauble
 * colors 0 red, 1 gold, 2 silver.
 * @param {number} lod 0 near or 1 middle
 */
export function buildDecor(lod) {
    const near = lod === 0;
    const g = { pos: [], nrm: [], anc: [], aux: [], idx: [] };
    // Only boughs a far tree still draws, top to bottom: one strand wound down.
    const list = boughs(SPRUCE).map((b, i) => ({ ...b, i })).slice(3, 32).sort((p, q) => q.y - p.y);
    const big = near ? 1.35 : 2.2;
    let n = 0, b = 0;
    for (const q of list) {
        const out = [Math.cos(q.turn), 0, Math.sin(q.turn)];
        const count = Math.max(2, Math.round((near ? 34 : 15) * q.len));
        for (let i = 0; i < count; i++) {
            // A swag: from one side of the bough round its tip to the other.
            const t = (i + 0.5) / count * 2 - 1;
            const u = t * 0.62, v = 0.86 - 0.42 * t * t + 0.05 * (rnd(n, 12) - 0.5);
            const d = norm3([out[0] * 0.7, 0.7, out[2] * 0.7]);
            const base = [out[0] * 0.01, 0.015, out[2] * 0.01];
            const prof = [[0, 0.016 * big], [0.04 * big, 0.03 * big], [0.085 * big, 0]];
            lathe(g, [u, v, q.i], [4, STRAND[n % 5], 0, rnd(n, 13)], base, d, prof, 5);
            n++;
        }
        // Baubles: glass balls, mostly red, under the tips of the longer boughs.
        if (q.len < 0.07 || (!near && b % 2)) { b++; continue; }
        const ball = near ? 0.075 : 0.105;
        const c = rnd(b, 16);
        const color = c < 0.65 ? 0 : c < 0.83 ? 1 : 2;
        const prof = [];
        for (let k = 0; k <= 6; k++) {
            const th = (k / 6) * Math.PI;
            prof.push([0.05 + ball * (1 - Math.cos(th)), ball * Math.sin(th)]);
        }
        lathe(g, [0.25 * (rnd(b, 15) - 0.5), 0.93, q.i], [5, color, ball, rnd(b, 17)], [out[0] * 0.05, 0, out[2] * 0.05], [0, -1, 0], prof, near ? 8 : 6);
        b++;
    }
    star(g, near ? 1 : 1.25);
    return {
        positions: g.pos, normals: g.nrm, anchor: g.anc, aux: g.aux, indices: g.idx,
        triangles: g.idx.length / 3, bulbs: n, baubles: b,
    };
}

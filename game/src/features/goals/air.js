/**
 * One finished air, described for the gaps and the goals: what threw the rider
 * up, what they came down on, what they passed over and what they did there.
 *
 * `step` runs every frame before the trick system and remembers the takeoff;
 * `landing` runs after it, reads the landing report and returns the
 * description, or null when nothing landed this frame.
 */

import { CELL_X, CELL_Z, PIPE_LIP, pipeCell, pipeEnvelope } from "../../terrain/park.js";

/** Short names for what character/overs.js reports. */
const SHORT = {
    "lift tower": "tower", "lift terminal": "terminal", "chairlift": "lift", "light tower": "light",
    "lift hut": "hut", "snow gun": "gun", "tree": "tree", "rider": "rider",
};
/** The Drifthound's back is about this high, m, and this wide to pass over. */
const HOUND_TOP = 2.4;
const HOUND_R = 2;

/** Does the straight line from a to b cross a halfpipe from deck to deck? */
export function crossesPipe(x0, z0, x1, z1) {
    const c0 = Math.floor(Math.min(x0, x1) / CELL_X), c1 = Math.floor(Math.max(x0, x1) / CELL_X);
    for (let ci = c0; ci <= c1; ci++) {
        const cx = (ci + 0.5) * CELL_X;
        const a = x0 - cx, b = x1 - cx;
        // A meter of slack: the lip itself counts as the deck.
        if (a * b >= 0 || Math.min(Math.abs(a), Math.abs(b)) < PIPE_LIP - 1) continue;
        const z = z0 + (z1 - z0) * (a / (a - b));
        const cj = Math.floor(z / CELL_Z);
        if (pipeCell(ci, cj) && pipeEnvelope(ci, cj, z) > 0.5) return true;
    }
    return false;
}

/** What a rail is, kept after the rail object itself is rebuilt. */
function railId(r) {
    if (r.styleTag === "Cable") return { cable: true, lift: r.lift?.key ?? r.lift, side: r.side, span: r.span, x: r.x0, z: r.z0 };
    return { cable: false, x: r.x0, z: r.z0 };
}

export class AirWatch {
    /**
     * @param {any} game
     * @param {(x: number, z: number) => any} whaleUnder terrain/groom.js, passed in so this file runs without the engine
     */
    constructor(game, whaleUnder) {
        this.game = game;
        this.whaleUnder = whaleUnder;
        this._jump = null;
        this._rail = null;
        this._report = null;
        this._from = { rail: null, whale: null, gates: null, night: false, hound: false };
    }

    step() {
        const { character: ch, tricks, night, hound } = this.game;
        if (ch.jump !== this._jump) {
            this._jump = ch.jump;
            const f = this._from, j = ch.jump;
            f.rail = j.launch === "rail" ? this._rail : null;
            f.whale = this.whaleUnder(j.x0, j.z0);
            // Between two gates of a course or a tree run.
            const g = tricks.gateRun;
            f.gates = g && g.passed > 0 && g.passed < g.total ? g : null;
            f.hound = false;
        }
        this._from.night = (night?.amount ?? 0) >= 0.5;
        if (ch.rail) {
            if (this._rail?.of !== ch.rail) this._rail = { of: ch.rail, ...railId(ch.rail) };
        } else if (!ch.grounded && hound?.active && !this._from.hound) {
            const p = ch.position;
            this._from.hound = Math.hypot(p.x - hound.x, p.z - hound.z) < HOUND_R && p.y > hound.y + HOUND_TOP;
        }
    }

    landing() {
        const ch = this.game.character, r = ch.report;
        if (!r || r === this._report) return null;
        this._report = r;
        if (r.kind !== "air" || r.grade === "bail" || ch.bail > 0) return null;
        const j = ch.jump, p = ch.position, f = this._from;
        return describe(r, {
            fromRail: f.rail, toRail: r.ontoRail && ch.rail ? railId(ch.rail) : null,
            fromWhale: f.whale, toWhale: r.ontoRail ? null : this.whaleUnder(p.x, p.z),
            midGates: !!f.gates, night: f.night, hound: f.hound,
            pipe: !r.ontoRail && crossesPipe(j.x0, j.z0, p.x, p.z),
        });
    }
}

/** The landing report and its surroundings as one flat description. */
export function describe(r, at) {
    const n = { tower: 0, terminal: 0, lift: 0, light: 0, hut: 0, gun: 0, tree: 0, rider: 0, other: 0 };
    let kinds = 0, total = 0;
    for (const o of r.overs || []) {
        const k = SHORT[o.what] || "other";
        if (!n[k]) kinds++;
        n[k]++;
        total++;
    }
    const parts = r.parts?.length ? r.parts : [r];
    let flips = 0, spin = 0, grabs = 0, longGrab = 0, tweak = 0, back = false, front = false, left = false, right = false;
    const grabIds = [];
    for (const q of parts) {
        flips += Math.abs(q.flips);
        spin = Math.max(spin, Math.abs(q.spin));
        if (q.flips > 0) back = true;
        if (q.flips < 0) front = true;
        if (q.spin > 0) right = true;
        if (q.spin < 0) left = true;
        for (const g of q.grabs || []) {
            if (!(g.t > 0.08)) continue;
            grabs++;
            grabIds.push(g.id);
            longGrab = Math.max(longGrab, g.t);
            tweak += g.tw || 0;
        }
    }
    const from = at.fromRail, to = at.toRail;
    const sameLift = !!(from?.cable && to?.cable && from.lift === to.lift);
    return {
        report: r, n, kinds, total, flips, spin, grabs, grabIds, longGrab, tweak, back, front, left, right,
        tricked: flips > 0 || spin > 0 || grabs > 0,
        airTime: r.airTime, distance: r.distance, height: r.height, launch: r.launch, grade: r.grade,
        switch0: !!r.switch0, nollie: !!r.nollie, perfect: !!r.perfect, inPipe: !!r.pipe, fakie: !!r.pipe?.fakie,
        fromRail: !!from, toRail: !!to, fromCable: !!from?.cable, toCable: !!to?.cable,
        newRail: !!(from && to && (from.x !== to.x || from.z !== to.z)),
        ropeSwap: sameLift && from.side !== to.side,
        ropeHop: sameLift && from.side === to.side && from.span !== to.span,
        fromWhale: !!at.fromWhale, ownWhale: !!(at.toWhale && n.gun),
        midGates: at.midGates, night: at.night, hound: at.hound, pipe: at.pipe,
    };
}

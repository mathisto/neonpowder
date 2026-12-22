/**
 * What the rider flies over: lift towers and terminals, the lift's ropes, the
 * lift hut, light towers, trees, snow guns and other riders.
 *
 * Each frame in the air, the board's path since the last frame is tested
 * against everything near it. A thing counts once per air, when the path
 * passes over it and above its top. The list rides on the landing report
 * (`report.overs`), so the trick system scores it on touchdown and a bail
 * scores nothing.
 *
 * Runs after the controller has moved the rider and before the trick system
 * reads the report.
 */

/** Points for clearing one, before the trick and landing multipliers. */
export const OVER_POINTS = {
    "lift tower": 400, "lift terminal": 400, "chairlift": 300, "light tower": 350,
    "lift hut": 200, "snow gun": 200, "tree": 120, "rider": 250,
    "snowcat": 300, "gondola cabin": 400, "helicopter": 1500,
};

/** Height of a snow gun's fan over the snow, m. */
const GUN_TOP = 3.2;
/** Height of a standing rider, m. */
const RIDER_TOP = 1.8;
/** Farther below than this, a rider passed over does not count, m. */
const RIDER_BELOW = 12;

export class Overs {
    /** @param {{ lifts: *, night: *, trees: *, npcs: *, guns: * }} world */
    constructor(world) {
        this.world = world;
        /** This air's list so far: [{ what, points }]. */
        this.list = [];
        /** Set for one frame when something is cleared: what it was, or "". */
        this.fresh = "";
        this._seen = new Set();
        this._jump = null;
        this._prev = null;
    }

    /** @param {import("./controller.js").CharacterController} ch */
    update(ch) {
        this.fresh = "";
        const p = ch.position;
        const last = this._prev;
        this._prev = { x: p.x, y: p.y, z: p.z };
        if (ch.jump !== this._jump) {
            this._jump = ch.jump;
            this._clear();
        }
        const landed = ch.report?.kind === "air";
        const up = !ch.grounded && !ch.rail;
        if (ch.bail > 0) this._clear();
        else if ((up || landed) && last && Math.hypot(p.x - last.x, p.z - last.z) < 20) this._scan(last, p);
        if (landed) {
            ch.report.overs = this.list;
            this.list = [];
            this._seen.clear();
        } else if (!up) {
            this._clear();
        }
    }

    _clear() {
        if (this.list.length) this.list = [];
        this._seen.clear();
    }

    _add(id, what) {
        if (this._seen.has(id)) return;
        this._seen.add(id);
        this.list.push({ what, points: OVER_POINTS[what] });
        this.fresh = what;
    }

    /** Everything the straight path a to b passes over. */
    _scan(a, b) {
        const { lifts, night, trees, npcs, guns } = this.world;
        const dx = b.x - a.x, dz = b.z - a.z;
        const l2 = dx * dx + dz * dz || 1e-9;
        /** The board's height where the path is closest to (x, z), or -Infinity beyond r. */
        const pass = (x, z, r) => {
            const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / l2));
            const ex = a.x + dx * t - x, ez = a.z + dz * t - z;
            return ex * ex + ez * ez < r * r ? a.y + (b.y - a.y) * t : -Infinity;
        };
        const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;

        for (const L of lifts.active.values()) {
            if (Math.abs(mx - L.x) > 20) continue;
            this._lift(L, lifts, a, b, pass);
        }
        if (night.amount >= 0.5) {
            for (const t of night.pylons.values()) if (pass(t.x, t.z, 2) > t.ly) this._add("n" + t.key, "light tower");
        }
        for (const t of trees.near(mx, mz, 6)) {
            if (t.g !== undefined || trees._ground(t) !== null) {
                if (pass(t.x, t.z, 1.5) > t.g + t.h) this._add(t, "tree");
            }
        }
        for (const r of npcs.riders) {
            const q = r.ch.position;
            const y = pass(q.x, q.z, 1.4);
            if (y > q.y + RIDER_TOP && y < q.y + RIDER_BELOW) this._add(r, "rider");
        }
        for (const g of guns.active.values()) {
            if (g.ready && pass(g.w.gx, g.w.gz, 1.8) > g.gy + GUN_TOP) this._add("g" + g.key, "snow gun");
        }
        // Snowcats, gondola cabins and the helicopter (features/machines).
        this.world.machines?.eachOver(mx, mz, (id, what, x, z, r, top) => {
            if (pass(x, z, r) > top) this._add(id, what);
        });
    }

    _lift(L, lifts, a, b, pass) {
        const { sites, half, g, H } = L;
        const last = sites.length - 1;
        for (let i = 0; i <= last; i++) {
            const z = sites[i];
            if (z < Math.min(a.z, b.z) - 6 || z > Math.max(a.z, b.z) + 6 || Number.isNaN(H[i])) continue;
            const end = i === 0 || i === last;
            // The crossarm is wide and thin: over it means crossing its line.
            if ((a.z - z) * (b.z - z) <= 0 && a.z !== b.z) {
                const t = (z - a.z) / (b.z - a.z);
                const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
                if (Math.abs(x - L.x) < half + 0.8 && y > g[i] + H[i] + (end ? 1.3 : 0)) {
                    this._add(L.key + "t" + i, end ? "lift terminal" : "lift tower");
                }
            }
            if (end) {
                const y = pass(L.x + L.upSide * (half + 3.4), z + (i === 0 ? 2 : -2), 2);
                if (y > g[i] + 2.9) this._add(L.key + "h" + i, "lift hut");
            }
        }
        // Across the line: over both ropes in one air.
        for (const s of [-1, 1]) {
            const rx = L.x + s * half;
            if ((a.x - rx) * (b.x - rx) > 0 || a.x === b.x) continue;
            const t = (rx - a.x) / (b.x - a.x), z = a.z + (b.z - a.z) * t;
            let i = 0;
            while (i < last && z > sites[i + 1]) i++;
            if (z < sites[0] || i >= last || Number.isNaN(H[i]) || Number.isNaN(H[i + 1])) continue;
            const rope = lifts._ropeY(L, i, (z - sites[i]) / (sites[i + 1] - sites[i]));
            if (a.y + (b.y - a.y) * t > rope) this._seen.add(L.key + "r" + s);
        }
        if (this._seen.has(L.key + "r-1") && this._seen.has(L.key + "r1")) this._add(L.key + "c", "chairlift");
    }
}

/** "a lift tower", "3 trees". */
export function countOf(what, n) {
    return n === 1 ? "a " + what : n + " " + what + "s";
}

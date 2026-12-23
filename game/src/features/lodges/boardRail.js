/** A coping behind the sign's lamp arms, instanced with the original sign. */
import { geo, tube } from "../../world/lifts.js";
import { Rail } from "../../terrain/park.js";

const END = 3.42, TOP = 6.02, Z = 0.15, RAD = 0.095;

export function withCoping(part) {
    const g = geo(), steel = [1, 1, 1];
    tube(g, -END, TOP - RAD, Z, END, TOP - RAD, Z, RAD, RAD, 10, steel, 0, true);
    for (const x of [-2.85, -1.35, 1.35, 2.85]) {
        tube(g, x, 5.32, Z, x, TOP - RAD, Z, 0.054, 0.054, 6, steel);
    }
    const n = g.pos.length / 3, base = part.position.length / 3;
    const kind = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) kind[2 * i] = 7; // METAL
    const extra = { position: g.pos, normal: g.nrm, index: g.idx.map(i => i + base),
        kind, pick: new Float32Array(n).fill(1), ao: new Float32Array(n).fill(1), uv: new Float32Array(n * 2) };
    const result = {};
    for (const [key, data] of Object.entries(part)) {
        const tail = extra[key];
        if (!tail) throw new Error("Unknown lodge stream " + key);
        const merged = key === "index" ? new Uint32Array(data.length + tail.length) : new data.constructor(data.length + tail.length);
        merged.set(data);
        merged.set(tail, data.length);
        result[key] = merged;
    }
    return result;
}

export function coping(site, terrain) {
    const k = site.size, c = Math.cos(site.yaw), s = Math.sin(site.yaw);
    const y = site.y + TOP * k;
    const xs = [-END, END].map(x => site.x + k * (x * c + Z * s));
    const zs = [-END, END].map(x => site.z + k * (Z * c - x * s));
    const rail = new Rail(xs, [y, y], zs, terrain);
    rail.key = "sign:" + site.key;
    rail.name = "Billboard";
    return rail;
}

/** Descending crossing only. Catching below the face would teleport through it. */
export function boardContact(sites, px, py, pz, pos, vel, vy, grounded) {
    if (grounded || vy > 0 || py < pos.y) return null;
    for (const site of sites) {
        const r = site.coping;
        if (!r || py < r.y0 - 0.07 || pos.y > r.y0 + 0.13) continue;
        const t = Math.min(1, Math.max(0, (py - r.y0) / Math.max(0.001, py - pos.y)));
        const x = px + t * (pos.x - px) - r.x0, z = pz + t * (pos.z - pz) - r.z0;
        const along = x * r.hx + z * r.hz;
        if (along < 0 || along > r.length || Math.abs(x * r.hz - z * r.hx) > 0.47) continue;
        const speed = vel.x * r.hx + vel.z * r.hz;
        if (Math.abs(speed) < 3 || Math.abs(speed) < 0.38 * Math.hypot(vel.x, vel.z)) continue;
        return { rail: r, s: along, dir: Math.sign(speed) };
    }
    return null;
}

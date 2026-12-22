/**
 * What the riders stand on where it is not the snow: the pond's water and ice,
 * and the floor of the tunnel under the whale.
 *
 * The hill has one height at each (x, z). At a tunnel there are two, and which
 * one counts depends on the rider: below the arch the floor, on top the whale.
 * So each rider reads the ground through a view of its own (`view(ch)`), and
 * everything that follows the player (camera, figure, spray, snow contact)
 * goes through `terrain.floor`, which answers for the player.
 */

import { archHeight, inSlot, TUNNEL, tunnelHeight } from "../../world/reserve.js";
import { GroundLine } from "./kit.js";

/** Clear of the wall and of the roof, m: a rider's half-width and height. */
export const WALL = 0.6;
const HEAD = 1.75;

export class Floors {
    constructor(game) {
        this.game = game;
        this.terrain = game.terrain;
        this.hf = game.terrain.heightfield;
        /** Ponds and tunnels with known ground: pond.js and tunnel.js fill these. */
        this.ponds = [];
        this.tunnels = [];
        this._lines = new Map();
        /** Rider -> the tunnel it is inside. */
        this.inside = new Map();
        /** Rider -> its height last frame, near a tunnel. */
        this._last = new Map();
        const player = game.character;
        this.player = {
            heightAt: (x, z, h) => this.at(x, z, h, player),
            normalAt: (x, z, out) => this.normal(x, z, player, out),
        };
        this._views = new WeakSet();
    }

    /** Learn the ground of sites as the bake reaches them: a pond's level, a tunnel's floor. */
    place(sites) {
        for (const s of sites) {
            if (s.kind === "jump" || this._lines.get(s.key) === true) continue;
            let line = this._lines.get(s.key);
            // The whale stands on the center line, so a tunnel is read beside it.
            if (!line) this._lines.set(s.key, (line = new GroundLine(this.hf, s.x + (s.kind === "tunnel" ? TUNNEL.B + 1.8 : 0), s.z0, s.len)));
            if (!line.ready()) continue;
            this._lines.set(s.key, true);
            if (s.kind === "pond") {
                this.onPond?.(s, line);
            } else {
                // The floor is a plane down the hill: fit it past the noise.
                const zc = s.z0 + TUNNEL.U, n = 40;
                let sy = 0, suy = 0, suu = 0;
                for (let i = 0; i <= n; i++) {
                    const u = (i / n - 0.5) * 2 * TUNNEL.A, y = line.y(zc + u);
                    sy += y; suy += u * y; suu += u * u;
                }
                const t = { site: s, x: s.x, z: zc, y: sy / (n + 1), slope: suy / suu };
                this.tunnels.push(t);
                this.onTunnel?.(t, line);
            }
        }
        const gone = (s) => !sites.includes(s);
        for (const list of [this.ponds, this.tunnels]) {
            for (let i = list.length - 1; i >= 0; i--) {
                if (!gone(list[i].site)) continue;
                this._lines.delete(list[i].site.key);
                list.splice(i, 1);
            }
        }
        this.terrain.floor = this.ponds.length || this.tunnels.length ? this.player : null;
        for (const r of this.game.npcs.riders) {
            if (this._views.has(r.ch)) continue;
            this._views.add(r.ch);
            r.ch.terrain = this.view(r.ch);
        }
    }

    /** The ground as one rider meets it. */
    view(ch) {
        return {
            heightAt: (x, z) => this.at(x, z, this.hf.heightAt(x, z), ch),
            normalAt: (x, z, out) => (this.normal(x, z, ch, out) ? out : this.hf.normalAt(x, z, out)),
        };
    }

    /** Height at (x, z) for `ch`, where the snow is at h. */
    at(x, z, h, ch) {
        for (const p of this.ponds) {
            if (Math.abs(x - p.x) < 36 && Math.abs(z - p.z) < 48) return p.floorAt(x, z, h, ch);
        }
        for (const t of this.tunnels) {
            const u = z - t.z, v = Math.abs(x - t.x);
            if (v > TUNNEL.W + 2.5 || Math.abs(u) > TUNNEL.A + 1) continue;
            const f = t.y + t.slope * u;
            if (this.inside.get(ch) === t) return f;
            if (v < TUNNEL.W && (h - f < archHeight(v) || inSlot(u, v))) return Math.min(f, h);
            return h;
        }
        return h;
    }

    /** True, with the normal in `out`, where the ground at (x, z) is one of these floors. */
    normal(x, z, ch, out) {
        for (const p of this.ponds) {
            if (Math.abs(x - p.x) < 36 && Math.abs(z - p.z) < 48) {
                if (!p.wetAt(x, z, ch)) return false;
                out.set(0, 1, 0);
                return true;
            }
        }
        for (const t of this.tunnels) {
            const u = z - t.z, v = Math.abs(x - t.x);
            if (v > TUNNEL.W + 2.5 || Math.abs(u) > TUNNEL.A + 1) continue;
            if (this.inside.get(ch) !== t) {
                if (v >= TUNNEL.W) return false;
                const over = tunnelHeight(u, v);
                if (over >= archHeight(v) && !inSlot(u, v)) return false;
            }
            const l = Math.hypot(1, t.slope);
            out.set(0, 1 / l, -t.slope / l);
            return true;
        }
        return false;
    }

    /**
     * After a rider has moved: which floor of a tunnel it is on, and the walls
     * and the roof. A touch slides along them and costs nothing.
     * Returns the vertical speed it met the roof with, or 0.
     */
    confine(ch, dt) {
        const p = ch.position;
        let t = null;
        for (const q of this.tunnels) {
            if (Math.abs(p.z - q.z) < TUNNEL.A + 1 && Math.abs(p.x - q.x) < TUNNEL.W + 2.5) t = q;
        }
        const was = this.inside.get(ch);
        if (!t) {
            if (was) this.inside.delete(ch);
            this._last.delete(ch);
            return 0;
        }
        // Rode over the edge of the bore: fall into it, don't snap to the floor.
        const last = this._last.get(ch);
        if (ch.grounded && last - p.y > 1 + ch.speed * dt) {
            const vy = t.slope * ch.velocity.z;
            p.y = last + vy * dt;
            ch.launchFrom("crest", ch.velocity.x, vy, ch.velocity.z);
        }
        this._last.set(ch, p.y);
        const u = p.z - t.z, v = p.x - t.x, a = Math.abs(v), y = p.y - (t.y + t.slope * u);
        const top = tunnelHeight(u, v), slot = inSlot(u, v);
        let inside = was === t;
        if (inside) {
            // Out through the slot in the roof, onto the whale.
            if (slot && y > top - 0.15) inside = false;
        } else if (a < TUNNEL.W) {
            inside = y + 0.4 < archHeight(v) || (y < top - 1.1 && (slot || y < TUNNEL.ARCH));
        }
        if (inside !== (was === t)) {
            if (inside) this.inside.set(ch, t);
            else this.inside.delete(ch);
        }
        if (!inside) return 0;
        // The wall stands as high as the whale does beside the bore.
        const lim = TUNNEL.W - WALL;
        if (a > lim && y < tunnelHeight(u, TUNNEL.W) - 0.2) {
            p.x = t.x + Math.sign(v) * lim;
            if (ch.velocity.x * v > 0) ch.velocity.x *= -0.15;
            if (Math.sin(ch.facing) * v > 0) ch.facing *= 0.9;
        }
        const roof = archHeight(Math.min(a, lim)) - HEAD;
        if (!slot && top > archHeight(v) && y > roof && !ch.grounded) {
            const hit = Math.max(0, ch.vy - t.slope * ch.velocity.z);
            p.y -= y - roof;
            ch.vy = Math.min(ch.vy, t.slope * ch.velocity.z);
            return hit;
        }
        return 0;
    }
}

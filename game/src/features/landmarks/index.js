import { careerKey } from "../../core/career.js";
/**
 * Landmarks: the big jump, the pond and the tunnel whale.
 *
 * Where they are and the shape of their ground is in world/reserve.js, baked
 * into the hill with everything else. This folder is what stands on them and
 * what happens to the rider there: jump.js and jumpView.js, pond.js, tunnel.js.
 *
 * For other features, `game.features.by.landmarks`:
 *
 *   nearest   { jump, pond, tunnel }: the next of each down the hill, or null:
 *             { site, name, x, z, dist (m), bearing (radians off the fall line) }
 *   events    this frame's, filled before any feature's `score`:
 *             { kind: "jump", dist, air, speed, grade, record }
 *             { kind: "pond", length, tricks, floes, press } or { kind: "sink" }
 *             { kind: "tunnel", over, slot }: through the whale; over it first
 *             in the same run, and in by the slot in its roof
 *             { kind: "seen", landmark, name }
 *   best      { jump, pond, tunnels }: the records kept on this device
 */

import { JUMP, landmarksIn, POND, TUNNEL } from "../../world/reserve.js";
import { Floors } from "./floors.js";
import { JumpFlight } from "./jump.js";
import { JUMP_NAME } from "./jumpSite.js";
import { JumpView } from "./jumpView.js";
import { structureMaterial } from "./kit.js";
import { Dunk, Pond } from "./pond.js";
import { PondView } from "./pondView.js";
import { LandmarkSound } from "./sound.js";
import { TunnelView } from "./tunnelView.js";

const STORE = careerKey("corduroy.landmarks.v1");
export const NAMES = { jump: JUMP_NAME, pond: "Slushwater Pond", tunnel: "The Blue Whale" };
/** How far ahead of the rider a landmark is looked for, and drawn, m. */
const SEEK = 3200;
const DRAW = 1400;
/** The bearing to the next jump shows within this distance of its top. */
const POINT = 600;

export function create(game) {
    return new Landmarks(game);
}

class Landmarks {
    constructor(game) {
        this.game = game;
        this.nearest = { jump: null, pond: null, tunnel: null };
        this.events = [];
        this.best = load();
        this.material = structureMaterial(game);
        this.materials = [this.material];
        this.sound = new LandmarkSound(game.sfx);
        this.jump = new JumpFlight(game);
        this.jumpView = new JumpView(game, this.material);
        this.floors = new Floors(game);
        this.pondView = new PondView(game, this.material);
        this.tunnelView = new TunnelView(game, this.material);
        this.floors.onPond = (s, line) => {
            const p = new Pond(s, line);
            p.line = line;
            this.floors.ponds.push(p);
        };
        this._bore = { from: "", over: 0, was: false };
        this._overRun = new Set();
        this._exts = [];
        this.sites = [];
        this._seen = new Set();
        this._scan = 0;
        this._cards = [];
        this._wreck = 0;
        this._clock = 0;
        this._makePointer();
        this._record();
        game.npcs.obstacles.push(this);
        this._inside = [];
        game.night.extraLights.push((lights) => { for (const l of this._inside) lights.add(...l); });
    }

    async warmUp() {
        await this.jumpView.warmUp();
        await this.pondView.warmUp();
        await this.tunnelView.warmUp();
    }

    // ------------------------------------------------------------- the frame

    pre(dt) {
        this.events.length = 0;
        const { character: ch, npcs } = this.game;
        this.jump.pre(dt);
        if (this.floors.inside.get(ch)) ch.snowDrag = 0.85;
        for (const p of this.floors.ponds) {
            p.pre(ch);
            for (const r of npcs.riders) {
                const q = r.ch;
                if (Math.abs(q.position.x - p.x) > 52 || Math.abs(q.position.z - p.z) > 48) continue;
                this._exts.push([q.ext, { ...q.ext }]);
                p.pre(q);
            }
        }
    }

    step(dt) {
        const { character: ch, rig } = this.game;
        for (const [ext, was] of this._exts) Object.assign(ext, was);
        this._exts.length = 0;
        this._find(dt);
        if (dt > 0) {
            this.collide(ch, rig);
            this._water(ch, dt);
            this._tunnel(ch, dt);
            this._others(dt);
        }
        const ev = this.jump.step(dt);
        if (ev === "launch") {
            this.jumpView.launchSnow(ch.speed);
            this.sound.launch();
            rig.addTrauma(0.35);
            rig.fovKick?.(0.12);
        } else if (ev === "land") {
            this._landed(this.jump.last);
        }
        this.sound.strip(this.jump.pull, ch.speed);
        this._tumble(ch);
    }

    /** After the trick system, so these cards and points land on top of its own. */
    score() {
        const { tricks } = this.game;
        for (const c of this._cards) tricks.addTrick(c.name, c.points, { stats: c.stats, tone: c.tone, fresh: c.fresh });
        this._cards.length = 0;
    }

    camera(dt) {
        this.jumpView.camera(dt, this.jump.flight);
        this.tunnelView.camera(dt, this.floors.inside.has(this.game.character));
        this._point();
    }

    draw(dt) {
        const { night } = this.game;
        this._clock = (this._clock + dt * 0.9) % 1024;
        this.material.setFloat("clock", this._clock);
        this.material.setFloat("dayGlow", night._daySun * 0.065 * (1 - night.amount));
        this.pondView.draw(dt);
        this.tunnelView.draw(this._clock, night._daySun, night.amount);
        const ch = this.game.character;
        this._inside = this.tunnelView.lights(ch, this.floors.inside.has(ch), night._daySun, night.amount);
    }

    // ----------------------------------------------------------------- jump

    _landed(fl) {
        const { character: ch, rig } = this.game;
        const mark = Math.max(0, fl.u - JUMP.LIP), bail = fl.grade === "bail";
        // A hop off the lip is no jump, and a mark counts only down the hill's own lane.
        if (mark < 15) return;
        const record = !bail && mark > this.best.jump;
        const k = Math.min(1, mark / 260);
        this.jumpView.landSnow(bail ? 1 : 0.3 + 0.7 * k);
        this.sound.land(k, record);
        rig.addTrauma(0.35 + 0.35 * k);
        this.events.push({ kind: "jump", dist: mark, air: fl.t, speed: fl.speed, grade: fl.grade, record });
        if (bail) {
            // From this height the slam throws the body back up and on down the hill.
            this._wreck = 4;
            ch.bail = Math.max(ch.bail, 2.4 + 1.6 * k);
            ch._tumbleVy = 5 + 6 * k;
            ch._tumbleFlip *= 1.35;
            const v = Math.max(9, fl.speed * (0.4 + 0.25 * k)), h = Math.hypot(ch.velocity.x, ch.velocity.z) || 1;
            ch.velocity.x *= v / h;
            ch.velocity.z *= v / h;
            this.game.hud.logLine(`${JUMP_NAME}: down at ${Math.round(mark)} m`, "", "bail");
            return;
        }
        if (record) {
            this.best.jump = mark;
            save(this.best);
            this._record();
        }
        const stats = `${fl.t.toFixed(1)} s in the air · ${Math.round(fl.top)} m up` + (record ? " · Hill record" : ` · Record ${Math.round(this.best.jump)} m`);
        this._cards.push({
            name: `${JUMP_NAME} ${Math.round(mark)} m`, points: mark * 6 + (record ? 500 : 0), stats, tone: record ? "gap" : "", fresh: false,
        });
    }

    /** Every bounce of a wreck off the big jump throws its own cloud. */
    _tumble(ch) {
        if (this._wreck <= 0) return;
        if (ch.bail <= 0) this._wreck = 0;
        else if (ch.thud > 0.15) {
            this._wreck--;
            this.jumpView.landSnow(0.25 + 0.6 * ch.thud);
        }
    }

    /** Paint the record on the snow. */
    _record() {
        this.game.terrain.material.setFloat("hillRecord", this.best.jump);
    }

    // ----------------------------------------------------------------- pond

    _water(ch, dt) {
        let on = 0;
        for (const p of this.floors.ponds) {
            const had = p.riders.get(ch), speed = ch.landImpact;
            const ev = p.step(ch, dt), st = p.riders.get(ch), q = ch.position;
            if (ev === "enter") {
                this.pondView.splash(q.x, p.y, q.z, Math.min(1, 0.25 + speed * 0.05), ch.velocity.x, ch.velocity.z);
                this.sound.splash(0.45 + Math.min(0.5, speed * 0.05));
            } else if (ev === "hop") {
                this.pondView.ring(st.floe.x, st.floe.z, 0.16);
                this.sound.floe();
            } else if (ev === "sink") {
                this._sink(p, ch);
            } else if (ev === "leave") {
                this._skimmed(p.done);
            }
            if (st?.wet) {
                on = Math.min(1, ch.speed / 18);
                if (had && ch.landImpact > 4) this.pondView.splash(q.x, p.y, q.z, 0.4);
                this.pondView.wake(ch, p.y, 1);
                this.pondView.spray(ch, p.y, dt);
                if ((this._ringIn = (this._ringIn || 0) - dt) <= 0) {
                    this._ringIn = 0.35;
                    this.pondView.ring(q.x, q.z, 0.05);
                }
            }
        }
        // The snow spray stays off the water.
        ch.onWater = on > 0;
        if (!on) this.pondView.lift();
        this.sound.water(on, ch.speed);
    }

    /** Too slow: through the surface, up for air, and back on the near shore. */
    _sink(p, ch) {
        const { rig, hud } = this.game, q = ch.position;
        this.events.push({ kind: "sink" });
        this.pondView.splash(q.x, p.y, q.z, 1, ch.velocity.x, ch.velocity.z);
        this.sound.splash(1);
        this.sound.bubbles();
        rig.addTrauma(0.5);
        hud.logLine(`Sank in ${NAMES.pond}`, "", "bail");
        const side = q.x;
        new Dunk(p, ch, {
            breath: () => {
                this.pondView.splash(q.x, p.y, q.z, 0.45);
                this.sound.gasp();
                this._wash(0.75, 0.3);
            },
            out: () => {
                const s = p.shore(side);
                ch.launchFrom("place", 0, 0, 0);
                ch.grounded = true;
                ch.airTime = 0;
                q.x = s.x;
                q.z = s.z;
                q.y = ch.groundY = this.game.terrain.heightAt(s.x, s.z);
                ch.facing = s.facing;
                rig.pivot.set(q.x, q.y + rig.pivotHeight, q.z);
                rig.pivotVel.set(0, 0, 0);
                rig.chaseYaw = rig.yaw = s.facing;
                ch.crash("Sank in the pond", Math.sign(s.x - p.x), -0.2, rig);
                ch.velocity.set(0, 0, 0);
            },
        });
    }

    _skimmed(r) {
        const length = Math.round(r.len);
        if (length < 12 && !r.floes) return;
        const record = r.len > this.best.pond;
        this.events.push({ kind: "pond", length: r.len, tricks: r.tricks, floes: r.floes, press: r.press });
        if (record) {
            this.best.pond = r.len;
            save(this.best);
        }
        const parts = [];
        if (r.tricks) parts.push(`${r.tricks} trick${r.tricks > 1 ? "s" : ""}`);
        if (r.press > 5) parts.push(`${Math.round(r.press)} m press`);
        if (r.floes) parts.push(`${r.floes} ice plate${r.floes > 1 ? "s" : ""}`);
        parts.push(record ? "Longest skim" : `Best ${Math.round(this.best.pond)} m`);
        this._cards.push({
            name: `Pond skim ${length} m`, points: 200 + r.len * 9 + r.press * 12 + r.tricks * 300 + r.floes * 150,
            stats: parts.join(" · "), tone: record ? "gap" : "", fresh: false,
        });
        this.sound.reward();
    }

    /** A short wash of water over the view, covering the move back to the shore. */
    _wash(delay, hold) {
        this._washT = [delay - 0.25, delay + hold];
    }

    _washStep(dt) {
        const w = this._washT;
        if (!w) return;
        w[0] -= dt;
        w[1] -= dt;
        this.washEl.style.opacity = w[0] < 0 && w[1] > 0 ? "1" : "0";
        if (w[1] < -0.5) this._washT = null;
    }

    // --------------------------------------------------------------- tunnel

    _tunnel(ch, dt) {
        this._washStep(dt);
        const B = this._bore, hit = this.floors.confine(ch, dt);
        if (hit > 2.5) this.sound.bonk(Math.min(1, hit / 9));
        const t = this.floors.inside.get(ch), q = ch.position;
        if (this.game.runs.state !== this._runState) {
            this._runState = this.game.runs.state;
            this._overRun.clear();
        }
        if (t) {
            const u = q.z - t.z;
            if (!B.was) {
                B.from = u < -26 ? "mouth" : u > TUNNEL.SLOT.U - TUNNEL.SLOT.A - 1 && u < TUNNEL.SLOT.U + TUNNEL.SLOT.A + 4 ? "slot" : "";
                B.site = t.site;
            }
            B.u = u;
            this.sound.cave(Math.min(1, ch.speed / 12) * (Math.abs(u) < 33 ? 1 : 0.4));
        } else {
            this.sound.cave(0);
            for (const o of this.floors.tunnels) {
                const u = q.z - o.z, up = q.y - (o.y + o.slope * u);
                if (ch.grounded && Math.abs(u) < 34 && Math.abs(q.x - o.x) < 8 && up > 3) {
                    B.over += ch.speed * dt;
                    if (B.over > 8) this._overRun.add(o.site.key);
                }
            }
            if (B.was) {
                if (B.from && B.u > 30 && ch.bail <= 0) this._through(B);
                B.over = 0;
            }
        }
        B.was = !!t;
    }

    _through(B) {
        const over = this._overRun.size > 0, slot = B.from === "slot";
        this.best.tunnels++;
        save(this.best);
        this.events.push({ kind: "tunnel", over, slot });
        this._cards.push({
            name: over ? "Over and through" : NAMES.tunnel, points: (over ? 1200 : 500) + (slot ? 400 : 0),
            stats: slot ? "In by the hole in the roof" : over ? "Over one whale and through one, in one run" : "Through the tunnel",
            tone: over || slot ? "gap" : "", fresh: false,
        });
        if (over) this._overRun.clear();
        this.sound.reward();
    }

    // ---------------------------------------------------------- other riders

    /** The same water and walls for everyone else on the hill. */
    _others(dt) {
        for (const r of this.game.npcs.riders) {
            const ch = r.ch, q = ch.position;
            if (this.floors.tunnels.length) this.floors.confine(ch, dt);
            for (const p of this.floors.ponds) {
                const ev = p.step(ch, dt);
                if (ev === "enter" || ev === "sink") this.pondView.splash(q.x, p.y, q.z, ev === "sink" ? 0.8 : 0.3, ch.velocity.x, ch.velocity.z);
                else if (ev === "leave") p.done = null;
                if (ev !== "sink") continue;
                const near = Math.hypot(q.x - this.game.character.position.x, q.z - this.game.character.position.z);
                if (near < 60) this.sound.splash(0.6 * (1 - near / 60));
                r.brain.drop();
                // They swim for the side and sit there a while.
                const m = q.x >= p.x ? 1 : -1;
                const dunk = new Dunk(p, ch, {
                    swim: 2.4,
                    breath: () => this.pondView.splash(q.x, p.y, q.z, 0.3),
                    out: () => {
                        q.y = ch.groundY = this.floors.hf.heightAt(q.x, q.z);
                        ch.velocity.set(0, 0, 0);
                        ch.facing = m * 0.9;
                        r.brain.fall();
                    },
                });
                dunk.goal = p.x + m * (POND.B + 3);
            }
        }
    }

    // ------------------------------------------------------------- the hill

    /** Find the landmarks around the rider, twice a second. */
    _find(dt) {
        const p = this.game.character.position;
        this._scan -= dt;
        if (this._scan <= 0) {
            this._scan = 0.5;
            this.sites = landmarksIn(p.x - 620, p.z - 200, p.x + 620, p.z + SEEK);
            const d = (s) => Math.hypot(s.x - p.x, s.z0 + s.len / 2 - p.z);
            const jumps = this.sites.filter((s) => s.kind === "jump" && s.z0 < p.z + DRAW && s.z0 + s.len > p.z - 60);
            jumps.sort((a, b) => d(a) - d(b));
            const near = this.sites.filter((s) => s.z0 < p.z + DRAW && s.z0 + s.len > p.z - 80);
            this.floors.place(near);
            const at = (a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z);
            const dirty = [
                this.jumpView.place(jumps, this.best.jump),
                this.pondView.place(this.floors.ponds.sort(at)),
                this.tunnelView.place(this.floors.tunnels.sort(at)[0] || null),
            ];
            if (dirty.includes(true)) this._lamps();
        }
        for (const kind of ["jump", "pond", "tunnel"]) {
            let best = null, bd = Infinity;
            for (const s of this.sites) {
                if (s.kind !== kind || s.z0 + s.len * 0.3 < p.z) continue;
                const dx = s.x - p.x, dz = s.z0 - p.z, dist = Math.hypot(dx, Math.max(0, dz));
                if (dist < bd) {
                    bd = dist;
                    best = { site: s, name: NAMES[kind], x: s.x, z: s.z0, dist, bearing: Math.atan2(dx, Math.max(1, dz)) };
                }
            }
            this.nearest[kind] = best;
            if (best && best.dist < 160 && !this._seen.has(best.site.key)) {
                this._seen.add(best.site.key);
                this.events.push({ kind: "seen", landmark: kind, name: best.name });
                this.game.hud.logLine(best.name, best.dist < 20 ? "" : `${Math.round(best.dist)} m`, "rank");
            }
        }
    }

    _lamps() {
        this.game.night.extra = [...this.jumpView.slots, ...this.pondView.slots, this.tunnelView].flatMap((s) => s.lamps);
    }

    /** Structures with posts: a jump's or a pond's. */
    *_solids() {
        for (const s of this.jumpView.slots) if (s.site) yield [s.solids, s.site];
        for (const s of this.pondView.slots) if (s.pond) yield [s.solids, s.pond.site];
    }

    /** Solid posts for the riders to steer around (npc/npcs.js). */
    forEachSolidNear(x0, z0, x1, z1, cb) {
        for (const [solids] of this._solids()) {
            for (const o of solids) if (o.x > x0 && o.x < x1 && o.z > z0 && o.z < z1) cb(o.x, o.z, o.r);
        }
        // The in-run and the water, as wide circles: riders keep out of both,
        // except that now and then they stop looking.
        if (this._clock % 50 < 7) return;
        for (const { site } of this.jumpView.slots) {
            if (!site || site.x < x0 - 10 || site.x > x1 + 10 || site.z0 > z1 || site.z0 + JUMP.LIP < z0) continue;
            for (let u = 24; u < JUMP.LIP; u += 14) if (site.z0 + u > z0 && site.z0 + u < z1) cb(site.x, site.z0 + u, 10);
        }
        for (const p of this.floors.ponds) {
            for (const u of [-22, 0, 22]) {
                const z = p.z + u;
                if (p.x > x0 - 20 && p.x < x1 + 20 && z > z0 - 20 && z < z1 + 20) cb(p.x, z, POND.B - (u ? 3 : 0));
            }
        }
    }

    /** Towers, arches and boards are solid: a real hit crashes, a brush pushes out. */
    collide(ch, rig) {
        if (ch.rail || ch.captor) return;
        const p = ch.position;
        for (const [solids, site] of this._solids()) {
            if (p.z < site.z0 || p.z > site.z0 + site.len) continue;
            for (const o of solids) {
                const dx = p.x - o.x, dz = p.z - o.z, reach = o.r + 0.32;
                if (dx * dx + dz * dz > reach * reach || p.y > o.top) continue;
                const d = Math.hypot(dx, dz) || 1e-3, nx = dx / d, nz = dz / d;
                p.x = o.x + nx * reach;
                p.z = o.z + nz * reach;
                const into = ch.velocity.x * nx + ch.velocity.z * nz;
                if (-into >= 4 && ch.bail <= 0) {
                    ch.crash(o.what, nx, nz, rig);
                    ch.facing += (Math.sin(ch.facing) * nz - Math.cos(ch.facing) * nx >= 0 ? 1 : -1) * 0.9;
                } else if (into < 0) {
                    ch.velocity.x -= nx * into;
                    ch.velocity.z -= nz * into;
                }
                return;
            }
        }
    }

    // --------------------------------------------------------------- the HUD

    /** A small arrow and distance to the next jump, in the HUD's top slot. */
    _makePointer() {
        const slot = this.game.hud.region("top");
        const css = document.createElement("style");
        css.textContent = `
            .lm-point { display: none; align-items: center; justify-content: center; gap: 8px; font-size: 16px; font-weight: 700; color: var(--frost); }
            .lm-point.on { display: flex; }
            .lm-point svg { width: 18px; height: 18px; fill: var(--neon); }
            .lm-point b { color: var(--neon); font-weight: 800; }
            .lm-point span { color: var(--accent); font-variant-numeric: tabular-nums; }`;
        css.textContent += `
            .lm-wash { position: fixed; inset: 0; pointer-events: none; opacity: 0; transition: opacity 0.25s linear;
                background: radial-gradient(circle at 50% 60%, rgba(190, 232, 245, 0.96), rgba(16, 62, 96, 0.99)); }`;
        document.head.append(css);
        this.washEl = document.createElement("div");
        this.washEl.className = "lm-wash";
        document.body.prepend(this.washEl);
        const e = (this.pointer = document.createElement("div"));
        e.className = "lm-point";
        e.innerHTML = `<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M9 1 L15.5 16 L9 12.2 L2.5 16 Z"/></svg><b>${JUMP_NAME}</b><span></span>`;
        this._arrow = e.querySelector("svg");
        this._dist = e.querySelector("span");
        slot?.append(e);
    }

    _point() {
        const n = this.nearest.jump, ch = this.game.character;
        // Modes with a goal of their own use this corner themselves.
        const { runs } = this.game, open = runs.state === "free" || ["score", "daily", "challenge"].includes(runs.mode.id);
        const on = open && !!n && !this.jump.flight && n.dist > 12 && n.dist < POINT && n.z > ch.position.z;
        if (on !== this._pointing) {
            this._pointing = on;
            this.pointer.classList.toggle("on", on);
        }
        if (!on) return;
        const text = Math.round(n.dist / 10) * 10 + " m";
        if (text !== this._pointText) this._dist.textContent = this._pointText = text;
        const turn = Math.round(((n.bearing - this.game.rig.yaw) * 180) / Math.PI / 3) * 3;
        if (turn !== this._turn) this._arrow.style.transform = `rotate(${(this._turn = turn)}deg)`;
    }
}

function load() {
    const best = { jump: 0, pond: 0, tunnels: 0 };
    try {
        const s = JSON.parse(localStorage.getItem(STORE) || "{}");
        for (const k in best) if (Number.isFinite(s[k]) && s[k] > 0) best[k] = s[k];
    } catch {
        // Storage blocked or damaged: start fresh.
    }
    return best;
}

function save(best) {
    try {
        localStorage.setItem(STORE, JSON.stringify(best));
    } catch {
        // Storage blocked: the records last for this session only.
    }
}

/**
 * Fights on the open mountain, Road Rash style (docs/research/14-combat.md).
 *
 * Every rider on the hill is a fighter: the player, each AI rider, and each
 * friend in a multiplayer room. A fighter has a stamina bar; a hit takes some
 * of it and shoves the rider sideways, and an empty bar knocks them down.
 * Knocking down an armed rider bare-handed takes their weapon.
 *
 * On the snow the player swings (X, or J), shoves with both hands (B, or K)
 * and throws a snowball (Y, or L). In the air the same buttons stay grabs.
 *
 * The AI follows SSX Tricky's rivalry idea: a rider you hit may come after you
 * (beginners never do), and a few "rowdy" riders, named and armed, pick fights
 * on their own. The pause menu's Fights option sets how much of this happens:
 * off, fight back only, or rowdy (the default).
 *
 * Friends: a hit on a friend is sent to their game, which applies it to their
 * rider; their game does the same for us. AI riders are local to each game, so
 * they only fight the local player.
 *
 * Runs after the AI riders' update and before the trick system, so a
 * knockdown's crash report reaches the trick log the same frame. Knockdown
 * points go through `report(tricks)` after the trick system has cleared its
 * events.
 */

import { Vector3 } from "@babylonjs/core/Maths/math.vector";

import { input, rumble } from "../core/input.js";
import {
    WEAPONS, SHOVE, SNOWBALL, STAMINA, REGEN, REGEN_DELAY, KNOCKDOWN_POINTS, ROWDY_NAMES, plainName,
} from "./weapons.js";

/** Fraction of an attack's duration at which it lands. */
const STRIKE = 0.45;
/** Chest height over the board, m: where snowballs aim and hit. */
const CHEST = 1.05;
/** Share of each kind that is rowdy. */
const ROWDY_SHARE = { beginner: 0, cruiser: 0.16, park: 0.24 };
/** Attack kinds, as the figure's pose reads them. */
export const ATK = { swing: 1, shove: 2, throw: 3 };
export const FIGHT_MODES = ["off", "fightBack", "rowdy"];

const rand = (a, b) => a + Math.random() * (b - a);
const _d = { x: 0, z: 0 };
const _fwd = new Vector3(), _camZ = new Vector3(0, 0, 1);

/** Unit horizontal direction from a to b into _d, or false when on top of each other. */
function dirTo(a, b) {
    const x = b.position.x - a.position.x, z = b.position.z - a.position.z;
    const l = Math.hypot(x, z);
    if (l < 1e-3) return false;
    _d.x = x / l; _d.z = z / l;
    return true;
}

function newFight(max) {
    return {
        max, stamina: max, weapon: 0, uses: 0, atk: null, cd: 0, snowCd: 0, quiet: 99, down: false,
        foe: null, foeT: 0, rest: rand(2, 6), react: 0, rowdy: false,
    };
}

export class Combat {
    /**
     * @param {object} o
     * @param {import("../character/controller.js").CharacterController} o.player
     * @param {import("../npc/npcs.js").NpcSystem} o.npcs
     * @param {import("../audio/sfx.js").Sfx} o.sfx
     * @param {any} o.spray
     * @param {any} o.terrain
     * @param {import("../core/camera.js").CameraRig} o.rig
     * @param {import("../net/session.js").NetSession} [o.net]
     */
    constructor(o) {
        this.player = o.player;
        this.npcs = o.npcs;
        this.sfx = o.sfx;
        this.spray = o.spray;
        this.terrain = o.terrain;
        this.rig = o.rig;
        this.net = o.net || null;
        /** "off" | "fightBack" | "rowdy" (see FIGHT_MODES). */
        this.mode = "rowdy";
        this.you = { name: "You", player: true, kind: "player", ch: this.player, f: newFight(STAMINA.player) };
        /** This frame's fighters, the player first. */
        this.fighters = [];
        /** Snowballs in flight: { x, y, z, vx, vy, vz, t, owner, visual }. */
        this.shots = [];
        this._remotes = new Map();
        this._pending = [];
        this._notes = [];
        /** The fighter the HUD shows opposite the player, and for how long. */
        this.focus = null;
        this._focusT = 0;
        /** Seconds the fight HUD stays up; the red edge flash after a hit, 0..1. */
        this.heat = 0;
        this.hurt = 0;
        this.stats = { swings: 0, hits: 0, downs: 0, throws: 0 };
        if (this.net) {
            this.net.onHit = (m, name) => this._netHit(m, name);
            this.net.onShot = (m) => this._netShot(m);
        }
    }

    setMode(m) {
        this.mode = FIGHT_MODES.includes(m) ? m : "rowdy";
        if (this.mode !== "rowdy") {
            for (const r of this.npcs.riders) {
                if (r.fighter?.f.rowdy) { r.fighter.f.foe = null; r.brain.chase = null; }
            }
        }
    }

    // ------------------------------------------------------------- frame

    /** @param {number} dt */
    update(dt) {
        if (dt <= 0) return;
        this._gather();
        this.heat = Math.max(0, this.heat - dt);
        this.hurt = Math.max(0, this.hurt - dt * 1.6);
        const fs = this.fighters;
        for (let i = 0; i < fs.length; i++) if (fs[i].f) this._tick(fs[i], dt);
        if (this.mode !== "off") this._playerInput();
        for (let i = 0; i < fs.length; i++) if (fs[i].npc) this._think(fs[i], dt);
        this._fly(dt);
        for (let i = 0; i < fs.length; i++) if (fs[i].f) this._pose(fs[i]);
        this._updateFocus(dt);
    }

    /** Knockdown points and notes into the trick system's events (after its update). */
    report(tricks) {
        for (const k of this._pending) tricks.knockdown(k.name, k.points, k.took);
        for (const n of this._notes) tricks.events.push({ kind: "note", text: n[0], tone: n[1] });
        this._pending.length = 0;
        this._notes.length = 0;
    }

    _gather() {
        const list = this.fighters;
        list.length = 0;
        list.push(this.you);
        for (const r of this.npcs.riders) {
            if (!r.fighter) r.fighter = this._npcFighter(r);
            list.push(r.fighter);
        }
        const peers = this.net && this.net.state === "in" ? this.net.peers : null;
        if (peers && peers.size) {
            for (const p of peers.values()) {
                let a = this._remotes.get(p.id);
                if (!a) {
                    a = {
                        remote: p.id, name: p.name, kind: "remote", f: null,
                        ch: { position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, z: 0 }, bail: 0, grounded: true, rail: null, facing: 0 },
                    };
                    this._remotes.set(p.id, a);
                }
                const s = p.state, c = a.ch;
                a.name = p.name;
                c.position.x = s.x; c.position.y = s.y; c.position.z = s.z;
                c.velocity.x = s.vx; c.velocity.z = s.vz;
                c.bail = s.bail; c.grounded = s.grounded; c.facing = s.facing;
                list.push(a);
            }
        }
        if (this._remotes.size && (!peers || peers.size < this._remotes.size)) {
            for (const id of [...this._remotes.keys()]) if (!peers || !peers.has(id)) this._remotes.delete(id);
        }
    }

    _npcFighter(r) {
        const rowdy = Math.random() < (ROWDY_SHARE[r.kind] || 0);
        const f = newFight(rowdy ? STAMINA.rowdy : STAMINA[r.kind] || 80);
        f.rowdy = rowdy;
        if (rowdy) {
            f.weapon = 1 + Math.floor(Math.random() * 3);
            f.uses = WEAPONS[f.weapon].uses;
        }
        const name = rowdy ? ROWDY_NAMES[Math.floor(Math.random() * ROWDY_NAMES.length)] : plainName(r.kind, r.gear);
        return { npc: r, ch: r.ch, f, name, kind: rowdy ? "rowdy" : r.kind, rowdy };
    }

    _tick(fi, dt) {
        const f = fi.f, ch = fi.ch;
        f.cd -= dt; f.snowCd -= dt; f.quiet += dt; f.react -= dt; f.rest -= dt;
        if (ch.bail > 0) {
            f.atk = null;
            f.down = true;
        } else if (f.down) {
            // Back up: a full bar.
            f.down = false;
            f.stamina = f.max;
        }
        if (f.quiet > REGEN_DELAY && !f.down) f.stamina = Math.min(f.max, f.stamina + REGEN * dt);
        const a = f.atk;
        if (!a) return;
        a.t += dt;
        // Track the target through the wind-up.
        if (!a.done && a.target && dirTo(ch, a.target.ch)) { a.dx = _d.x; a.dz = _d.z; }
        if (!a.done && a.t >= a.dur * STRIKE) {
            a.done = true;
            this._strike(fi, a);
        }
        if (a.t >= a.dur) f.atk = null;
    }

    _playerInput() {
        const ch = this.player;
        if (!ch.grounded || ch.rail || ch.bail > 0) return;
        if (input.attackPressed) this._start(this.you, "swing");
        else if (input.shovePressed) this._start(this.you, "shove");
        else if (input.throwPressed) this._start(this.you, "throw");
    }

    /**
     * Begin an attack. Without a target, a melee attack aims at the nearest
     * rider in reach (none: a swing at the air), and the player's snowball
     * aims along the camera.
     */
    _start(fi, kind, target = null) {
        const f = fi.f, ch = fi.ch;
        if (f.atk || f.cd > 0 || ch.bail > 0) return false;
        if (kind === "throw" && f.snowCd > 0) return false;
        const W = kind === "shove" ? SHOVE : kind === "throw" ? SNOWBALL : WEAPONS[f.weapon];
        if (!target && kind !== "throw") target = this._nearest(fi, W.reach + 1.2);
        let dx = Math.sin(ch.facing), dz = Math.cos(ch.facing);
        if (target && dirTo(ch, target.ch)) { dx = _d.x; dz = _d.z; }
        else if (fi.player && kind === "throw") {
            // Along the camera's view, flattened.
            this.rig.camera.getDirectionToRef(_camZ, _fwd);
            const f = _fwd;
            const l = Math.hypot(f.x, f.z);
            if (l > 0.1) { dx = f.x / l; dz = f.z / l; }
        }
        f.atk = { kind, t: 0, dur: W.dur, W, target, done: false, dx, dz, weapon: kind === "swing" ? f.weapon : 0 };
        f.cd = Math.max(W.cooldown, W.dur);
        if (kind === "throw") f.snowCd = SNOWBALL.cooldown;
        if (fi.player) this.heat = Math.max(this.heat, 5);
        this.stats.swings++;
        return true;
    }

    /** Can fi reach t now? */
    _can(fi, t, reach) {
        if (t === fi || t.ch.bail > 0) return false;
        const a = fi.ch.position, b = t.ch.position;
        const dx = b.x - a.x, dz = b.z - a.z;
        return dx * dx + dz * dz <= reach * reach && Math.abs(b.y - a.y) <= 1.4;
    }

    /** The nearest fighter fi could hit within `range`, not behind it. */
    _nearest(fi, range) {
        const p = fi.ch.position;
        const fx = Math.sin(fi.ch.facing), fz = Math.cos(fi.ch.facing);
        let best = null, bd = range * range;
        for (const t of this.fighters) {
            if (t === fi || t.ch.bail > 0) continue;
            const q = t.ch.position;
            const dx = q.x - p.x, dz = q.z - p.z, d2 = dx * dx + dz * dz;
            if (d2 > bd || Math.abs(q.y - p.y) > 1.6) continue;
            const l = Math.sqrt(d2) || 1;
            if ((dx * fx + dz * fz) / l < -0.4) continue;
            best = t; bd = d2;
        }
        return best;
    }

    _strike(fi, a) {
        if (a.kind === "throw") { this._throw(fi, a); return; }
        this._sound("whoosh", fi.ch.position, a.kind === "shove" ? 0.5 : 0.7 + a.weapon * 0.1);
        const R = a.W.reach + 0.35;
        let v = a.target && this._can(fi, a.target, R) ? a.target : null;
        if (!v) {
            let bd = R * R;
            const p = fi.ch.position;
            for (const t of this.fighters) {
                if (!this._can(fi, t, R)) continue;
                const q = t.ch.position, dx = q.x - p.x, dz = q.z - p.z, d2 = dx * dx + dz * dz;
                const l = Math.sqrt(d2) || 1;
                if ((dx * a.dx + dz * a.dz) / l < 0.1 || d2 > bd) continue;
                v = t; bd = d2;
            }
        }
        if (!v) return;
        const how = a.kind === "shove" ? "Shove" : WEAPONS[a.weapon].name;
        this._hit(fi, v, a.W.damage, a.W.knock, how);
        const f = fi.f;
        if (a.kind === "swing" && a.weapon > 0 && f.weapon === a.weapon && --f.uses <= 0) {
            if (fi.player) this._notes.push([`Your ${WEAPONS[f.weapon].name.toLowerCase()} broke`, "muted"]);
            f.weapon = 0;
        }
    }

    _hit(att, vic, dmg, knock, how) {
        const a = att.ch.position, b = vic.ch.position;
        let nx = b.x - a.x, nz = b.z - a.z;
        const l = Math.hypot(nx, nz) || 1;
        nx /= l; nz /= l;
        this.stats.hits++;
        this._sound(how === "Snowball" ? "splat" : "hit", b, Math.min(1, 0.4 + dmg / 50));
        this._puff(b.x, b.y + CHEST, b.z, nx, nz, how === "Snowball" ? 18 : 8 + dmg * 0.3);
        if (att.player) {
            this.heat = 6;
            this.focus = vic;
            this._focusT = 6;
        }
        if (vic.remote) {
            this.net?.sendHit(vic.remote, dmg, nx * knock, nz * knock, how);
            return;
        }
        this._apply(att, vic, dmg, nx * knock, nz * knock);
    }

    /** A hit lands on a local fighter (the player or an AI rider). */
    _apply(att, vic, dmg, kx, kz) {
        const f = vic.f, ch = vic.ch;
        const poise = vic.npc ? vic.npc.poise : (ch.poise ?? 0.6);
        f.stamina -= dmg * (1.15 - 0.3 * poise);
        f.quiet = 0;
        if (!ch.rail) { ch.velocity.x += kx; ch.velocity.z += kz; }
        if (vic.player) {
            this.hurt = 1;
            this.heat = 6;
            this.focus = att;
            this._focusT = 6;
            this.rig.addTrauma(0.22 + dmg * 0.006);
            rumble(0.5, 0.8, 140);
        }
        const k = Math.hypot(kx, kz) || 1;
        if (f.stamina <= 0) this._down(att, vic, kx / k, kz / k, k);
        else if (vic.npc) this._provoke(vic, att);
    }

    _down(att, vic, nx, nz, knock) {
        const f = vic.f;
        f.stamina = 0;
        f.down = true;
        this.stats.downs++;
        if (vic.npc) vic.npc.brain.knock(nx, nz, 4 + knock * 2);
        else if (vic.player) vic.ch.crash(`Knocked down by ${att.name}`, nx, nz, this.rig);
        // Road Rash: knock an armed rider down bare-handed and the weapon is yours.
        let took = "";
        if (f.weapon > 0 && att.f && att.f.weapon === 0) {
            took = WEAPONS[f.weapon].name;
            att.f.weapon = f.weapon;
            att.f.uses = f.uses;
            f.weapon = 0;
            f.uses = 0;
        }
        if (att.player) {
            this._pending.push({ name: vic.name, points: KNOCKDOWN_POINTS[vic.kind] ?? 200, took });
        } else if (vic.player && took) {
            this._notes.push([`${att.name} took your ${took.toLowerCase()}`, "bail"]);
        }
        if (att.npc) {
            att.f.foe = null;
            att.f.rest = rand(5, 10);
            att.npc.brain.chase = null;
        }
        if (vic.npc) {
            f.foe = null;
            vic.npc.brain.chase = null;
        }
    }

    /** Hit, and still up: a rider who is not a beginner may come after whoever did it. */
    _provoke(vic, att) {
        const f = vic.f;
        if (this.mode === "off" || vic.npc.kind === "beginner" || att.remote) return;
        if (f.foe !== att) {
            f.foe = att;
            f.react = rand(0.25, 0.6);
        }
        f.foeT = Math.max(f.foeT, rand(7, 11));
    }

    // --------------------------------------------------------- AI riders

    _think(fi, dt) {
        const f = fi.f, ch = fi.ch, b = fi.npc.brain;
        if (this.mode === "off") {
            f.foe = null;
            b.chase = null;
            return;
        }
        if (ch.bail > 0 || b.down) { b.chase = null; return; }
        if (f.foe) {
            const fo = f.foe;
            f.foeT -= dt;
            const q = fo.ch.position, p = ch.position;
            const far = (q.x - p.x) ** 2 + (q.z - p.z) ** 2 > 50 * 50;
            if (far || fo.ch.bail > 0 || f.foeT <= 0 || !this.fighters.includes(fo)) {
                f.foe = null;
                f.rest = rand(3, 8);
            }
        }
        if (!f.foe && f.rowdy && this.mode === "rowdy" && f.rest <= 0) this._pickFoe(fi);
        const fo = f.foe;
        if (!fo) { b.chase = null; return; }

        // Ride alongside: a point beside the foe, on our side of them, a
        // little ahead; catch up from behind, ease off when past.
        const p = ch.position, q = fo.ch.position, v = fo.ch.velocity;
        const fs = Math.hypot(v.x, v.z);
        const fx = fs > 1 ? v.x / fs : Math.sin(fo.ch.facing || 0);
        const fz = fs > 1 ? v.z / fs : Math.cos(fo.ch.facing || 0);
        const rx = fz, rz = -fx;
        const ex = p.x - q.x, ez = p.z - q.z;
        const side = ex * rx + ez * rz >= 0 ? 1 : -1;
        const behind = -(ex * fx + ez * fz);
        const c = b.chase || (b.chase = { x: 0, z: 0, speed: 0, ch: null });
        c.x = q.x + rx * side * 1.25 + fx * 0.6;
        c.z = q.z + rz * side * 1.25 + fz * 0.6;
        c.speed = Math.max(3, fs + Math.max(-4, Math.min(8, behind * 0.9)));
        c.ch = fo.ch;

        if (!ch.grounded || ch.rail || f.atk || f.cd > 0 || f.react > 0) return;
        const d = Math.hypot(ex, ez);
        const W = WEAPONS[f.weapon];
        if (d <= W.reach && Math.abs(p.y - q.y) < 1.4) {
            this._start(fi, !f.weapon && Math.random() < 0.25 ? "shove" : "swing", fo);
            f.react = rand(0.15, 0.5);
        } else if (f.rowdy && behind > 6 && d < 26 && f.snowCd <= 0 && Math.random() < 0.9 * dt) {
            this._start(fi, "throw", fo);
            f.react = rand(0.3, 0.8);
        }
    }

    /** A rowdy rider looks for someone to fight: the player most of all. */
    _pickFoe(fi) {
        const p = fi.ch.position;
        let total = 0;
        const cands = [];
        for (const t of this.fighters) {
            if (t === fi || t.remote || t.ch.bail > 0) continue;
            const q = t.ch.position;
            const d2 = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
            if (d2 > 30 * 30 || Math.abs(q.y - p.y) > 8) continue;
            const w = t.player ? 3 : t.rowdy ? 0.5 : 1;
            cands.push(t, w);
            total += w;
        }
        if (!total) { fi.f.rest = rand(1, 3); return; }
        let r = Math.random() * total;
        for (let i = 0; i < cands.length; i += 2) {
            r -= cands[i + 1];
            if (r <= 0) {
                fi.f.foe = cands[i];
                fi.f.foeT = rand(9, 15);
                fi.f.react = rand(0.3, 0.8);
                return;
            }
        }
    }

    // -------------------------------------------------------- snowballs

    _throw(fi, a) {
        const ch = fi.ch, p = ch.position, S = SNOWBALL;
        const ox = p.x + a.dx * 0.3, oy = p.y + 1.55, oz = p.z + a.dz * 0.3;
        let t = a.target;
        if (fi.player && !t) {
            // Aim assist: the rider nearest the camera's line, within 25 degrees.
            let best = Math.cos(25 * Math.PI / 180);
            for (const c of this.fighters) {
                if (c === fi || c.ch.bail > 0) continue;
                const q = c.ch.position, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
                if (d < 2 || d > S.range) continue;
                const cos = (dx * a.dx + dz * a.dz) / d;
                if (cos > best) { best = cos; t = c; }
            }
        }
        const pv = ch.velocity;
        let vx, vy, vz;
        if (t) {
            // Lead the target: where it will be when the ball gets there,
            // on the snow if it is riding (it keeps dropping down the slope).
            const q = t.ch.position, tv = t.ch.velocity;
            const rx = q.x - ox, rz = q.z - oz;
            let T = Math.min(1.4, Math.max(0.12, Math.hypot(rx, rz) / S.speed));
            for (let i = 0; i < 2; i++) T = Math.min(1.4, Math.max(0.12, Math.hypot(rx + tv.x * T - pv.x * T, rz + tv.z * T - pv.z * T) / S.speed));
            const fx = q.x + tv.x * T, fz = q.z + tv.z * T;
            const fy = t.ch.grounded !== false ? this.terrain.heightAt(fx, fz) : q.y + (tv.y || 0) * T;
            vx = (fx - ox) / T;
            vz = (fz - oz) / T;
            vy = (fy + CHEST - oy) / T + 0.5 * S.gravity * T;
        } else {
            vx = pv.x + a.dx * S.speed;
            vz = pv.z + a.dz * S.speed;
            vy = 3.5;
        }
        this.shots.push({ x: ox, y: oy, z: oz, vx, vy, vz, t: 0, owner: fi, visual: false });
        this.stats.throws++;
        this._sound("throw", p, 0.5);
        if (fi.player) this.net?.sendShot([ox, oy, oz], [vx, vy, vz]);
    }

    _fly(dt) {
        const S = SNOWBALL, shots = this.shots;
        for (let i = shots.length - 1; i >= 0; i--) {
            const s = shots[i];
            s.vy -= S.gravity * dt;
            s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
            s.t += dt;
            let dead = s.t > S.life;
            if (!dead) {
                for (const fi of this.fighters) {
                    if (fi === s.owner || fi.ch.bail > 0) continue;
                    // The rider's body: a capsule from the knees to the head.
                    const q = fi.ch.position;
                    const dx = q.x - s.x, dz = q.z - s.z;
                    const by = Math.max(q.y + 0.35, Math.min(q.y + 1.6, s.y));
                    const dy = by - s.y;
                    if (dx * dx + dy * dy + dz * dz > S.radius * S.radius) continue;
                    if (s.visual) this._puff(s.x, s.y, s.z, s.vx * 0.05, s.vz * 0.05, 14);
                    else this._hit(s.owner, fi, S.damage, S.knock, "Snowball");
                    dead = true;
                    break;
                }
            }
            if (!dead && s.y < this.terrain.heightAt(s.x, s.z)) {
                this._puff(s.x, s.y + 0.05, s.z, s.vx * 0.03, s.vz * 0.03, 10);
                dead = true;
            }
            if (dead) {
                shots[i] = shots[shots.length - 1];
                shots.pop();
            }
        }
    }

    // ------------------------------------------------------- multiplayer

    /** A friend hit our rider. */
    _netHit(m, name) {
        if (this.mode === "off") return;
        const num = (v, lo, hi) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);
        const att = this._remotes.get(m.id) || { name, remote: m.id, ch: this.player };
        this._sound(m.w === "Snowball" ? "splat" : "hit", this.player.position, 0.8);
        this._apply(att, this.you, num(m.d, 0, 60), num(m.kx, -6, 6), num(m.kz, -6, 6));
    }

    /** A friend threw a snowball: draw it (their game decides what it hits). */
    _netShot(m) {
        const owner = this._remotes.get(m.id);
        if (!owner || !Array.isArray(m.p) || !Array.isArray(m.v)) return;
        const n = (a, i) => (typeof a[i] === "number" && Number.isFinite(a[i]) ? a[i] : 0);
        this.shots.push({
            x: n(m.p, 0), y: n(m.p, 1), z: n(m.p, 2),
            vx: Math.max(-60, Math.min(60, n(m.v, 0))), vy: Math.max(-60, Math.min(60, n(m.v, 1))),
            vz: Math.max(-60, Math.min(60, n(m.v, 2))), t: 0, owner, visual: true,
        });
    }

    // ------------------------------------------------------------- show

    /** Attack and weapon state onto the controller, where the figure's pose reads it. */
    _pose(fi) {
        const ch = fi.ch, a = fi.f.atk;
        if (a) {
            const p = Math.min(1, a.t / a.dur);
            ch.atkPhase = p;
            ch.atk01 = Math.max(0, Math.min(1, p / 0.12, (1 - p) / 0.3));
            ch.atkKind = ATK[a.kind];
            ch.atkDirX = a.dx;
            ch.atkDirZ = a.dz;
        } else {
            ch.atk01 = 0;
            ch.atkPhase = 0;
        }
        ch.weapon = fi.f.weapon;
    }

    /** Who the HUD shows: the last rider in a fight with the player, else the nearest one coming for them. */
    _updateFocus(dt) {
        this._focusT -= dt;
        const p = this.player.position;
        if (this.focus && (this._focusT <= 0 || !this.fighters.includes(this.focus))) this.focus = null;
        if (this.focus) return;
        let bd = 25 * 25;
        for (const t of this.fighters) {
            if (!t.f || t.f.foe !== this.you) continue;
            const q = t.ch.position, d2 = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
            if (d2 < bd) { bd = d2; this.focus = t; }
        }
        if (this.focus) this.heat = Math.max(this.heat, 1);
    }

    _sound(kind, at, level) {
        const c = this.rig.camera.position;
        const d = Math.hypot(at.x - c.x, at.y - c.y, at.z - c.z);
        if (d > 45) return;
        this.sfx.fight?.(kind, level * Math.max(0.15, 1 - d / 45));
    }

    _puff(x, y, z, vx, vz, n) {
        const s = this.spray;
        if (!s) return;
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, out = 0.6 + Math.random() * 1.6;
            s.emit(x, y, z, vx + Math.cos(a) * out, 0.4 + Math.random() * 1.4, vz + Math.sin(a) * out,
                0.04 + Math.random() * 0.07, 0.5 + Math.random() * 0.7, 0, 3.5);
        }
    }

    /** For the HUD: the player's bar and weapon, and the rider opposite. */
    get view() {
        const f = this.you.f, o = this.focus;
        return {
            show: this.mode !== "off" && (this.heat > 0 || f.stamina < f.max - 1),
            stamina: f.stamina / f.max,
            weapon: f.weapon ? WEAPONS[f.weapon].name : "",
            uses: f.uses,
            foe: o ? { name: o.name, stamina: o.f ? o.f.stamina / o.f.max : -1, weapon: o.f && o.f.weapon ? WEAPONS[o.f.weapon].name : "" } : null,
            hurt: this.hurt,
        };
    }
}

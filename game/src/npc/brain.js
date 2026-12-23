/**
 * The AI rider's brain: it works the same controls the player does.
 *
 * Each frame `think` writes a controls object (the shape of core/input.js's
 * `input`) that the rider's CharacterController reads instead of the pad, and
 * `after` patches the few things a person does that the controller has no
 * input for: sitting down in the snow and getting back up.
 *
 * Three kinds:
 *   beginner  slow, wide, nervous traverses across the fall line, braking hard,
 *             falling often and taking a while to get up.
 *   cruiser   steady linked carves at medium speed, the odd ollie.
 *   park      fast; picks the next kicker or rail down the hill, lines up on it,
 *             times the pop (going for the perfect window), spins, flips and
 *             grabs to fit the air it gets, and sometimes asks for one rotation
 *             too many and bails.
 *
 * Everyone steers around light towers, slalom poles, park features they are
 * not riding, each other and (loosely) the player.
 */

import { rideTogether } from "../world/resort.js";
import { angleDelta } from "../character/controller.js";

export function rand(a, b) {
    return a + Math.random() * (b - a);
}

/** A controls object: the fields the controller reads from core/input.js. */
export function newControls() {
    return {
        moveX: 0, moveZ: 0, spinAxis: 0, flipAxis: 0, powerCarve: 0,
        jumpHeld: false, jumpPressed: false, jumpReleased: false,
        lean: 0, tuck: 0, brake: 0, grab: 0,
    };
}

/**
 * Per kind: speed band (m/s), mass (kg), poise (0..1, staying upright), the
 * share on skis, falls per second on open snow, and trick ambition.
 */
export const KINDS = {
    beginner: {
        speed: [2.2, 4.8], mass: [50, 95], poise: [0.12, 0.32], ski: 0.45,
        falls: 0.07, steerMax: 0.55, steerGain: 1.4, avoidPlayer: 7,
    },
    cruiser: {
        speed: [9, 14.5], mass: [60, 95], poise: [0.45, 0.7], ski: 0.4,
        falls: 0.004, steerMax: 1, steerGain: 2.4, avoidPlayer: 4.5,
    },
    park: {
        speed: [13, 19], mass: [55, 85], poise: [0.6, 0.85], ski: 0.15,
        falls: 0, steerMax: 1, steerGain: 3, avoidPlayer: 2.5,
    },
};

const G = 17;
const SPIN_RATE = Math.PI * 4;
const FLIP_RATE = Math.PI * 3.2;
const FEATURE_AHEAD_MIN = 12, FEATURE_AHEAD_MAX = 95;
/** The next feature of a park line can be picked this close, when the rider is already in its lane. */
const LINE_AHEAD_MIN = 4, LINE_LANE = 3;
/** Land at least this far before the next foot of a line, to set up its pop. */
const LINE_SETUP = 16;
/** Charges a line rider may hold (seconds), biggest first; 0.5 is in the perfect window. */
const LINE_CHARGES = [0.59, 0.5, 0.4, 0.28, 0.15, 0];

export class Brain {
    /** @param {import("./npcs.js").NpcRider} r */
    constructor(r) {
        this.r = r;
        this.K = KINDS[r.kind];
        this.in = r.ch.input;
        this.targetSpeed = rand(this.K.speed[0], this.K.speed[1]);
        // Beginners: which way across the hill, how steep a traverse, for how long.
        this.side = Math.random() < 0.5 ? -1 : 1;
        this.traverse = rand(0.95, 1.3);
        this.turnIn = rand(2, 6);
        // Cruisers and park rats: the carve rhythm.
        this.phase = Math.random() * Math.PI * 2;
        this.period = rand(2.6, 4.6);
        this.amp = r.kind === "park" ? rand(0.25, 0.45) : rand(0.4, 0.8);
        this.drift = rand(-0.2, 0.2);
        /** Feature being ridden at, or null. */
        this.target = null;
        /**
         * Set by the fight system (combat/combat.js) while this rider goes
         * after someone: { x, z, speed, ch } a point to ride at, the speed to
         * hold, and the controller being chased (not steered around).
         */
        this.chase = null;
        this.plan = null;
        this.down = null;
        this.stuck = 0;
        this._hold = 0;
        this._look = rand(0, 0.5);
        this._wasGrounded = true;
        this._wasRail = false;
        this._afterBail = 0;
        this._ollie = 0;
    }

    startFacing() {
        if (this.r.kind === "beginner") return this.side * this.traverse;
        return rand(-0.3, 0.3);
    }

    /** Release any claim before the rider goes. */
    drop() {
        if (this.target) this.r.system.claims.delete(this.target.key);
        this.target = null;
    }

    // --------------------------------------------------------------- think

    think(dt) {
        const r = this.r, ch = r.ch, I = this.in, K = this.K;
        const wasHeld = I.jumpHeld;
        I.jumpPressed = false;
        I.jumpReleased = false;
        I.moveZ = 0;
        I.grab = 0;
        I.tuck = 0;
        I.brake = 0;

        this.stuck = ch.speed < 0.6 && !this.down && ch.bail <= 0 ? this.stuck + dt : 0;

        // Down in the snow, or a bail still running: hands off.
        if (this.down || ch.bail > 0) {
            I.moveX = 0;
            I.jumpHeld = false;
            if (this.target) this.drop();
            this.plan = null;
            this._afterBail = rand(0.4, 1.1);
            return;
        }
        if (this._afterBail > 0) {
            // Up again: a moment to sort yourself out, then carry on.
            this._afterBail -= dt;
            I.moveX = 0;
            I.brake = ch.speed > 1.5 ? 0.4 : 0;
            I.jumpHeld = false;
            return;
        }

        if (ch.rail) { this._rail(dt, wasHeld); this._wasGrounded = false; return; }
        if (!ch.grounded) { this._air(dt, wasHeld); this._wasGrounded = false; return; }
        this.plan = null;
        // Just down from a jump or a rail: look for the next feature now, so a
        // park line's next takeoff is picked before it is steered around.
        if (!this._wasGrounded) this._look = 0;
        this._wasGrounded = true;

        // ---------------------------------------------------- choose a line
        let want = 0;
        const p = ch.position;
        const chase = this.chase;
        if (chase) {
            if (this.target) this.drop();
            want = Math.atan2(chase.x - p.x, chase.z - p.z);
        } else if (r.kind === "beginner") {
            this.turnIn -= dt;
            if (this.turnIn <= 0) {
                this.side = -this.side;
                this.traverse = rand(0.9, 1.3);
                this.turnIn = rand(3.5, 7.5);
            }
            want = this.side * this.traverse;
        } else {
            this.phase += (Math.PI * 2 * dt) / this.period;
            want = this.drift + this.amp * Math.sin(this.phase);
            if (r.kind === "park") {
                this._look -= dt;
                if (!this.target && this._look <= 0) {
                    this._look = 0.4;
                    this._pick();
                }
                if (this.target) {
                    const w = this._approach(dt, wasHeld);
                    if (w !== null) want = w;
                }
            } else if (this._ollie <= 0 && Math.random() < 0.05 * dt && ch.speed > 7) {
                this._ollie = rand(0.08, 0.35);
            }
        }
        if (this._ollie > 0 && !this.target) {
            this._ollie -= dt;
            I.jumpHeld = this._ollie > 0;
            if (!I.jumpHeld && wasHeld) I.jumpReleased = true;
        }

        this.pace = this.targetSpeed;
        if (this.partner && !chase) want = rideTogether(this, want);
        want += this._avoid();
        if (want > 1.45) want = 1.45;
        if (want < -1.45) want = -1.45;

        // ---------------------------------------------------------- steer
        const err = angleDelta(ch.facing, want);
        let steer = err * K.steerGain;
        // Beginners wobble.
        if (r.kind === "beginner") steer += Math.sin(this.phase += dt * 5.3) * 0.12;
        I.moveX = Math.max(-K.steerMax, Math.min(K.steerMax, steer));

        // ---------------------------------------------------------- speed
        const tgt = chase ? chase.speed : this.target ? Math.max(this.targetSpeed, 14) : this.pace;
        const ds = tgt - ch.speed;
        if (ds > 0.5) I.tuck = Math.min(1, ds * 0.25);
        else if (ds < -0.5 && ch.speed > 1.5) I.brake = Math.min(1, -ds * 0.22);

        // --------------------------------------------------- the odd fall
        if (K.falls > 0 && ch.speed > 1) {
            const risk = K.falls * (1 + ch.speed / 5 + Math.abs(I.moveX) * 1.5) * (1.2 - r.poise);
            if (Math.random() < risk * dt) this.fall();
        }
    }

    /** Choose the next kicker or rail down the hill that can be reached. */
    _pick() {
        const r = this.r, sys = r.system, p = r.ch.position;
        let best = null, bestD = 1e9;
        sys.eachFeature(p.x - 45, p.z + LINE_AHEAD_MIN, p.x + 45, p.z + FEATURE_AHEAD_MAX, (k) => {
            const ez = k.z - p.z, ex = k.x - p.x;
            // In a line's lane its next feature is close by design.
            const min = k.line && Math.abs(ex) < LINE_LANE ? LINE_AHEAD_MIN : FEATURE_AHEAD_MIN;
            if (ez < min || ez > FEATURE_AHEAD_MAX) return;
            // Reachable: no further across than the hill ahead allows.
            if (Math.abs(ex) > ez * 0.55 + 2) return;
            if (k.pipe || k.runout || sys.claims.has(k.key)) return;
            if (k.rail && !sys.park.rails.has(k.id)) return;
            const d = ez + Math.abs(ex) * 1.5;
            if (d < bestD) { bestD = d; best = k; }
        });
        if (best) {
            this.target = best;
            sys.claims.set(best.key, r);
            this._hold = 0;
            this._wasRail = false;
            this._perfect = Math.random() < 0.6;
            this._lineQ = undefined;
        }
    }

    /**
     * In a park line, the biggest charge (seconds) whose air lands at least
     * LINE_SETUP before the next feature's foot; null off a line. Air comes
     * from the lip's angle and the pop, as the controller flies it; the 0.85
     * matches measured air off a medium kicker (2.11 s at 18 m/s, full pop).
     */
    _lineCharge(k, sp) {
        if (!k.line || !k.next) return null;
        const room = k.next - k.L - LINE_SETUP;
        const lip = (2 * k.H) / k.L;
        for (const q of LINE_CHARGES) {
            const c = q / 0.6, kk = c * (0.55 + 0.45 * c);
            const pop = q > 0 ? 4.8 + 5.8 * kk : 0;
            const perf = q >= 0.45 && q <= 0.55 ? 1.2 : 1;
            const w = (sp * (lip - 0.27) + pop) * perf + 0.27 * sp;
            const T = (0.85 * (w + Math.sqrt(w * w + 2 * G * k.H))) / G;
            if (0.97 * sp * T <= room) return q;
        }
        return 0;
    }

    /** Line up on the target; returns a heading, or null when it is given up. */
    _approach(dt, wasHeld) {
        const k = this.target, ch = this.r.ch, I = this.in, p = ch.position;
        const ex = p.x - k.x, ez = p.z - k.z;
        const t = ex * k.dx + ez * k.dz;          // along the ramp from its foot
        const e = ex * k.dz - ez * k.dx;          // across it
        if (t > k.L + 2 || Math.abs(e) > Math.max(7, -t * 0.8) || t < -120) {
            this.drop();
            return null;
        }
        // Pure pursuit of a point on the ramp's center line.
        const look = Math.max(5, ch.speed * 0.6);
        const qt = Math.min(t + look, k.L + 3);
        const qx = k.x + k.dx * qt, qz = k.z + k.dz * qt;
        const want = Math.atan2(qx - p.x, qz - p.z);
        if (k.rail) return want;          // ride straight up the feed: the rail takes us

        // The pop: hold so the charge peaks at the lip, release just before it.
        // In a line, only as big a pop as lands before the next feature.
        const toLip = k.L - t;
        const sp = Math.max(ch.speed, 4);
        if (this._lineQ === undefined && t > -12) this._lineQ = this._lineCharge(k, sp);
        const q = this._lineQ ?? (this._perfect ? 0.5 : 0.59);
        const holdFor = this._lineQ == null ? (this._perfect ? 0.5 : 0.6) : q + 0.01;
        if (q > 0 && t > -3 && toLip / sp < holdFor + 0.04 && toLip > 0) {
            this._hold += dt;
            I.jumpHeld = true;
            const charge = ch._charge || 0;
            const ready = charge >= q;
            if (ready || toLip / sp < 0.05) {
                I.jumpHeld = false;
                I.jumpReleased = true;
            }
        } else {
            I.jumpHeld = false;
            if (wasHeld) I.jumpReleased = true;
        }
        return want;
    }

    /** On a rail: ride it, pop off the end with a charge. */
    _rail(dt, wasHeld) {
        const ch = this.r.ch, I = this.in, rl = ch.rail;
        // Keep the board level: push against the balance needle. Less poised
        // riders correct late and weakly, and sometimes fall off.
        const k = 0.2 + 0.7 * this.r.poise * this.r.poise;
        I.moveX = Math.max(-1, Math.min(1, -(ch.railBal * 2.4 + ch._railBalV * 0.7) * k));
        const s = ch._railS || 0, dir = ch._railDir || 1;
        const left = dir > 0 ? rl.length - s : s;
        const sp = Math.max(4, ch.speed);
        // Mid-line, roll off the end to stay low for the next feature; a big
        // pop would fly past its takeoff.
        const tgt = this.target;
        I.jumpHeld = !(tgt && tgt.line && tgt.next > 0) && left / sp < 0.62;
        this._wasRail = true;
    }

    /** In the air: run the trick plan. */
    _air(dt, wasHeld) {
        const r = this.r, ch = r.ch, I = this.in;
        I.jumpHeld = false;
        I.moveX = 0;
        // Off the kicker: on to the next one. A crest or berm hop on the way
        // to it keeps the target (in a line one often comes just before it).
        if (this.target && !this.target.rail && ch.launch !== "crest" && ch.launch !== "berm") this.drop();
        // Off a rail's feed ramp, on the way onto the rail: no tricks.
        if (this.target && this.target.rail && !this._wasRail) return;
        if (!this.plan) this.plan = this._planTrick();
        const P = this.plan;
        if (!P) return;
        P.t += dt;
        if (P.t < 0.06) return;   // let the takeoff latch clear
        // Time to the snow from here.
        const hAbove = Math.max(0, ch.position.y - ch.groundY);
        const tLand = (ch.vy + Math.sqrt(Math.max(0, ch.vy * ch.vy + 2 * G * hAbove))) / G;
        // A greedy rider keeps winding until the snow comes up: that lands
        // wherever the rotation happens to be, often a bail.
        if (P.greedy ? tLand > 0.06 : P.spin && Math.abs(ch.spin) < P.spin - 0.55 && tLand > 0.12) I.moveX = P.dir;
        if (P.flip && Math.abs(ch.flip) < P.flip - 1.0 && tLand > 0.2) I.moveZ = P.flipDir;
        if (P.grab && P.t > 0.12 && tLand > P.letGo) I.grab = P.grab;
    }

    /** What to throw, from the air the takeoff gives. */
    _planTrick() {
        const r = this.r, ch = r.ch;
        const why = ch.launch;
        if (why === "crest" || why === "berm") return null;
        // Airtime from the takeoff speed, plus the slope falling away under a
        // forward-moving rider.
        const T = (2 * Math.max(0, ch.vy)) / G + Math.min(0.6, ch.speed * 0.018);
        const P = { t: 0, spin: 0, dir: Math.random() < 0.5 ? -1 : 1, flip: 0, flipDir: -1, grab: 0, letGo: 0.3 };
        if (r.kind === "park") {
            const budget = SPIN_RATE * Math.max(0, T - 0.32);
            let halves = Math.floor(budget / Math.PI);
            halves = Math.min(halves, 6);
            if (Math.random() < 0.15) halves = 0;
            P.spin = halves * Math.PI;
            // Sometimes one too many: keep spinning into the landing.
            P.greedy = halves > 0 && Math.random() < 0.08 + 0.3 * (1 - r.poise);
            if (T > 1.25 && Math.random() < 0.35) {
                P.flip = Math.PI * 2;
                P.flipDir = Math.random() < 0.6 ? -1 : 1;
                // Off-axis: a spin over a flip needs the time for both.
                if (P.spin > Math.PI * 2) P.spin = Math.PI * 2;
            }
            if (T > 0.7 && Math.random() < 0.75) P.grab = 1 + Math.floor(Math.random() * 5);
        } else if (r.kind === "cruiser") {
            if (T > 0.6 && Math.random() < 0.3) P.spin = Math.PI;
            if (T > 0.5 && Math.random() < 0.5) P.grab = 1 + Math.floor(Math.random() * 5);
        } else {
            return null;
        }
        return P;
    }

    /** Heading bias away from everything in the way, radians. */
    _avoid() {
        const r = this.r, ch = r.ch, sys = r.system, p = ch.position;
        const fx = Math.sin(ch.facing), fz = Math.cos(ch.facing);
        const rx = fz, rz = -fx;
        const look = Math.max(9, Math.min(34, ch.speed * 2.2));
        let bias = 0;
        const test = (ox, oz, rad, w) => {
            const ex = ox - p.x, ez = oz - p.z;
            const a = ex * fx + ez * fz;
            if (a < -1 || a > look) return;
            const lat = ex * rx + ez * rz;
            const need = rad + 0.9;
            if (Math.abs(lat) >= need) return;
            const urg = (1 - Math.max(0, a) / look) * (1 - Math.abs(lat) / need);
            bias -= (lat >= 0 ? 1 : -1) * urg * w;
        };
        const tgt = this.target;
        sys.eachFeature(p.x - look, p.z - 4, p.x + look, p.z + look, (k) => {
            if (k === tgt || k.runout) return;
            const len = k.L + (k.rail ? k.railLen : 0.8 * k.H + 1);
            const rad = k.rail ? 1.3 : k.W * 0.5 + 0.6;
            for (let s = 0.5; s < len; s += Math.max(2, rad)) test(k.x + k.dx * s, k.z + k.dz * s, rad, 1.1);
        });
        sys.eachCourse(p.x - look, p.z - 4, p.x + look, p.z + look, (c) => {
            for (const g of c.gates) {
                test(g.x - 2.7, g.z, 0.7, 0.9);
                test(g.x + 2.7, g.z, 0.7, 0.9);
            }
        });
        for (const t of sys.night.pylons.values()) {
            if (Math.abs(t.x - p.x) < look && Math.abs(t.z - p.z) < look) test(t.x, t.z, 0.8, 1.2);
        }
        for (const o of sys.obstacles) {
            o.forEachSolidNear(p.x - look, p.z - look, p.x + look, p.z + look, (x, z, rad) => test(x, z, rad + 0.3, 1.2));
        }
        const chased = this.chase ? this.chase.ch : null;
        const pl = sys.player.position;
        if (chased !== sys.player) test(pl.x, pl.z, this.K.avoidPlayer * 0.5, 0.8);
        for (const o of sys.riders) {
            if (o === r || o.ch === chased) continue;
            const q = o.ch.position;
            if (Math.abs(q.x - p.x) < look && Math.abs(q.z - p.z) < look) test(q.x, q.z, 1.6, 0.6);
        }
        return Math.max(-1.1, Math.min(1.1, bias));
    }

    // --------------------------------------------------------------- falls

    /**
     * Sit down in the snow, or go onto the knees, stay there a while, get up.
     * A snowboarder goes over sideways (heel side onto the backside, toe side
     * onto the knees), a skier backward or forward.
     */
    fall() {
        const ch = this.r.ch;
        const back = Math.random() < 0.65;
        const lie = this.r.kind === "beginner" ? rand(1.4, 3.4) : rand(0.6, 1.2);
        const board = this.r.gear === "board";
        this.down = {
            t: 0, lie, rise: 0.9, cur: 0,
            axis: board ? "roll" : "flip",
            to: board ? (back ? -rand(1.2, 1.4) : rand(1.0, 1.2)) : (back ? rand(1.15, 1.35) : -rand(0.9, 1.1)),
        };
        ch.bail = lie + 1.1;
        ch._tumbleFlip = 0;
        ch._tumbleSpin = 0;
        ch.velocity.x *= 0.5;
        ch.velocity.z *= 0.5;
        this.falls = (this.falls || 0) + 1;
    }

    /** Knocked over by another rider: the controller's crash, scaled to the hit. */
    knock(nx, nz, hit) {
        const ch = this.r.ch;
        this.down = null;
        ch.crash("Knocked down", nx, nz, { addTrauma() {}, fovKick() {} });
        const k = Math.max(0.35, Math.min(1, hit / 10));
        ch._tumbleFlip *= k;
        ch._tumbleSpin *= k;
        // Beginners stay down a while after.
        if (this.r.kind === "beginner") ch.bail += rand(0.8, 1.8);
        this.knockedAt = this.r.system._t;
    }

    /** After the controller: ease into the sit-down and out of it, and stop the slide. */
    after(dt) {
        const d = this.down, ch = this.r.ch;
        if (!d) return;
        d.t += dt;
        const h = Math.min(dt, 1 / 30);
        const k = Math.exp(-(d.t < 0.35 ? 3 : 9) * h);
        ch.velocity.x *= k;
        ch.velocity.z *= k;
        const want = d.t < d.lie ? d.to : 0;
        d.cur += (want - d.cur) * (1 - Math.exp(-(d.t < d.lie ? 9 : 4) * h));
        if (d.t > d.lie + d.rise) this.down = null;
    }

    /** Last touches to the drawn state: the sit-down rotation, about a low pivot. */
    dress(s) {
        const d = this.down;
        if (!d) return;
        s[d.axis] = d.cur;
        s.pivot = 0.85 - 0.55 * Math.min(1, Math.abs(d.cur / d.to));
    }
}

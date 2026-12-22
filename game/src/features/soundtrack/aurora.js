/**
 * Aurora hour: every few minutes of riding at night the aurora swells over ten
 * seconds until it fills the sky and colors the snow. For a minute, gravity in
 * the air eases and clears pay double. It dims over its last ten seconds.
 *
 *   wait   riding, until the next one
 *   swell  the sky builds; nothing else changes yet
 *   on     the minute, on the clock in the HUD
 *   hold   time is up while the rider is in the air: all of it stays until they land
 *   fade   the sky settles
 *
 * Gravity changes only with the board on something solid, so a flight has one
 * gravity from the lip to the snow and every ramp's aim holds.
 */

/** Seconds of night riding before the first, and between the end of one and the next. */
const FIRST = [80, 130];
const BETWEEN = [200, 300];
const SWELL = 10;
export const LENGTH = 60;
const WARN = 10;
const FADE = 6;
/** Slower than this is standing around, m/s. */
const RIDING = 5;
/** Share of the normal gravity, and what clears are multiplied by. */
export const EASED = 0.6;
const CLEARS = 2;
/** The sky at the end of the warning, as a share of its peak. */
const DIM = 0.35;

const between = ([a, b]) => a + (b - a) * Math.random();
const smooth = (k) => k * k * (3 - 2 * k);

export class Aurora {
    /** @param {any} game @param {{ onPeak: () => void }} hooks */
    constructor(game, hooks) {
        this.game = game;
        this.hooks = hooks;
        this.enabled = true;
        /** @type {"wait"|"swell"|"on"|"hold"|"fade"} */
        this.phase = "wait";
        this.wait = between(FIRST);
        /** Seconds left of the minute. */
        this.left = 0;
        /** How far the sky has swollen, 0..1. */
        this.swell = 0;
        this._t = 0;
        this._from = 0;
        this._warned = false;
        this._gain = false;
        this._buildHud();
    }

    /** Gravity is eased and clears pay double. */
    get active() {
        return this.phase === "on" || this.phase === "hold";
    }

    /** Night, switched on, and no mode with its own rules. */
    get allowed() {
        const { night, runs } = this.game;
        return this.enabled && night.enabled && !(runs.state !== "free" && runs.mode.fair);
    }

    /** Begin the swell now (the clock does this by itself). */
    start() {
        if (this.phase !== "wait" || !this.allowed) return false;
        this.phase = "swell";
        this._t = 0;
        this.game.hud.logLine("The aurora is building", "", "rank");
        return true;
    }

    _end(phase) {
        this.phase = phase;
        this._t = 0;
        this._from = this.swell;
        this.left = 0;
        this.wait = between(BETWEEN);
    }

    /** Before the rider moves. */
    score(dt) {
        const { character: ch, tricks, hound } = this.game;
        if (!(dt > 0)) return;
        this._t += dt;
        const solid = ch.grounded || !!ch.rail || !!ch.captor;

        if (!this.allowed && this.phase !== "wait" && this.phase !== "fade") this._end("fade");

        if (this.phase === "wait") {
            if (this.allowed && ch.speed > RIDING && ch.bail <= 0) this.wait -= dt;
            // One big thing at a time: not while the beast is out.
            if (this.wait <= 0 && !hound?.active) this.start();
        } else if (this.phase === "swell") {
            this.swell = smooth(Math.min(1, this._t / SWELL));
            if (this._t >= SWELL && solid && ch.bail <= 0) this._peak();
        } else if (this.phase === "on") {
            this.left = Math.max(0, this.left - dt);
            if (this.left < WARN) {
                if (!this._warned) {
                    this._warned = true;
                    this.game.hud.logLine("The aurora is fading", "", "rank");
                }
                this.swell = DIM + (1 - DIM) * (this.left / WARN);
            }
            if (this.left <= 0) {
                if (solid) this._end("fade");
                else this.phase = "hold";
            }
        } else if (this.phase === "hold") {
            if (solid) this._end("fade");
        } else if (this.phase === "fade") {
            this.swell = this._from * (1 - smooth(Math.min(1, this._t / FADE)));
            if (this._t >= FADE) {
                this.swell = 0;
                this.phase = "wait";
            }
        }

        // Only ever between plain gravity and ours: another feature's value stands.
        if (solid) {
            if (this.active && ch.ext.gravity === 1) ch.ext.gravity = EASED;
            else if (!this.active && ch.ext.gravity === EASED) ch.ext.gravity = 1;
        }
        // Clears are scored on landing, before this runs again, so a flight that
        // began in the hour is paid in full. A mode with its own rules ends it at once.
        const g = tricks.gain;
        if (this.active && g.over === 1) {
            g.over = CLEARS;
            this._gain = true;
        } else if (!this.active && this._gain) {
            if (g.over === CLEARS) g.over = 1;
            this._gain = false;
        }
    }

    _peak() {
        this.phase = "on";
        this.left = LENGTH;
        this.swell = 1;
        this._warned = false;
        this.game.hud._card_("gap", "Aurora hour", "Clears pay double", "Lighter gravity for a minute", null);
        this.game.rig.addTrauma?.(0.12);
        this.hooks.onPeak();
    }

    /** Before the scene renders: the sky, and the clock. */
    draw() {
        this.game.sky.swell = this.swell;
        // The card says it first.
        const show = this.active && this.left < LENGTH - 3;
        if (show !== this._shown) {
            this._shown = show;
            if (show) this.game.hud.region("top")?.append(this.el);
            else this.el.remove();
        }
        if (!show) return;
        const s = this.phase === "hold" ? "until you land" : `${Math.ceil(this.left)} s`;
        if (s !== this._text) {
            this._text = s;
            this.time.textContent = s;
            this.el.classList.toggle("low", this.left <= WARN);
        }
        this.bar.style.transform = `scaleX(${(this.left / LENGTH).toFixed(3)})`;
    }

    _buildHud() {
        const el = (this.el = document.createElement("div"));
        el.className = "st-aurora";
        const name = document.createElement("span");
        name.className = "st-aurora-name";
        name.textContent = "Aurora hour";
        this.time = document.createElement("span");
        this.time.className = "st-aurora-time";
        // The HUD is a live region: a clock read out every second is noise.
        this.time.setAttribute("aria-hidden", "true");
        const track = document.createElement("div");
        track.className = "st-aurora-bar";
        this.bar = document.createElement("i");
        track.append(this.bar);
        el.append(name, this.time, track);
        this._shown = false;
        this._text = "";
    }
}

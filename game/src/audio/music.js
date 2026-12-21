/**
 * Music: a shuffled playlist of CC0 tracks (see public/music/CREDITS.md),
 * played through the sound engine's AudioContext so M mutes it too.
 *
 * Short loops repeat until they have filled `seconds`; full tracks play to
 * their end. A bail muffles the music for a moment (a low-pass sweep and a
 * duck), so the hit lands in the ears as well as on screen. N skips a track.
 * So does the pad's View (Back) button. The name of each track shows briefly
 * at the bottom left.
 */

const BASE = import.meta.env.BASE_URL + "music/";

const TRACKS = [
    { file: "final-hour.ogg", title: "Final Hour", artist: "isaiah658" },
    { file: "empacotatron.ogg", title: "Empacotatron", artist: "Fupi" },
    { file: "shine-blitz.ogg", title: "Shine Blitz", artist: "zesona", seconds: 123 },
    { file: "bright-melodic-edm.ogg", title: "Bright Melodic EDM", artist: "Fupi", seconds: 55 },
];

const LEVEL = 0.55;
const TITLE_TIME = 4.5;

export class Music {
    /** @param {import("./sfx.js").Sfx} sfx */
    constructor(sfx) {
        this.sfx = sfx;
        /** Music level (the pause menu's volume times LEVEL). */
        this.level = LEVEL;
        /** Off while YouTube plays, or when the player turns it off. */
        this.enabled = true;
        this.order = shuffle(TRACKS.map((_, i) => i));
        this.pos = -1;
        this.el = null;
        this._played = 0;
        this._title = 0;
        this.label = document.createElement("div");
        this.label.className = "hud-track";
        document.body.appendChild(this.label);
        window.addEventListener("keydown", (e) => {
            if (e.code === "KeyN" && !e.repeat && this.out && this.enabled) this.next();
        });
    }

    _init() {
        const ctx = this.sfx.ctx;
        this.lp = ctx.createBiquadFilter();
        this.lp.type = "lowpass";
        this.lp.frequency.value = 20000;
        this.out = ctx.createGain();
        this.out.gain.value = this.level;
        this.lp.connect(this.out).connect(this.sfx.master);
        this.next();
    }

    /** Music volume, 0..1 (the menu slider). */
    setVolume(v) {
        this.level = LEVEL * v;
        if (this.out) this.out.gain.setTargetAtTime(this.level, this.sfx.ctx.currentTime, 0.05);
    }

    /** Turn the built-in tracks on or off (paused, not lost). */
    setEnabled(on) {
        this.enabled = on;
        if (!this.el) return;
        if (on) this.el.play().catch(() => {});
        else this.el.pause();
    }

    next() {
        if (this.el) {
            this.el.pause();
            this.src.disconnect();
        }
        this.pos = (this.pos + 1) % this.order.length;
        if (this.pos === 0 && this.el) this.order = shuffle(this.order);
        const t = TRACKS[this.order[this.pos]];
        const el = (this.el = new Audio(BASE + t.file));
        el.loop = !!t.seconds;
        el.addEventListener("ended", () => this.next());
        this.src = this.sfx.ctx.createMediaElementSource(el);
        this.src.connect(this.lp);
        this.track = t;
        this._played = 0;
        if (this.enabled) el.play().catch(() => {});
        this.label.textContent = `${t.title} · ${t.artist}`;
        this.label.classList.add("on");
        this._title = TITLE_TIME;
    }

    /** @param {number} dt @param {import("../character/controller.js").CharacterController} ch */
    update(dt, ch) {
        const ctx = this.sfx.ctx;
        if (!ctx || ctx.state !== "running") return;
        if (!this.out) this._init();
        const t = ctx.currentTime;

        // The pad's View (Back) button skips, on the press.
        const pad = [...(navigator.getGamepads?.() || [])].find((g) => g && g.connected);
        const back = !!pad?.buttons[8]?.pressed;
        if (back && !this._back && this.enabled) this.next();
        this._back = back;

        if (this.enabled && this.track.seconds && !this.el.paused) {
            this._played += dt;
            if (this._played > this.track.seconds) this.next();
        }

        // A bail muffles and ducks the music, then lets it back in.
        if (ch.bailHit > 0) {
            this.lp.frequency.cancelScheduledValues(t);
            this.lp.frequency.setValueAtTime(420, t);
            this.lp.frequency.exponentialRampToValueAtTime(20000, t + 1.6 + ch.bailHit);
            this.out.gain.cancelScheduledValues(t);
            this.out.gain.setValueAtTime(this.level * 0.35, t);
            this.out.gain.linearRampToValueAtTime(this.level, t + 1.4 + ch.bailHit);
        }

        if (this._title > 0) {
            this._title -= dt;
            if (this._title <= 0) this.label.classList.remove("on");
        }
    }
}

function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
        const j = (Math.random() * (i + 1)) | 0;
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

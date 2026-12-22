/** The race's and the jam's readouts: plain DOM over the canvas, styled in rivals.css. */

import { Matrix, Vector3 } from "@babylonjs/core/Maths/math";

export function el(tag, cls, parent, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.append(e);
    return e;
}

/** Text only when it changed: most of these are asked for every frame. */
export function say(e, text) {
    if (e._t !== text) e.textContent = e._t = text;
}

export const ORDINAL = (n) => ["1st", "2nd", "3rd", "4th"][n - 1] || n + "th";

const _p = new Vector3(), _w = new Vector3();

/** A world point on the screen: writes x, y in CSS pixels, false when it is behind the camera. */
export function project(game, x, y, z, out) {
    const cam = game.rig.camera, c = game.engine.getRenderingCanvas();
    Vector3.ProjectToRef(_w.set(x, y, z), Matrix.IdentityReadOnly, game.scene.getTransformMatrix(),
        cam.viewport.toGlobal(c.clientWidth, c.clientHeight), _p);
    out.x = _p.x; out.y = _p.y; out.w = c.clientWidth; out.h = c.clientHeight;
    return _p.z > 0 && _p.z < 1;
}

/** Name tags over a handful of riders. */
export class Tags {
    constructor(game) {
        this.game = game;
        this.root = el("div", "rv-tags", document.body);
        this.root.setAttribute("aria-hidden", "true");
        this.of = new Map();
        this._o = { x: 0, y: 0, w: 0, h: 0 };
    }

    add(key, name, color, grudge = false) {
        const e = el("div", "rv-tag", this.root);
        const n = el("span", "rv-tag-name", e, name);
        n.style.borderColor = color;
        if (grudge) n.classList.add("rv-grudge");
        this.of.set(key, { e, far: el("span", "rv-tag-far", e, ""), shown: null });
    }

    clear() {
        this.of.clear();
        this.root.replaceChildren();
    }

    /** Over a rider's head at p, `d` metres from the player (negative: behind). */
    place(key, p, d, reach) {
        const t = this.of.get(key);
        if (!t) return;
        const o = this._o;
        const on = Math.abs(d) < reach && project(this.game, p.x, p.y + 2.35, p.z, o) && o.x > -80 && o.x < o.w + 80 && o.y > 0 && o.y < o.h;
        if (on !== t.shown) { t.shown = on; t.e.style.display = on ? "" : "none"; }
        if (!on) return;
        t.x = o.x; t.y = o.y; t.d = Math.abs(d);
        t.e.style.transform = `translate(${o.x.toFixed(1)}px, ${o.y.toFixed(1)}px) translate(-50%, -100%)`;
        say(t.far, Math.abs(d) > 14 ? Math.round(Math.abs(d)) + " m" : "");
    }

    /** Where two tags would print over each other, only the nearer rider's shows. */
    untangle() {
        const all = [...this.of.values()].filter((t) => t.shown).sort((a, b) => a.d - b.d);
        all.forEach((t, i) => {
            const under = all.slice(0, i).some((q) => !q.under && Math.abs(q.x - t.x) < 92 && Math.abs(q.y - t.y) < 26);
            if (under !== !!t.under) t.e.style.visibility = under ? "hidden" : "";
            t.under = under;
        });
    }
}

export class RaceHud {
    constructor(game) {
        this.game = game;
        const top = game.hud.region("top");
        const r = (this.root = el("div", "rv-race"));
        r.hidden = true;
        top.append(r);
        const head = el("div", "rv-head", r);
        this.ahead = el("div", "rv-gap rv-gap-ahead", head);
        const place = el("div", "rv-place", head);
        this.place = el("b", "", place, "1st");
        this.of = el("span", "", place, "of 4");
        this.behind = el("div", "rv-gap rv-gap-behind", head);
        this.bar = el("div", "rv-bar", r);
        this.split = el("div", "rv-split", r);
        this.dots = new Map();

        // Fixed on the screen: the count, the line-up, the way to the gate, who is behind.
        this.over = el("div", "rv-over", document.body);
        this.over.hidden = true;
        this.count = el("div", "rv-count", this.over);
        this.hint = el("div", "rv-hint", this.over, "Release jump or tuck on Go");
        this.card = el("div", "rv-card", this.over);
        this.mark = el("div", "rv-mark", this.over);
        el("i", "", this.mark);
        this.markText = el("span", "", this.mark);
        this.back = el("div", "rv-back", this.over);
        this._o = { x: 0, y: 0, w: 0, h: 0 };
        this._split = 0;
        this._place = 0;
    }

    open(course, entries, best, talk) {
        this.root.hidden = this.over.hidden = false;
        this.bar.replaceChildren();
        this.dots.clear();
        this._place = 0;
        for (const s of course.marks) el("i", "rv-tick", this.bar).style.left = (s * 100).toFixed(2) + "%";
        for (const e of entries) {
            const d = el("b", "rv-dot" + (e.c ? "" : " rv-you"), this.bar);
            if (e.c) d.style.background = e.c.color;
            this.dots.set(e, d);
        }
        say(this.ahead, ""); say(this.behind, ""); say(this.split, "");
        this.card.replaceChildren();
        el("div", "rv-card-name", this.card, course.name);
        el("div", "rv-card-sub", this.card, best);
        const list = el("ul", "", this.card);
        for (const e of entries) {
            if (!e.c) continue;
            const li = el("li", "", list);
            el("b", "", li, e.c.name).style.color = e.c.color;
            li.append(" ", e.c.does);
        }
        if (talk) {
            const q = el("p", "rv-talk", this.card);
            el("b", "", q, talk.name + ": ").style.color = talk.color;
            q.append(`“${talk.text}”`);
        }
        this.hint.hidden = false;
        this.card.hidden = false;
        this.mark.hidden = this.back.hidden = true;
    }

    close() {
        this.root.hidden = this.over.hidden = true;
        this.count.className = "rv-count";
        say(this.count, "");
    }

    /** A number of the count, or the word at the end of it. */
    beat(text, go = false) {
        say(this.count, text);
        this.count.className = "rv-count";
        void this.count.offsetWidth;      // restart the animation
        this.count.className = "rv-count on" + (go ? " go" : "");
        if (go) this.card.hidden = this.hint.hidden = true;
    }

    note(text, tone) {
        say(this.split, text);
        this.split.dataset.tone = tone;
        this._split = 2.2;
    }

    update(dt, race) {
        const you = race.you;
        say(this.place, ORDINAL(you.place));
        if (you.place !== this._place) {
            if (this._place) {
                this.place.className = you.place < this._place ? "up" : "down";
                void this.place.offsetWidth;
                this.place.className += " pop";
            }
            this._place = you.place;
        }
        let a = null, b = null;
        for (const e of race.entries) {
            const d = this.dots.get(e);
            const s = Math.min(1, e.s / race.length);
            if (Math.abs((d._s ?? -1) - s) > 0.001) { d._s = s; d.style.left = (s * 100).toFixed(1) + "%"; }
            if (e.place === you.place - 1) a = e;
            if (e.place === you.place + 1) b = e;
        }
        say(this.ahead, a && race.started ? `${a.c.name} +${Math.max(0, race.gap(a, you)).toFixed(1)} s` : "");
        say(this.behind, b && race.started ? `${b.c.name} −${Math.max(0, race.gap(you, b)).toFixed(1)} s` : "");
        if (this._split > 0 && (this._split -= dt) <= 0) say(this.split, "");
        this._gate(race);
        this._behind(race);
    }

    /** An arrow and a distance over the next checkpoint, held at the edge when it is out of view. */
    _gate(race) {
        const you = race.you, g = you.done === null && race.started ? race.gate(you, 0) : null;
        this.mark.hidden = !g;
        if (!g) return;
        const p = you.ch.position, d = g.z - p.z, o = this._o;
        const t = this.game.terrain;
        const y = t.heightfield.covers(g.x, g.z) ? t.heightAt(g.x, g.z) : p.y - 0.27 * d;
        const front = project(this.game, g.x, y + 6.5, g.z, o);
        const x = front ? o.x : g.x > p.x ? o.w : 0;
        // Clear of the HUD's side columns, where there is room for them.
        const wide = o.w > 1000, cx = Math.max(wide ? 350 : 70, Math.min(o.w - (wide ? 300 : 70), x)), cy = Math.max(150, Math.min(o.h * 0.6, front ? o.y : o.h * 0.4));
        this.mark.style.transform = `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px)`;
        this.mark.dataset.side = cx !== x ? (x < cx ? "left" : "right") : "";
        say(this.markText, Math.max(0, Math.round(d / 10) * 10) + " m");
        this.mark.style.opacity = d < 25 ? "0" : "1";
    }

    /** Someone on your tail: their name at the bottom edge, on the side they are on. */
    _behind(race) {
        const you = race.you, p = you.ch.position, rig = this.game.rig;
        const fx = Math.sin(rig.yaw), fz = Math.cos(rig.yaw);
        let best = null, bd = 16, side = 0;
        for (const e of race.entries) {
            if (e === you || e.ch.bail > 0) continue;
            const dx = e.ch.position.x - p.x, dz = e.ch.position.z - p.z;
            const a = dx * fx + dz * fz, l = dx * fz - dz * fx;
            if (a > 0.5 || a < -16 || Math.abs(l) > 9) continue;
            const d = Math.hypot(a, l);
            if (d < bd) { bd = d; best = e; side = l; }
        }
        const on = !!best && race.started && you.done === null;
        this.near = on ? { e: best, d: bd, side } : null;
        this.back.hidden = !on;
        if (!on) return;
        say(this.back, `${best.c.name} ${Math.max(1, Math.round(bd))} m`);
        this.back.style.setProperty("--c", best.c.color);
        this.back.style.left = (50 + Math.max(-1, Math.min(1, side / 6)) * 30).toFixed(1) + "%";
        this.back.classList.toggle("close", bd < 6);
    }
}

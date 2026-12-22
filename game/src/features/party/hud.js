/** The party modes' readouts: plain DOM, written only when what it says changes. */

import { Vector3, Matrix } from "@babylonjs/core/Maths/math";
import "./party.css";

const _p = new Vector3(), _w = new Vector3();

function el(tag, cls, parent) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    parent?.appendChild(e);
    return e;
}

const put = (e, text) => { if (e._t !== text) e.textContent = e._t = text; };

export class PartyHud {
    constructor(game) {
        this.g = game;
        this.top = el("div", "pt-top");
        this.who = el("div", "pt-who", this.top);
        this.sub = el("div", "pt-sub", this.top);
        this.list = el("ol", "pt-list");
        this.list.setAttribute("aria-label", "Standings");
        this.over = el("div", "pt-over", document.body);
        this.over.setAttribute("aria-hidden", "true");
        this.edge = el("div", "pt-edge", this.over);
        this.arrow = el("div", "pt-arrow", this.over);
        this.arrow.innerHTML = '<svg viewBox="0 0 44 44"><path d="M22 4 38 36 22 28 6 36Z"/></svg>';
        this.arrowText = el("span", "", this.arrow);
        this.call = el("div", "pt-call", document.body);
        this.call.popover = "manual";
        this.call.setAttribute("role", "status");
        this.tags = [];
        this.shown = false;
        this._glow = 0;
        // Told of its size, not asked: asking would lay the page out again every frame.
        const canvas = game.scene.getEngine().getRenderingCanvas();
        this.w = canvas.clientWidth;
        this.h = canvas.clientHeight;
        new ResizeObserver(([e]) => { this.w = e.contentRect.width; this.h = e.contentRect.height; }).observe(canvas);
        this.calm = matchMedia("(prefers-reduced-motion: reduce)");
    }

    show(on) {
        if (on === this.shown) return;
        this.shown = on;
        const { hud } = this.g;
        if (on) {
            hud.region("top").append(this.top);
            hud.region("right").append(this.list);
        } else {
            this.top.remove();
            this.list.remove();
            this.list.replaceChildren();
            this.rows = null;
            for (const t of this.tags) t.style.display = t._d = "none";
            this.arrow.style.display = this._arrow = "none";
            this.edge.style.opacity = "0";
            this._glow = 0;
        }
    }

    /** "Sam is starting Tag. 4 s": over everything, whatever is open. "" takes it away. */
    notice(name, text) {
        if (!text) {
            if (this.call.matches(":popover-open")) this.call.hidePopover();
            return;
        }
        if (this._call !== name + text) {
            this._call = name + text;
            this.call.replaceChildren();
            const b = el("b", "", this.call);
            b.textContent = name;
            this.call.append(" " + text);
        }
        if (!this.call.matches(":popover-open")) this.call.showPopover();
    }

    line(who, sub, me, tone = "") {
        put(this.who, who);
        put(this.sub, sub);
        this.top.dataset.me = me ? "1" : "";
        this.top.dataset.tone = tone;
    }

    /** @param {{ name: string, value: string, cls: string }[]} rows best first */
    standings(rows) {
        if (!this.rows || this.rows.length !== rows.length) {
            this.list.replaceChildren();
            this.rows = rows.map(() => {
                const li = el("li", "", this.list);
                return { li, place: el("span", "", li), name: el("span", "", li), v: el("b", "", li) };
            });
        }
        rows.forEach((r, i) => {
            const e = this.rows[i];
            put(e.place, String(i + 1));
            put(e.name, r.name);
            put(e.v, r.value);
            if (e.cls !== r.cls) e.li.className = e.cls = r.cls;
        });
    }

    /** A glow at the edges of the screen that fades. */
    flash(color, k) {
        this._glow = k * (this.calm.matches ? 0.45 : 1);
        this.edge.style.setProperty("--edge", color);
    }

    // ---------------------------------------------------- over the picture

    _project(x, y, z) {
        const cam = this.g.rig.camera;
        // The camera's own matrices: the scene's are last frame's until it renders.
        _w.set(x, y, z);
        cam.getViewMatrix().multiplyToRef(cam.getProjectionMatrix(), _m);
        Vector3.TransformCoordinatesToRef(_w, _m, _p);
        const v = cam.getViewMatrix().m, o = cam.position;
        const ahead = (x - o.x) * v[2] + (y - o.y) * v[6] + (z - o.z) * v[10] > 0.2;
        _p.x = (_p.x * 0.5 + 0.5) * this.w;
        _p.y = (0.5 - _p.y * 0.5) * this.h;
        return ahead;
    }

    /** Names over riders. `list`: { name, x, y, z, d, it, aim }; the elements are reused. */
    names(list, n) {
        while (this.tags.length < n) this.tags.push(el("div", "pt-tag", this.over));
        for (let i = 0; i < this.tags.length; i++) {
            const t = this.tags[i], r = i < n ? list[i] : null;
            const on = !!r && this._project(r.x, r.y + 2.1, r.z) && _p.x > -80 && _p.x < this.w + 80 && _p.y > -20 && _p.y < this.h
                && (r.d < 90 || r.it);
            const disp = on ? "block" : "none";
            if (t._d !== disp) t.style.display = t._d = disp;
            if (!on) continue;
            put(t, r.name);
            const cls = "pt-tag" + (r.it ? " it" : "") + (r.aim ? " aim" : "");
            if (t.className !== cls) t.className = cls;
            t.style.opacity = r.it ? "1" : Math.max(0, Math.min(1, (90 - r.d) / 40)).toFixed(2);
            t.style.transform = `translate(${_p.x.toFixed(1)}px, ${_p.y.toFixed(1)}px) translate(-50%, -100%)`;
        }
    }

    /**
     * The arrow to someone out of the picture. In it, nothing: the beam or the
     * name says where they are.
     */
    point(b, d, label, prey) {
        let on = !!b;
        if (on) {
            const ahead = this._project(b.x, b.y + 1.2, b.z);
            const m = 60, inside = ahead && _p.x > m && _p.x < this.w - m && _p.y > 0 && _p.y < this.h;
            on = !inside;
            if (on) {
                // Behind the camera the projection is mirrored: go by the ground directions instead.
                const v = this.g.rig.camera.getViewMatrix().m, o = this.g.rig.camera.position;
                const dx = b.x - o.x, dz = b.z - o.z;
                const rx = dx * v[0] + dz * v[8], fl = Math.hypot(v[2], v[10]) || 1, fz = (dx * v[2] + dz * v[10]) / fl;
                const a = Math.atan2(rx, fz);
                const cx = this.w / 2, cy = this.h * 0.55, hx = Math.max(90, cx - (this.w > 760 ? 310 : 60)), hy = this.h * 0.55 - 130;
                const x = cx + Math.sin(a) * hx, y = cy - Math.cos(a) * hy * 0.9;
                this.arrow.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
                this.arrow.firstChild.style.transform = `rotate(${(a * 180 / Math.PI).toFixed(1)}deg)`;
                this.arrowText.style.left = (-Math.sin(a) * 46).toFixed(0) + "px";
                this.arrowText.style.top = (Math.cos(a) * 36).toFixed(0) + "px";
                put(this.arrowText, `${label} ${Math.round(d)} m`);
                this.arrow.classList.toggle("prey", !!prey);
            }
        }
        const disp = on ? "block" : "none";
        if (this._arrow !== disp) this.arrow.style.display = this._arrow = disp;
    }

    update(dt) {
        if (this._glow > 0) {
            this._glow = Math.max(0, this._glow - dt * 1.1);
            this.edge.style.opacity = this._glow.toFixed(3);
        }
    }
}

const _m = new Matrix();

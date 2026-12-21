/**
 * Floating name tags over remote riders: plain DOM over the canvas, so the
 * text stays crisp at any resolution scale and costs no draw calls. Each tag
 * shows the rider's name in their outfit color and, for a moment after a
 * landing, the trick they just did.
 */

import { Vector3, Matrix } from "@babylonjs/core/Maths/math";

/** Tags fade out between these distances, metres. */
const NEAR = 60;
const FAR = 140;

const CSS = `
.np-tags { position: fixed; inset: 0; pointer-events: none; overflow: hidden; z-index: 4; }
.np-tag { position: absolute; left: 0; top: 0; transform: translate(-50%, -100%); white-space: nowrap;
    text-align: center; font: 700 13px/1.2 ui-sans-serif, "Inter", "Segoe UI", system-ui, sans-serif;
    color: var(--frost, #f2eefe); text-shadow: 0 1px 3px rgba(10, 6, 20, 0.9); will-change: transform; }
.np-tag-name { padding: 1px 7px; border-radius: 4px; background: rgba(10, 6, 20, 0.55);
    border-bottom: 2px solid currentColor; }
.np-tag-trick { display: block; margin-top: 3px; font-size: 12px; font-weight: 800;
    color: var(--acid, #d7ff3a); opacity: 0; transition: opacity 0.25s; }
.np-tag-trick.on { opacity: 1; }
`;

const _p = new Vector3();

export class NameTags {
    constructor() {
        if (!document.getElementById("np-tags-css")) {
            const st = document.createElement("style");
            st.id = "np-tags-css";
            st.textContent = CSS;
            document.head.appendChild(st);
        }
        this.root = document.createElement("div");
        this.root.className = "np-tags";
        this.root.setAttribute("aria-hidden", "true");
        document.body.appendChild(this.root);
        /** id -> { el, name, trick } */
        this.tags = new Map();
    }

    /** @param {string} id @param {string} name @param {number[]} rgb */
    set(id, name, rgb) {
        let t = this.tags.get(id);
        if (!t) {
            const el = document.createElement("div");
            el.className = "np-tag";
            const n = document.createElement("span");
            n.className = "np-tag-name";
            const k = document.createElement("span");
            k.className = "np-tag-trick";
            el.append(n, k);
            this.root.appendChild(el);
            t = { el, nameEl: n, trickEl: k, trick: "" };
            this.tags.set(id, t);
        }
        t.nameEl.textContent = name;
        const c = rgb.map((v) => Math.round(Math.min(1, v) * 255));
        t.nameEl.style.color = `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
    }

    remove(id) {
        const t = this.tags.get(id);
        if (!t) return;
        t.el.remove();
        this.tags.delete(id);
    }

    /**
     * Place one tag for this frame.
     * @param {string} id
     * @param {Vector3} world point above the rider's head
     * @param {string} trick text to show under the name, or ""
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("@babylonjs/core/Cameras/camera").Camera} camera
     */
    place(id, world, trick, scene, camera) {
        const t = this.tags.get(id);
        if (!t) return;
        const canvas = scene.getEngine().getRenderingCanvas();
        const w = canvas.clientWidth, h = canvas.clientHeight;
        const dist = Vector3.Distance(world, camera.position);
        Vector3.ProjectToRef(world, Matrix.IdentityReadOnly, scene.getTransformMatrix(),
            camera.viewport.toGlobal(w, h), _p);
        const behind = _p.z < 0 || _p.z > 1;
        const fade = dist <= NEAR ? 1 : dist >= FAR ? 0 : 1 - (dist - NEAR) / (FAR - NEAR);
        if (behind || fade <= 0 || _p.x < -200 || _p.x > w + 200 || _p.y < -200 || _p.y > h + 200) {
            t.el.style.display = "none";
            return;
        }
        t.el.style.display = "";
        t.el.style.opacity = fade.toFixed(2);
        t.el.style.transform = `translate(${_p.x.toFixed(1)}px, ${_p.y.toFixed(1)}px) translate(-50%, -100%)`;
        if (trick !== t.trick) {
            t.trick = trick;
            if (trick) t.trickEl.textContent = trick;
            t.trickEl.classList.toggle("on", !!trick);
        }
    }

    dispose() {
        this.root.remove();
        this.tags.clear();
    }
}

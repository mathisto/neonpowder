/**
 * Small DOM pieces for the daily run and challenges: the card on the results
 * screen, and the dialog a link opens with. Text from a link only ever goes in
 * through textContent.
 */

export function el(tag, cls, parent, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.append(e);
    return e;
}

/** Copy from a click. False if the browser refused, as it does for a pad's A button. */
async function copy(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        // No clipboard here (plain http, no permission): the old way.
    }
    const host = document.querySelector("dialog[open]") || document.body;
    const t = el("textarea", "daily-offscreen", host);
    t.value = text;
    t.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { /* refused */ }
    t.remove();
    return ok;
}

/**
 * The card under the results.
 * @param {HTMLElement} host
 * @param {{ text: string, legend: string, link: Promise<string>, name: string }} o
 * @returns {HTMLElement}
 */
export function shareCard(host, { text, legend, link, name }) {
    const box = el("section", "daily-card", host);
    el("h2", "", box, "Share this run");
    el("pre", "daily-card-text", box, text);
    el("p", "daily-card-legend", box, legend);
    const row = el("div", "pm-buttons", box);
    const status = el("p", "daily-card-status");
    status.setAttribute("role", "status");
    const manual = el("textarea", "daily-manual");
    manual.readOnly = true;
    manual.hidden = true;
    manual.setAttribute("aria-label", "Text to copy");
    const button = (label, what, said) => {
        const b = el("button", "", row, label);
        b.type = "button";
        b.onclick = async () => {
            let t;
            try {
                t = await what();
            } catch {
                status.textContent = "This run could not be packed into a link.";
                return;
            }
            const ok = await copy(t);
            manual.hidden = ok;
            if (ok) {
                status.textContent = said;
            } else {
                manual.value = t;
                manual.focus();
                manual.select();
                status.textContent = "The browser blocked the copy. The text is selected: press Ctrl+C or Command+C.";
            }
        };
        return b;
    };
    button("Copy result", async () => text, "Result copied.");
    button("Copy challenge link", () => link, `Link copied. It holds this run and the name ${name}.`);
    box.append(status, manual);
    return box;
}

/**
 * The dialog before a daily run or a challenge that a page load opened. The
 * world waits behind it. Pad: A presses, left and right move, B is the last button.
 */
export class Briefing {
    constructor() {
        const d = (this.dialog = el("dialog", "pm pr daily-brief", document.body));
        d.setAttribute("aria-labelledby", "daily-brief-title");
        this.title = el("h1", "", el("div", "pm-head", d));
        this.title.id = "daily-brief-title";
        this.body = el("div", "pm-body", d);
        this.isOpen = false;
        this._prev = { a: true, b: true };
        d.addEventListener("cancel", (e) => {
            e.preventDefault();
            this.close();
        });
    }

    /**
     * @param {string} title
     * @param {{ score?: string, lines: string[] }} what
     * @param {[string, (() => void) | null][]} actions the first is the main one
     */
    open(title, what, actions) {
        this.title.textContent = title;
        this.body.replaceChildren();
        if (what.score) el("div", "pr-score", this.body, what.score);
        for (const l of what.lines) el("p", "daily-brief-line", this.body, l);
        const row = el("div", "pm-actions", this.body);
        this.buttons = actions.map(([label, act], i) => {
            const b = el("button", i ? "" : "pm-primary", row, label);
            b.type = "button";
            b.onclick = () => {
                this.close();
                act?.();
            };
            return b;
        });
        this.isOpen = true;
        this._prev = { a: true, b: true };
        this.dialog.showModal();
        this.buttons[0].focus();
    }

    close() {
        if (!this.isOpen) return;
        this.isOpen = false;
        this.dialog.close();
        document.getElementById("view")?.focus();
    }

    /** Once a frame while open. */
    pad() {
        const now = { a: false, b: false, left: false, right: false };
        for (const p of navigator.getGamepads ? navigator.getGamepads() : []) {
            if (!p || !p.connected) continue;
            const b = (i) => !!p.buttons[i]?.pressed, x = p.axes[0] || 0;
            now.a ||= b(0);
            now.b ||= b(1);
            now.left ||= b(14) || x < -0.6;
            now.right ||= b(15) || x > 0.6;
        }
        const was = this._prev, all = this.buttons;
        this._prev = now;
        const step = (now.right && !was.right ? 1 : 0) - (now.left && !was.left ? 1 : 0);
        const at = Math.max(0, all.indexOf(/** @type {any} */ (document.activeElement)));
        if (step) all[(at + step + all.length) % all.length].focus();
        if (now.a && !was.a) all[at].click();
        else if (now.b && !was.b) all[all.length - 1].click();
    }
}

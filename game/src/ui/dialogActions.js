/** Leave Tab, Escape and focus restoration to the native modal. */
export function wireActions(dialog) {
    dialog.addEventListener("keydown", (event) => {
        if (event.defaultPrevented || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
        const row = event.target.closest(".pm-actions, .ctl-footer");
        if (!row || row.childElementCount < 2) return;
        const choices = [...row.querySelectorAll("button:enabled")].filter(b => b.getClientRects().length);
        const index = choices.indexOf(document.activeElement);
        if (index < 0) return;
        event.preventDefault();
        const step = event.key === "ArrowUp" ? -1 : 1;
        choices[(index + step + choices.length) % choices.length].focus();
    });
}

/** The actions now stack vertically. Preserve horizontal navigation for existing players. */
export function actionPad() {
    const now = { a: false, b: false, left: false, right: false, scroll: 0 };
    for (const pad of navigator.getGamepads?.() || []) {
        if (!pad?.connected) continue;
        const pressed = (index) => !!pad.buttons[index]?.pressed;
        const [x, y, , scroll] = pad.axes;
        if (Math.abs(scroll) > 0.25) now.scroll = scroll;
        now.left ||= pressed(12) || pressed(14) || y < -0.6 || x < -0.6;
        now.right ||= pressed(13) || pressed(15) || y > 0.6 || x > 0.6;
        now.a ||= pressed(0);
        now.b ||= pressed(1);
    }
    return now;
}

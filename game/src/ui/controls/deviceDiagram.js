// Original device drawings. Geometry describes physical positions only; action
// mappings always come from core/bindings, including alternate/chord bindings.
const NS = "http://www.w3.org/2000/svg";
function svgNode(tag, attrs = {}, text) {
    const node = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (text) node.textContent = text;
    return node;
}
export function highlightedControls(bindings) {
    const ids = new Set();
    for (const b of bindings) {
        if (!b) continue;
        if (b.type === "key") for (const code of b.codes) ids.add(code);
        if (b.type === "mouse") ids.add("mouse" + b.button);
        if (b.type === "wheel") ids.add("wheel");
        if (b.type === "pad") {
            const label = b.label || "";
            for (const code of ["LT", "RT", "LB", "RB", "A", "B", "X", "Y"]) {
                if (new RegExp("\\b" + code + "\\b", "i").test(label)) ids.add(code);
            }
            if (/left stick|\bL3\b/i.test(label)) ids.add("LS");
            if (/right stick|\bR3\b/i.test(label)) ids.add("RS");
            if (/d.pad/i.test(label)) ids.add("DP");
            if (/start|menu/i.test(label)) ids.add("Menu");
            if (/back|view/i.test(label)) ids.add("View");
        }
    }
    return ids;
}
/** Diagram is redundant with the full accessible binding list. */
export function deviceDiagram(device, bindings, glyphFamily = "generic") {
    const svg = svgNode("svg", { viewBox: "0 0 600 310", "aria-hidden": "true", class: "ctl-diagram", "data-dv-preserve": "" });
    const active = highlightedControls(bindings);
    const drawn = new Set();
    function key(id, label, x, y, w = 38, h = 36, round = 5) {
        drawn.add(id);
        const g = svgNode("g", { class: active.has(id) ? "ctl-key ctl-key-active" : "ctl-key" });
        g.append(svgNode("rect", { x, y, width: w, height: h, rx: round }), svgNode("text", { x: x + w / 2, y: y + h / 2 + 5, "text-anchor": "middle" }, label));
        svg.append(g);
    }
    if (device === "gamepad") {
        svg.append(svgNode("path", { class: "ctl-device-shell", d: "M165 56 Q130 54 112 88 L76 195 Q70 230 100 230 Q123 230 155 180 L445 180 Q477 230 500 230 Q530 230 524 195 L488 88 Q470 54 435 56 Z" }));
        key("LT", "LT", 148, 8, 88, 30); key("RT", "RT", 364, 8, 88, 30);
        key("LB", "LB", 140, 42, 100, 25); key("RB", "RB", 360, 42, 100, 25);
        key("LS", "L stick", 162, 90, 64, 64, 32); key("RS", "R stick", 328, 157, 64, 64, 32);
        key("DP", "D-pad", 230, 157, 64, 64, 12);
        key("View", "View", 260, 88, 36, 28); key("Menu", "Menu", 305, 88, 44, 28);
        const face = glyphFamily === "playstation" ? ["Cross", "Circle", "Square", "Triangle"] : glyphFamily === "nintendo" ? ["B", "A", "Y", "X"] : glyphFamily === "generic" ? ["South", "East", "West", "North"] : ["A", "B", "X", "Y"];
        key("A", face[0], 405, 138, 54, 32, 16); key("B", face[1], 453, 105, 54, 32, 16);
        key("X", face[2], 357, 105, 54, 32, 16); key("Y", face[3], 405, 72, 54, 32, 16);
    } else {
        svg.append(svgNode("rect", { class: "ctl-device-shell", x: 6, y: 6, width: 463, height: 239, rx: 12 }));
        key("Escape", "Esc", 15, 15, 45, 30);
        for (let i = 1; i <= 8; i++) key("F" + i, "F" + i, 65 + (i - 1) * 48, 15, 43, 30);
        const rows = [
            ["1234567890", 15, 55], ["QWERTYUIOP", 25, 98], ["ASDFGHJKL", 39, 141], ["ZXCVBNM", 66, 184],
        ];
        for (const [chars, x, y] of rows) [...chars].forEach((c, i) => key(/[0-9]/.test(c) ? "Digit" + c : "Key" + c, c, x + 43 * i, y));
        key("ShiftLeft", "Shift", 15, 184, 46); key("Space", "Space", 86, 227, 213, 20);
        key("ArrowLeft", "Left", 377, 184); key("ArrowDown", "Down", 420, 184); key("ArrowUp", "Up", 420, 141); key("ArrowRight", "Right", 463, 184);
        svg.append(svgNode("rect", { class: "ctl-device-shell", x: 501, y: 35, width: 91, height: 132, rx: 38 }));
        key("mouse0", "L", 510, 45, 31, 45, 12); key("mouse2", "R", 551, 45, 31, 45, 12);
        key("mouse1", "M", 534, 94, 26, 25, 8); key("wheel", "Wheel", 525, 124, 44, 27, 8);
        [...active].filter((id) => !drawn.has(id)).forEach((id, i) => key(id, id.replace(/^Key|^Digit/, ""), 15 + i * 150, 266, 142, 32));
    }
    return svg;
}

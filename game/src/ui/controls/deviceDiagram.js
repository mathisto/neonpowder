import { formatPadLabel } from "../../core/bindings.js";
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
    if (device === "gamepad") return controller(svg, active, glyphFamily, bindings.map(b => b?.label || "").join(" "));
    svg.append(svgNode("rect", { class: "ctl-device-shell", x: 6, y: 6, width: 496, height: 248, rx: 12 }));
    key("Escape", "Esc", 15, 15, 45, 30);
    for (let i = 1; i <= 8; i++) key("F" + i, "F" + i, 65 + (i - 1) * 48, 15, 43, 30);
    const rows = [
        ["1234567890", 15, 55], ["QWERTYUIOP", 25, 98], ["ASDFGHJKL", 27, 141], ["ZXCVBNM", 66, 184],
    ];
    for (const [chars, x, y] of rows) [...chars].forEach((c, i) => key(/[0-9]/.test(c) ? "Digit" + c : "Key" + c, c, x + 43 * i, y));
    key("ShiftLeft", "Shift", 15, 184, 46); key("Space", "Space", 86, 227, 213, 20);
    key("ArrowLeft", "Left", 371, 184); key("ArrowDown", "Down", 414, 184); key("ArrowUp", "Up", 414, 141); key("ArrowRight", "Right", 457, 184);
    svg.append(svgNode("rect", { class: "ctl-device-shell", x: 508, y: 35, width: 89, height: 132, rx: 38 }));
    key("mouse0", "L", 517, 45, 31, 45, 12); key("mouse2", "R", 551, 45, 31, 45, 12);
    key("mouse1", "M", 534, 94, 26, 25, 8); key("wheel", "Wheel", 525, 124, 44, 27, 8);
    [...active].filter((id) => !drawn.has(id)).forEach((id, i) => key(id, id.replace(/^Key|^Digit/, ""), 15 + i * 150, 266, 142, 32));
    return svg;
}

// Four original front elevations. The data keys describe the standard
// physical mapping, even when the legend changes (e.g. Switch B).
const shells = {
    xbox: "M300 75 L200 75 Q183 66 140 70 C86 72 64 102 47 163 C30 219 16 303 42 336 Q62 358 86 334 L158 260 Q169 250 188 255 L300 257",
    playstation: "M300 70 Q195 70 139 72 C88 74 62 97 44 174 C28 243 32 310 51 342 Q63 358 79 341 L138 251 Q149 230 176 240 Q199 283 243 274 L300 267",
    nintendo: "M300 77 Q214 77 174 70 Q82 55 58 144 L28 272 Q14 335 57 344 Q88 353 115 315 L151 268 Q165 248 187 248 L300 255",
    generic: "M300 79 L139 79 C81 79 58 108 48 175 L29 275 Q20 325 55 333 Q78 338 100 306 L146 247 Q157 234 176 240 Q200 283 245 274 L300 270",
};
const surface = "var(--dv-surface)", ink = "var(--dv-text)", edge = "var(--dv-control-edge)";
const accent = "var(--dv-selection)", onAccent = "var(--dv-action-ink)";
const shapes = {
    A: "M-7 -7L7 7M-7 7L7 -7",
    B: "M-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0",
    X: "M-8 -8H8V8H-8Z",
    Y: "M0 -10L10 8H-10Z",
};

function controller(svg, active, family, rawLabel) {
    svg.setAttribute("viewBox", "0 0 600 360");
    svg.setAttribute("data-family", family);
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("stroke-linecap", "round");
    const ps = family === "playstation", swap = family === "xbox" || family === "nintendo";
    function stroke(parent, d, color = edge, width = 2, fill = "none") {
        parent.append(svgNode("path", { d, fill, stroke: color, "stroke-width": width }));
    }
    function disc(parent, r, fill, outline = edge, weight = 2) {
        parent.append(svgNode("circle", { r, fill, stroke: outline, "stroke-width": weight }));
    }
    function control(id, x, y) {
        const lit = active.has(id);
        const g = svgNode("g", { transform: "translate(" + x + " " + y + ")", "data-control": id, class: lit ? "ctl-key-active" : "ctl-pad-key" });
        svg.append(g);
        return { g, lit, bg: lit ? accent : surface, fg: lit ? onAccent : ink, rim: lit ? ink : edge };
    }
    function label({ g, fg }, text, size = 20) {
        g.append(svgNode("text", { fill: fg, "font-size": size, "font-family": "Barlow, sans-serif", "font-weight": 800, "text-anchor": "middle", y: size * 0.35 }, text));
    }
    for (const [side, x] of [["L", 136], ["R", 464]]) {
        const trigger = control(side + "T", x, 21);
        stroke(trigger.g, "M-37 14L-33 -4Q-31 -16 -18 -16H18Q31 -16 33 -4L37 14Z", trigger.rim, 2, trigger.bg);
        label(trigger, formatPadLabel(side + "T", family));
        const bumper = control(side + "B", x, 54);
        stroke(bumper.g, "M-55 13Q-53 -13 -27 -13H27Q53 -13 55 13Z", bumper.rim, 2, bumper.bg);
        label(bumper, formatPadLabel(side + "B", family));
    }

    // Mirrored halves keep the grip contour tangent through both center seams.
    for (const transform of ["translate(0)", "translate(600) scale(-1 1)"]) {
        const half = svgNode("g", { transform });
        svg.append(half);
        stroke(half, shells[family], ink, 2.5, ps ? ink : "var(--dv-raised)");
        if (ps) stroke(half, "M300 265L239 271Q198 277 178 233L146 214Q197 204 203 155L213 77H300Z", surface, 2, surface);
        else stroke(half, family === "nintendo" ? "M83 119Q44 213 141 258" : "M71 130Q45 220 139 244", edge, 1.5);
        if (ps) stroke(half, "M92 257Q75 286 62 327", edge);
        else for (let i = 0; i < 3; i++) stroke(half, "M52 " + (266 + 9 * i) + "l22 -10", edge, 2);
    }
    if (ps) {
        stroke(svg, "M227 84H373L361 140Q359 150 349 150H251Q241 150 239 140Z", edge, 2, "var(--dv-raised)");
        for (let x = 276; x <= 324; x += 8) stroke(svg, "M" + x + " 174h1", edge, 3);
    } else {
        stroke(svg, "M282 110Q300 98 318 110L300 126Z", edge, 2, surface);
    }
    for (const [id, x] of [["View", ps ? 204 : 249], ["Menu", ps ? 396 : 351]]) {
        const key = control(id, x, ps ? 106 : 127);
        disc(key.g, 17, key.bg, key.rim);
        if (family === "nintendo") stroke(key.g, id === "View" ? "M-8 0H8" : "M-8 0H8M0 -8V8", key.fg, 4);
        else if (id === "Menu") stroke(key.g, "M-7 -6H7M-7 0H7M-7 6H7", key.fg, 2.5);
        else if (ps) stroke(key.g, "M0 -4V-10M-5 -2L-10 -7M5 -2L10 -7", key.fg, 2.5);
        else stroke(key.g, "M-3 -2H9V7H-3ZM-6 3H-9V-7H3V-5", key.fg);
    }
    function stick(id, x, y) {
        const key = control(id, x, y);
        disc(key.g, 45, surface, key.rim);
        disc(key.g, 37, key.bg, key.rim, 3);
        disc(key.g, 31, "none", key.lit ? key.fg : edge, 1);
        const click = rawLabel.includes(id[0] + "3");
        const direction = /stick (left|right|up|down)/i.exec(rawLabel)?.[1];
        if (!click && key.lit && direction) {
            const arrow = svgNode("g", { transform: "rotate(" + { left: 180, right: 0, up: -90, down: 90 }[direction] + ")" });
            stroke(arrow, "M-14 0H13M2 -12L14 0L2 12", key.fg, 5);
            key.g.append(arrow);
        } else label(key, click ? id[0] + "3" : id[0], 22);
    }
    stick("LS", swap ? 132 : 225, swap ? 153 : 224);
    stick("RS", swap ? 366 : 375, swap ? 199 : 224);
    const dp = control("DP", swap ? 225 : 132, swap ? 199 : 153);
    if (family === "xbox") disc(dp.g, 46, surface, edge);
    stroke(dp.g, "M-14 -41H14V-14H41V14H14V41H-14V14H-41V-14H-14Z", dp.rim, 2, dp.bg);
    for (const [angle, name] of ["up", "right", "down", "left"].entries()) {
        const arm = svgNode("g", { transform: "rotate(" + angle * 90 + ")" });
        const selected = dp.lit && rawLabel.includes("D-pad " + name);
        stroke(arm, "M-6 -23L0 -31L6 -23", selected ? dp.fg : dp.lit ? dp.bg : edge, 3);
        dp.g.append(arm);
    }
    for (const [id, dx, dy] of [["A", 0, 39], ["B", 39, 0], ["X", -39, 0], ["Y", 0, -39]]) {
        const key = control(id, 468 + dx, 153 + dy);
        disc(key.g, family === "nintendo" ? 21 : 23, key.bg, key.lit && ps ? surface : key.rim, 2.5);
        if (ps) stroke(key.g, shapes[id], key.fg, 3);
        else label(key, formatPadLabel(id, family).replace("Button ", ""), 24);
    }
    return svg;
}

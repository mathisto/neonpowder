/**
 * The board designs: a topsheet and a base for each, drawn on a canvas in the
 * game's palette, so they are as sharp as the canvas is large.
 *
 * Everything here is in millimeters on the deck: 304 across and 1560 long,
 * nose at the top, each side as you would look at it. The bindings stand at
 * 530 and 1030 and the legs hide what is between them, so a topsheet is loud
 * from each tip to about 440 mm in and quiet in the middle. From the chase
 * camera the deck is some 60 pixels long and seen nearly edge on: shapes under
 * 40 mm are lost there, and only broad fields of color carry.
 */

import { printSponsor } from "./sponsorBoards.js";

export const W = 304;
export const H = 1560;
const MID = W / 2;

const INK = "#0a0614", NIGHT = "#140a33", DEEP = "#24105c";
const MAGENTA = "#ff1fc6", CYAN = "#14e6ff", ACID = "#cfff1f", AMBER = "#ffa62b", RED = "#ff3355", VIOLET = "#6b2bff", FROST = "#f2eefe";

/** A repeatable stream of numbers in 0..1. */
function seeded(s) {
    return () => {
        s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
        return s / 0x7fffffff;
    };
}

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const soft = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
/** A color between two, or along a list of them. */
const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * clamp(t))).join(" ")})`; };
const hex = (c) => "#" + c.match(/\d+/g).map((v) => (+v).toString(16).padStart(2, "0")).join("");
const ramp = (list, t) => {
    const k = clamp(t) * (list.length - 1), i = Math.min(list.length - 2, Math.floor(k));
    return mix(list[i], list[i + 1], k - i);
};

function fill(c, color, pts) {
    c.fillStyle = color;
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fill();
}

function line(c, pts, color, width, join = "round") {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineJoin = join;
    c.lineCap = join === "round" ? "round" : "butt";
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
}

function sheet(c, stops, x0 = 0, y0 = 0, x1 = 0, y1 = H) {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
}

function dot(c, x, y, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fill();
}

/** A soft round light. */
function glow(c, x, y, r, color, a = 1) {
    const g = c.createRadialGradient(x, y, 0, x, y, r), [R, G, B] = rgb(color);
    for (const [t, k] of [[0, 1], [0.25, 0.55], [0.55, 0.16], [1, 0]]) g.addColorStop(t, `rgb(${R} ${G} ${B} / ${k * a})`);
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Printer's dots on a 45 degree screen; `size(x, y)` 0..1 is how much of the paper they cover. */
function halftone(c, color, y0, y1, pitch, size) {
    c.fillStyle = color;
    c.beginPath();
    const s = pitch * Math.SQRT1_2;
    for (let j = Math.floor(y0 / s); j * s <= y1; j++) {
        for (let i = -(j & 1); i * 2 * s < W + pitch; i++) {
            const x = i * 2 * s + (j & 1) * s, y = j * s, k = clamp(size(x, y));
            if (k < 0.02) continue;
            const r = Math.sqrt(k) * s * 1.02;
            c.moveTo(x + r, y);
            c.arc(x, y, r, 0, 7);
        }
    }
    c.fill();
}

/** A chevron pointing at the nose: its tip at `y`, `th` thick, falling `drop` to the edges. */
const chevron = (c, y, th, drop, color) =>
    fill(c, color, [[0, y + drop], [MID, y], [W, y + drop], [W, y + drop + th], [MID, y + th], [0, y + drop + th]]);

/** Level lines of `f` at `v`, by marching squares, stroked in one go. */
function contour(c, f, v, color, width, step = 5) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = "round";
    c.beginPath();
    const nx = Math.ceil(W / step), ny = Math.ceil(H / step);
    let above = new Float32Array(nx + 1), row = new Float32Array(nx + 1);
    for (let i = 0; i <= nx; i++) above[i] = f(i * step, 0) - v;
    for (let j = 1; j <= ny; j++) {
        for (let i = 0; i <= nx; i++) row[i] = f(i * step, j * step) - v;
        for (let i = 0; i < nx; i++) {
            const a = above[i], b = above[i + 1], d = row[i], e = row[i + 1];
            const p = [];
            const x = i * step, y = (j - 1) * step;
            if (a * b < 0) p.push([x + (step * a) / (a - b), y]);
            if (b * e < 0) p.push([x + step, y + (step * b) / (b - e)]);
            if (d * e < 0) p.push([x + (step * d) / (d - e), y + step]);
            if (a * d < 0) p.push([x, y + (step * a) / (a - d)]);
            for (let k = 0; k + 1 < p.length; k += 2) { c.moveTo(...p[k]); c.lineTo(...p[k + 1]); }
        }
        [above, row] = [row, above];
    }
    c.stroke();
}

/** Rounded bars in one color, collected and filled together. */
function cell(c, x, y, w, h, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
}

// ------------------------------------------------------------------ pictures

/** Heights for the contour map: two summits, a saddle and a long shoulder. */
const land = (x, y) => {
    const g = (cx, cy, sx, sy, h) => h * Math.exp(-(((x - cx) / sx) ** 2) - (((y - cy) / sy) ** 2));
    return g(96, 330, 120, 250, 1) + g(214, 1130, 130, 290, 0.92) + g(250, 700, 90, 170, 0.42) + g(30, 850, 70, 130, 0.36)
        + 0.045 * Math.sin(x * 0.033 + y * 0.011) + 0.04 * Math.sin(y * 0.021 - x * 0.017 + 2) + 0.02 * Math.sin(x * 0.07 + 1) * Math.sin(y * 0.043);
};

/** The sky's hound: a wolf sitting with its head thrown back, in points, on a sheet 260 by 700. */
const HOUND = {
    nose: [206, 0], stop: [152, 70], brow: [130, 98], ear: [54, 118], earOut: [94, 158], nape: [78, 226], withers: [46, 312], back: [24, 418], rump: [26, 530],
    tail0: [22, 604], tail1: [-14, 668], tail2: [44, 700], tail3: [104, 676], heel: [128, 690], toes: [190, 694], instep: [168, 660], knee: [184, 590], belly: [170, 512],
    foreBack: [196, 588], pawBack: [200, 692], paw: [258, 694], pawTop: [240, 660], fore: [232, 560], chest: [252, 470], breast: [250, 372], throat: [212, 252], jawHinge: [190, 160],
    jaw: [238, 46], lip: [176, 104],
};
const HOUND_EDGE = ["nose", "stop", "brow", "ear", "earOut", "nape", "withers", "back", "rump", "tail0", "tail1", "tail2", "tail3", "heel", "toes", "instep", "knee", "belly",
    "foreBack", "pawBack", "paw", "pawTop", "fore", "chest", "breast", "throat", "jawHinge", "jaw", "lip"];

/** One fang, root on the line x = `x`, pointing along `s` (+1 or -1). */
function fang(c, x, y, len, wide, s, hook) {
    const tip = [x + s * len, y + hook];
    const side = (k, bulge) => [x + s * len * 0.55, y + k * wide * bulge + hook * 0.35];
    const shape = (color, a, b) => {
        c.fillStyle = color;
        c.beginPath();
        c.moveTo(x, y + a * wide);
        c.quadraticCurveTo(...side(a, 0.78), ...tip);
        c.quadraticCurveTo(...side(b, 0.78), x, y + b * wide);
        c.fill();
    };
    shape("#8f7fd0", -0.5, 0.5);
    shape(FROST, -0.5, 0.24);
    shape("#ffffff", -0.36, -0.14);
    // Hairline cracks near the root.
    line(c, [[x + s * len * 0.06, y + wide * 0.02], [x + s * len * 0.26, y + wide * 0.07], [x + s * len * 0.36, y - wide * 0.01]], "#b7a8ea", 1.6);
}

const TOP = {
    // The board the rider starts with: arrows gathering speed toward the nose.
    chevron(c) {
        sheet(c, ["#170a3a", INK, INK, "#170a3a"]);
        halftone(c, "#2a1470", 0, 700, 11, (x, y) => 0.5 * (1 - y / 700) + 0.25 * Math.abs(x / MID - 1) - 0.12);
        let y = 34;
        for (let i = 0; i < 13; i++) {
            const t = i / 12, th = 74 * (1 - t) ** 1.5 + 3;
            chevron(c, y, th, 118, i === 1 ? MAGENTA : ramp([CYAN, "#0fb4e6", "#3a4fe0", "#3a1a9c"], t));
            y += th + 14 + 20 * t;
        }
        for (const [q, th, col] of [[1172, 7, "#3a1a9c"], [1204, 14, VIOLET], [1248, 26, "#0fb4e6"], [1304, 46, CYAN], [1378, 62, MAGENTA], [1466, 90, CYAN]]) chevron(c, q, th, 118, col);
    },
    // Two banks of meters, one off each tip, loud enough to read from up the hill.
    equalizer(c) {
        sheet(c, ["#1b0b49", INK, INK, INK, "#1b0b49"]);
        const n = 6, w = W / n, h = 40;
        const bank = (y0, dir, level, list) => level.forEach((l, i) => {
            for (let j = 0; j < 14; j++) {
                const y = dir > 0 ? y0 + j * h : y0 - (j + 1) * h, on = j < l;
                cell(c, i * w + 3, y + 3.5, w - 6, h - 7, 5, on ? (j === l - 1 ? FROST : ramp(list, j / 10)) : j < l + 3 ? "#1d1048" : "#120a30");
            }
        });
        bank(-10, 1, [9, 11, 8, 10, 12, 8], [ACID, AMBER, "#ff3f7a", MAGENTA, VIOLET]);
        bank(H + 10, -1, [10, 8, 12, 9, 11, 9], [CYAN, CYAN, "#2b8cff", VIOLET, MAGENTA]);
    },
    // The map a rider folds into a pocket: two summits in ice, and tonight's line between them.
    contour(c) {
        const g = (x, y, cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2) - (((y - cy) / sy) ** 2));
        const up = (x, y) => 1.02 * g(x, y, 176, 196, 190, 270) + 1.02 * g(x, y, 128, 1366, 190, 270) + 0.03 * Math.sin(x * 0.04 + y * 0.013) + 0.03 * Math.sin(y * 0.023 - x * 0.02 + 1);
        const tint = ["#0d0a2c", "#10246a", "#1257b8", "#0f9fe6", CYAN, "#8ff4ff", FROST], v = 0.146, step = 3, nx = Math.ceil(W / step);
        for (let y = 0; y < H; y += step) for (let i = 0; i < nx; i++) {
            c.fillStyle = tint[clamp(Math.floor(up(i * step + 1.5, y + 1.5) / v), 0, tint.length - 1)];
            c.fillRect(i * step, y, step + 0.5, step + 0.5);
        }
        for (let i = 1; i < tint.length; i++) contour(c, up, i * v, INK, 8, 4);
        const way = [[176, 196], [206, 330], [150, 470], [176, 620], [118, 780], [150, 940], [100, 1090], [150, 1230], [128, 1366]];
        c.setLineDash([34, 22]);
        line(c, way, INK, 30, "bevel");
        line(c, way, MAGENTA, 17, "bevel");
        c.setLineDash([]);
        for (const [x, y] of [way[0], way[way.length - 1]]) {
            fill(c, INK, [[x, y - 66], [x + 62, y + 44], [x - 62, y + 44]]);
            fill(c, MAGENTA, [[x, y - 42], [x + 42, y + 32], [x - 42, y + 32]]);
        }
    },
    // The hill's floor at night, bending round two heavy things, the feet, and a way out at either end.
    grid(c) {
        sheet(c, ["#1b0b49", INK, INK, "#1b0b49"]);
        const bend = (x, y) => {
            let px = x, py = y;
            for (const cy of [500, 1060]) {
                const dx = x - MID, dy = y - cy, r = Math.hypot(dx, dy) + 1e-3, k = 118 * Math.exp(-r / 130);
                const f = Math.min(k, r * 0.85) / r;
                px -= dx * f; py -= dy * f;
            }
            return [px, py];
        };
        const run = (at, n) => Array.from({ length: n + 1 }, (_, i) => bend(...at(i / n)));
        for (let i = -3; i <= 9; i++) line(c, run((t) => [i * 50.67, t * H], 200), "#1b6fd0", 5);
        for (let j = -1; j <= 32; j++) line(c, run((t) => [-60 + t * (W + 120), j * 50.67], 60), "#1b6fd0", 5);
        // Tunnel mouths: rings that close in on a light, tied by ribs.
        for (const [cy, list] of [[206, [MAGENTA, "#7a16c8", "#ff5ad4", VIOLET, FROST]], [1354, [CYAN, "#1b5fe0", "#6ff0ff", VIOLET, FROST]]]) {
            const ring = (a, b) => [[-0.5, -1], [0.5, -1], [1, -0.55], [1, 0.55], [0.5, 1], [-0.5, 1], [-1, 0.55], [-1, -0.55]].map(([x, y]) => [MID + a * x, cy + b * y]);
            const sizes = [[196, 262], [124, 176], [78, 112], [44, 64], [20, 28]];
            sizes.forEach(([p, q], i) => { const o = ring(p, q); fill(c, list[i], o); line(c, [...o, o[0], o[1]], INK, 13 - i * 2); });
            const far = ring(20, 28), near = ring(196, 262);
            for (let i = 0; i < 8; i++) line(c, [far[i], near[i]], INK, 6);
        }
    },
    // The last minutes: the sun on the ridge at the nose, and all of it again in the lake at the tail.
    "last-light"(c) {
        sheet(c, [AMBER, "#ff7a2f", "#f0405a", "#8a1a8c", "#2a0f6e", "#2a0f6e", "#8a1a8c", "#f0405a", "#ff7a2f", AMBER]);
        const sun = (y, R) => { dot(c, MID, y, R + 18, "#ff9a3a"); dot(c, MID, y, R, "#fff0b0"); };
        sun(300, 128);
        for (let i = 0; i < 5; i++) { c.fillStyle = "#ff8a3a"; c.fillRect(0, 306 + i * 27, W, 5 + i * 3); }
        // The same sun, broken into bars by the water.
        for (let i = 0; i < 9; i++) {
            const y = 1130 + i * 50, half = [60, 96, 78, 118, 92, 124, 84, 104, 58][i], dx = [6, -14, 12, -8, 16, -10, 8, -12, 4][i];
            cell(c, MID + dx - half, y, half * 2, 27, 13, "#fff0b0");
            cell(c, i % 2 ? -30 : W - 62, y + 26, 92, 12, 6, "#c01f7a");
        }
        // The range between, near ones darker, each with a lit face.
        for (const [k, y0, col, lit] of [[0, 500, "#a3205f", "#ff6a4a"], [1, 610, "#4a1160", "#b32a72"], [2, 730, "#1c0a3c", "#5a1a78"]]) {
            const q = seeded(21 + k), peaks = [];
            for (let x = -60; x < W + 90; x += 84 + q() * 50) peaks.push([x, y0 - 70 - 80 * q()], [x + 44 + q() * 20, y0 + 6 + 16 * q()]);
            fill(c, col, [[-70, 1040], ...peaks, [W + 90, 1040]]);
            for (let i = 0; i < peaks.length - 1; i += 2) fill(c, lit, [peaks[i], [peaks[i][0] + 10, y0 - 10], [peaks[i][0] + 24, y0 - 24], peaks[i + 1]]);
        }
        fill(c, INK, [[0, 880], [W, 850], [W, 1068], [0, 1092]]);
    },
    // A live circuit, and what jumped across it.
    bolt(c) {
        sheet(c, [CYAN, CYAN, "#12b8ee", "#0c3a7a", "#0a0f2a", "#0a0f2a", "#0c3a7a", "#12b8ee", CYAN, CYAN]);
        const bus = [[-30, 0], [150, 0], [270, 44], [400, 44], [452, 0], [610, 0], [700, -52], [850, -52], [930, 0], [1110, 0], [1180, 40], [1330, 40], [1400, 0], [1600, 0]];
        for (let k = -4; k <= 4; k += 2) line(c, bus.map(([y, dx], i) => [MID + k * 34 + dx, y - Math.sign((bus[i + 1]?.[1] ?? dx) - dx || dx - (bus[i - 1]?.[1] ?? dx)) * k * 14]), "#0b2a66", 9);
        const r = seeded(31);
        for (let i = 0; i < 16; i++) {
            const k = 2 * Math.floor(r() * 5) - 4, y = i < 8 ? r() * 420 : 1130 + r() * 420, seg = bus.findIndex((b) => b[0] > y);
            if (seg < 1 || bus[seg][1] !== bus[seg - 1][1]) continue;
            const x = MID + k * 34 + bus[seg][1];
            dot(c, x, y, 17, "#0b2a66"); dot(c, x, y, 8, FROST);
        }
        const strike = (pts) => { for (const [grow, col] of [[17, INK], [0, MAGENTA]]) line(c, pts, col, 58 + grow * 2, "miter"); line(c, pts, FROST, 20, "miter"); };
        strike([[226, -60], [96, 210], [214, 236], [92, 520]]);
        strike([[214, 1060], [84, 1300], [212, 1322], [96, 1620]]);
    },
    // Start line, split times, finish.
    checkpoint(c) {
        sheet(c, [INK, "#100a26", INK]);
        // Five checks across, so they are still checks from the chase camera.
        const q = W / 5;
        for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) if (!((i + j) & 1)) { c.fillStyle = FROST; c.fillRect(i * q, j * q, q, q); c.fillRect(i * q, H - (j + 1) * q, q, q); }
        c.fillStyle = ACID;
        c.fillRect(0, 5 * q, W, 46); c.fillRect(0, H - 5 * q - 46, W, 46);
        // Hazard stripes run in from both sides, like a gate seen at speed.
        c.save();
        c.beginPath(); c.rect(0, 372, W, 829); c.clip();
        for (let i = -2; i < 30; i++) {
            const y = 372 + i * 40;
            fill(c, ACID, [[0, y], [46, y - 26], [46, y - 6], [0, y + 20]]);
            fill(c, ACID, [[W, y], [W - 46, y - 26], [W - 46, y - 6], [W, y + 20]]);
        }
        c.restore();
        c.fillStyle = MAGENTA;
        c.fillRect(0, 366, W, 9); c.fillRect(0, 1201, W, 9);
        for (let i = 0; i <= 32; i++) { c.fillStyle = i % 4 ? "#5a49a8" : CYAN; c.fillRect(66, 650 + i * 8.2, i % 4 ? 14 : 28, 2.6); c.fillRect(W - 66 - (i % 4 ? 14 : 28), 650 + i * 8.2, i % 4 ? 14 : 28, 2.6); }
        nine(c, MID, 780, 104, 172, 30, FROST);
        for (const y of [410, 1062]) for (let i = 0; i < 3; i++) chevron2(c, MID, y + i * 40, 74, 20, i ? (i === 1 ? "#c21699" : "#5a1170") : MAGENTA);
    },
    // The sky over the hill, the bright end of the night at either tip.
    constellation(c) {
        sheet(c, ["#ff4fc0", "#a02ae0", "#3a1fa0", "#0f0a38", "#0f0a38", "#1c2c9c", "#1488d8", CYAN]);
        const r = seeded(5);
        for (let i = 0; i < 260; i++) { c.globalAlpha = 0.5 + 0.5 * r(); dot(c, r() * W, r() * H, 1.4 + 4 * r() ** 4, FROST); }
        c.globalAlpha = 1;
        // Broad links, and stars large enough to steer by.
        for (const [pts, big] of [[[[70, 330], [196, 206], [92, 78]], 1], [[[236, 1176], [110, 1290], [214, 1456]], 1]]) {
            line(c, pts, "#140a4a", 22); line(c, pts, FROST, 9);
            pts.forEach(([x, y], i) => { const q = i === big ? 104 : 66; fourth(c, x, y, q + 15, "#140a4a"); fourth(c, x, y, q, i === big ? "#ffe08a" : FROST); });
        }
        const mid = [[92, 470], [206, 620], [120, 760], [214, 900], [96, 1060]];
        line(c, mid, "#4a3bc0", 5);
        for (const [x, y] of mid) fourth(c, x, y, 24, "#9fb4ff");
    },
    // Stood in its mouth: a jaw shutting from either end, and the marks of the last time.
    teeth(c) {
        sheet(c, ["#ff2a5c", "#c2124e", "#3a0418", "#12020c", "#12020c", "#3a0418", "#c2124e", "#ff2a5c"]);
        for (const [x0, y0, x1, y1, w] of [[40, 560, 150, 980, 18], [116, 540, 226, 1010, 26], [190, 580, 290, 960, 18]]) slash(c, x0, y0, x1, y1, w);
        const jaw = (y0, dir, len) => {
            // Gum, scalloped over the roots.
            c.fillStyle = "#ff7aa8";
            for (let i = 0; i < 4; i++) dot(c, 38 + i * 76, y0 + dir * 92, 48, "#ff7aa8");
            for (let i = 0; i < 4; i++) {
                const x = 38 + i * 76, y = y0 + dir * 100, l = len[i];
                for (const [grow, col] of [[10, "#3a0418"], [0, FROST]]) {
                    c.fillStyle = col;
                    c.beginPath();
                    c.moveTo(x - 33 - grow, y - dir * grow);
                    c.quadraticCurveTo(x - 30 - grow, y + dir * l * 0.6, x + 4, y + dir * (l + grow * 2.4));
                    c.quadraticCurveTo(x + 30 + grow, y + dir * l * 0.6, x + 33 + grow, y - dir * grow);
                    c.fill();
                }
                fill(c, "#b7a8ea", [[x + 14, y], [x + 33, y], [x + 20, y + dir * l * 0.6], [x + 4, y + dir * l]]);
            }
        };
        jaw(0, 1, [250, 170, 180, 260]);
        jaw(H, -1, [260, 180, 170, 250]);
    },
};

const BASE = {
    chevron(c) {
        c.fillStyle = INK;
        c.fillRect(0, 0, W, H);
        const D = 236;
        for (const [y, th, col] of [[-330, 190, "#0b8fd6"], [-120, 150, CYAN], [52, 18, FROST], [92, 236, MAGENTA], [352, 26, "#7a0f86"], [402, 14, "#7a0f86"],
            [440, 300, CYAN], [762, 20, "#0b6fb0"], [804, 11, "#0b6fb0"], [838, 330, MAGENTA], [1192, 22, FROST], [1236, 200, CYAN], [1462, 90, VIOLET]]) chevron(c, y, th, D, col);
        // Each big arrow dissolves into printed dots at its trailing edge.
        const band = (y, th, col) => halftone(c, col, 0, H, 12, (x, yy) => { const t = (yy - (y + D * Math.abs(x / MID - 1))) / th; return t < 0 || t > 1 ? 0 : 0.95 * t ** 1.5 * soft(1, 0.95, t); });
        band(92, 236, "#5a1fd6"); band(440, 300, "#0a3fae"); band(838, 330, "#5a1fd6"); band(1236, 200, "#0a3fae");
    },
    equalizer(c) {
        sheet(c, ["#12082e", INK]);
        const n = 7, w = W / n, rows = 62, h = H / rows;
        const level = [0.42, 0.66, 0.93, 0.74, 0.985, 0.58, 0.8];
        for (let i = 0; i < n; i++) {
            const lit = Math.round(level[i] * rows);
            for (let j = 0; j < rows; j++) {
                const up = j / (rows - 1), on = j < lit, y = H - (j + 1) * h;
                const col = on ? ramp(["#3a16c8", VIOLET, "#c01fe0", MAGENTA, "#ff3f7a", AMBER, ACID], up ** 0.9) : "#1d1048";
                cell(c, i * w + 3.4, y + 2.6, w - 6.8, h - 5.2, 3.4, col);
                if (on && j === lit - 1) cell(c, i * w + 3.4, y + 2.6, w - 6.8, h - 5.2, 3.4, FROST);
            }
            const pk = Math.min(rows - 1, lit + 3);
            cell(c, i * w + 3.4, H - (pk + 1) * h + 2.6, w - 6.8, h - 5.2, 3.4, CYAN);
        }
    },
    contour(c) {
        // Bands of height, inked like a silkscreen, each with a line round it.
        const tint = ["#12093a", "#1c0e63", "#3a14a0", "#6b1fc8", "#b01fd0", MAGENTA, "#ff4a8c", "#ff7a4a", AMBER, "#ffe08a", FROST];
        const v = 0.095, step = 3, nx = Math.ceil(W / step);
        for (let y = 0; y < H; y += step) {
            let from = 0, was = -1;
            for (let i = 0; i <= nx; i++) {
                const k = i === nx ? -2 : clamp(Math.floor(land(i * step + 1.5, y + 1.5) / v), 0, tint.length - 1);
                if (k !== was) { if (was >= 0) { c.fillStyle = tint[was]; c.fillRect(from * step, y, (i - from) * step + 0.5, step + 0.5); } from = i; was = k; }
            }
        }
        for (let i = 1; i < tint.length; i++) {
            contour(c, land, i * v, INK, 9, 4);
            for (const q of [0.3, 0.6]) contour(c, land, (i + q) * v, "#0a061466", 2, 5);
        }
    },
    grid(c) {
        // A lit tunnel, straight down, with its far end a little off center.
        c.fillStyle = INK;
        c.fillRect(0, 0, W, H);
        const vx = MID + 14, vy = 700, n = 17;
        const at = (k) => { const s = 0.026 + 1.18 * (k / n) ** 2.25; return [vx + (MID - vx) * s, vy + (H / 2 - vy) * s, 190 * s, 870 * s]; };
        const corner = (k) => { const [x, y, a, b] = at(k), d = a * 0.42; return [[x - a + d, y - b], [x + a - d, y - b], [x + a, y - b + d], [x + a, y + b - d], [x + a - d, y + b], [x - a + d, y + b], [x - a, y + b - d], [x - a, y - b + d]]; };
        for (let k = n; k > 0; k--) {
            const o = corner(k), i = corner(k - 1), t = k / n;
            for (let e = 0; e < 8; e++) {
                const f = (e + 1) % 8, on = (k + e) % 5 === 0;
                fill(c, on ? ramp([CYAN, "#1b7cff", VIOLET], t) : mix("#3b1aa0", "#0d0722", t ** 0.6 * (0.75 + 0.25 * (e % 2))), [o[e], o[f], i[f], i[e]]);
            }
        }
        for (let k = 0; k <= n; k++) { const p = corner(k); line(c, [...p, p[0], p[1]], ramp([FROST, "#ff7ae0", MAGENTA, "#b812b0"], k / n), 0.8 + 8.5 * (k / n) ** 1.4); }
        const far = corner(0), near = corner(n);
        for (let e = 0; e < 8; e++) for (const q of [0, 0.5]) {
            const f = (e + 1) % 8, m = (p) => [p[e][0] + (p[f][0] - p[e][0]) * q, p[e][1] + (p[f][1] - p[e][1]) * q], a = m(far), b = m(near);
            // Tapered, so they run away from you.
            const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, w = q ? 2.6 : 4.4;
            fill(c, q ? "#d416a6" : MAGENTA, [a, [b[0] + nx * w, b[1] + ny * w], [b[0] - nx * w, b[1] - ny * w]]);
        }
        glow(c, vx, vy, 130, FROST, 1); glow(c, vx, vy, 300, MAGENTA, 0.5);
    },
    "last-light"(c) {
        sheet(c, ["#ffcf6b", AMBER, "#ff6a34", RED, "#c01f7a", "#5a168c"], 0, 0, 0, 1000);
        const sx = MID - 8, sy = 470, R = 206;
        // Rays, then the sun, sliced thicker toward the horizon.
        for (let i = 0; i < 26; i++) {
            const a = (i / 26) * Math.PI * 2, b = a + 0.12;
            fill(c, "#ffe08a55", [[sx, sy], [sx + 1500 * Math.cos(a), sy + 1500 * Math.sin(a)], [sx + 1500 * Math.cos(b), sy + 1500 * Math.sin(b)]]);
        }
        dot(c, sx, sy, R + 16, "#ff8a3a");
        const g = c.createLinearGradient(0, sy - R, 0, sy + R);
        g.addColorStop(0, "#fff6c8"); g.addColorStop(0.55, "#ffd84a"); g.addColorStop(1, "#ff5a4a");
        c.fillStyle = g;
        c.beginPath(); c.arc(sx, sy, R, 0, 7); c.fill();
        c.save();
        c.beginPath(); c.arc(sx, sy, R + 1, 0, 7); c.clip();
        for (let i = 0; i < 10; i++) { c.fillStyle = ramp(["#ff8a3a", "#d8285e"], i / 9); c.fillRect(0, sy - 40 + i * 25, W, 3 + i * 1.9); }
        c.restore();
        // A range in five inks: face lit, face in shadow, snow on the high ones.
        const range = [[640, 150, "#a51d72", "#ff5a5a"], [800, 190, "#6a1580", "#d42a76"], [980, 210, "#3a0f6b", "#8a1f8a"], [1180, 200, "#1d0b46", "#4a1684"], [1370, 150, INK, "#23105a"]];
        range.forEach(([y, h, dark, lit], k) => {
            const q = seeded(40 + k * 3), pts = [];
            for (let x = -70 + 30 * q(); x < W + 90; ) { const w = 92 + 80 * q(); pts.push([x + w * 0.5, y - h * (0.45 + 0.55 * q())], [x + w, y + h * 0.15 * q()]); x += w; }
            fill(c, dark, [[-90, y + 20], ...pts, [W + 160, H], [-90, H]]);
            for (let i = 0; i < pts.length; i += 2) {
                const [px, py] = pts[i], [ex, ey] = pts[i + 1] || [px + 60, y];
                const d = ey - py;
                fill(c, lit, [[px, py], [px + 14, py + d * 0.34], [px - 4, py + d * 0.6], [px + 26, py + d * 0.95], [ex, ey]]);
                if (k < 4) fill(c, k < 2 ? "#ffe9c8" : "#c9a6ff", [[px, py], [px + 21, py + d * 0.3], [px + 9, py + d * 0.25], [px + 2, py + d * 0.4], [px - 8, py + d * 0.26], [px - 17, py + d * 0.31]]);
            }
            for (let i = 0; i < 6; i++) { c.fillStyle = lit; c.globalAlpha = 0.35; c.fillRect(q() * W - 40, y + 40 + q() * 110, 40 + 90 * q(), 3); c.globalAlpha = 1; }
        });
    },
    bolt(c) {
        sheet(c, ["#1a0a4e", "#0c0628", "#1a0a4e"]);
        halftone(c, "#3a16a8", 0, H, 15, (x, y) => 0.62 * Math.abs(x / MID - 1) ** 1.2 + 0.18 * Math.sin(y * 0.006));
        // One strike, nose to tail, cut from a single sheet.
        const strike = (l, q, color, dx = 0, dy = 0) => {
            const L = [[150, -40], [34, 560], [126, 528], [8, 1064], [108, 1026], [58, 1620]], R = [[92, 1620], [282, 900], [186, 934], [300, 392], [208, 424], [286, -40]];
            fill(c, color, [...L.map(([x, y], i) => [x + l + dx, y - (i === 1 || i === 3 ? l * 1.6 : 0) + dy]), ...R.map(([x, y], i) => [x - q + dx, y + (i === 1 || i === 3 ? q * 1.6 : 0) + dy])]);
        };
        strike(-12, -12, MAGENTA, 24, 34); strike(-12, -12, "#8a0f96", 11, 16); strike(-11, -11, INK); strike(0, 0, CYAN); strike(16, 58, FROST);
        const fork = (pts, w) => { line(c, pts.map(([x, y]) => [x + 12, y + 15]), MAGENTA, w, "miter"); line(c, pts, INK, w + 10, "miter"); line(c, pts, CYAN, w, "miter"); };
        fork([[44, 610], [16, 690], [46, 704], [-20, 830]], 13);
        fork([[232, 960], [282, 1060], [252, 1076], [330, 1210]], 15);
        fork([[56, 1200], [24, 1290], [54, 1304], [-20, 1420]], 12);
        fork([[262, 480], [290, 560], [262, 574], [330, 690]], 12);
        // Broken glass thrown off it.
        const r = seeded(77);
        for (let i = 0; i < 34; i++) {
            const y = r() * H, side = r() < 0.5, x = side ? r() * 70 : W - r() * 70, s = 5 + 17 * r() ** 2, a = r() * 6;
            fill(c, r() < 0.3 ? ACID : r() < 0.5 ? MAGENTA : CYAN, [0, 2.2, 3.9].map((k) => [x + Math.cos(a + k) * s * (k ? 0.6 : 1.7), y + Math.sin(a + k) * s * (k ? 0.6 : 1.7)]));
        }
    },
    checkpoint(c) {
        c.fillStyle = ACID;
        c.fillRect(0, 0, W, H);
        halftone(c, "#8fd400", 0, H, 13, (x, y) => 0.7 * soft(1200, 380, y) * (0.4 + 0.6 * (x / W)));
        // The flag waves: squares ride a slow curve and grow toward the ends.
        const flag = (y0, dir) => {
            const rows = [58, 54, 50, 45, 40, 34, 27, 19, 11];
            let y = y0;
            rows.forEach((h, j) => {
                for (let i = -1; i < 7; i++) {
                    const w = W / 6, x = i * w;
                    const wave = (px) => 20 * Math.sin(px * 0.018 + j * 0.22 + (dir > 0 ? 0 : 2));
                    if ((i + j) & 1) continue;
                    fill(c, INK, [[x, y + dir * wave(x)], [x + w, y + dir * wave(x + w)], [x + w, y + dir * (h + wave(x + w))], [x, y + dir * (h + wave(x))]]);
                }
                y += dir * h;
            });
        };
        flag(-34, 1); flag(H + 34, -1);
        // Twenty-six gaps in the book, and this is the plate they hang on.
        cell(c, 22, 420, W - 44, 720, 40, INK);
        cell(c, 32, 430, W - 64, 700, 32, FROST);
        cell(c, 42, 440, W - 84, 680, 24, INK);
        nine(c, MID, 780, 160, 320, 52, MAGENTA, [9, 11]);
        nine(c, MID, 780, 160, 320, 52, FROST);
        for (let i = 0; i < 5; i++) chevron2(c, MID, 462 + i * 24, 74, 11, i % 2 ? CYAN : MAGENTA);
        for (let i = 0; i < 5; i++) chevron2(c, MID, 966 + i * 24, 74, 11, i % 2 ? MAGENTA : CYAN);
        for (const [x, y] of [[58, 456], [W - 58, 456], [58, 1104], [W - 58, 1104]]) dot(c, x, y, 6.5, FROST);
    },
    constellation(c) {
        sheet(c, ["#0a1448", "#160a4c", "#3a0f7a", "#8a1590", "#d8288c"]);
        glow(c, 40, 1000, 380, VIOLET, 0.6); glow(c, 250, 760, 300, "#1488d8", 0.6);
        const r = seeded(5);
        for (let i = 0; i < 700; i++) { c.globalAlpha = 0.3 + 0.7 * r(); dot(c, r() * W, r() ** 1.2 * 1300, 0.8 + 2.8 * r() ** 6, r() < 0.25 ? "#8fe9ff" : FROST); }
        c.globalAlpha = 1;
        // The moon it sings to.
        glow(c, 166, 276, 300, "#ffe9a0", 0.6); dot(c, 166, 276, 126, "#fff3c4");
        c.save(); c.beginPath(); c.arc(166, 276, 126, 0, 7); c.clip();
        halftone(c, "#ffb84a", 140, 410, 10, (x, y) => 0.8 * soft(0.1, 1.25, ((x - 120) + (y - 230)) / 190));
        for (const [x, y, q] of [[130, 236, 26], [196, 214, 15], [208, 300, 30], [146, 330, 18], [108, 296, 11]]) { dot(c, x + 3, y + 3, q, "#fff9e0"); dot(c, x, y, q, "#f2c25a"); }
        c.restore();
        // Hills under it, and the wolf made of the sky they block.
        fill(c, "#5a1180", [[0, 1230], [70, 1168], [150, 1214], [236, 1140], [W, 1190], [W, H], [0, H]]);
        fill(c, "#2a0a54", [[0, 1300], [110, 1216], [190, 1204], [W, 1290], [W, H], [0, H]]);
        fill(c, INK, [[0, 1420], [90, 1360], [210, 1396], [W, 1344], [W, H], [0, H]]);
        const P = Object.fromEntries(Object.entries(HOUND).map(([k, [x, y]]) => [k, [26 + x * 0.98, 510 + y]])), E = HOUND_EDGE.map((k) => P[k]);
        line(c, [...E, E[0]], "#0a0624", 26);
        c.save();
        c.beginPath(); E.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
        c.fillStyle = "#0b0730"; c.fill(); c.clip();
        glow(c, 190, 900, 260, "#2b4cff", 0.55); glow(c, 90, 1130, 200, MAGENTA, 0.35);
        for (let i = 0; i < 420; i++) dot(c, r() * W, 500 + r() * 720, 0.9 + 1.9 * r() ** 4, "#9fb4ff");
        c.restore();
        const web = [["stop", "lip"], ["brow", "lip"], ["brow", "jawHinge"], ["earOut", "jawHinge"], ["earOut", "throat"], ["nape", "throat"], ["nape", "breast"], ["withers", "breast"], ["withers", "chest"], ["back", "chest"],
            ["back", "belly"], ["rump", "belly"], ["rump", "knee"], ["tail0", "knee"], ["tail3", "knee"], ["belly", "chest"], ["belly", "fore"], ["tail0", "tail3"], ["foreBack", "fore"]];
        for (const [a, b] of web) line(c, [P[a], P[b]], "#3f8cff", 2.4);
        line(c, [...E, E[0]], CYAN, 6);
        for (const [i, k] of HOUND_EDGE.entries()) star(c, ...P[k], i % 5 ? 11 : 21, i % 5 ? FROST : ACID);
        star(c, 26 + 158, 510 + 96, 24, MAGENTA); // its eye
    },
    teeth(c) {
        // The mouth, wide open, from inside the reach of it.
        const g = c.createLinearGradient(0, 0, W, 0);
        for (const [t, k] of [[0, "#7a0f2e"], [0.3, "#3a0418"], [0.5, "#12020c"], [0.7, "#3a0418"], [1, "#7a0f2e"]]) g.addColorStop(t, k);
        c.fillStyle = g;
        c.fillRect(0, 0, W, H);
        for (let i = 0; i < 24; i++) line(c, Array.from({ length: 13 }, (_, k) => [k * 25.4, 40 + i * 66 + 26 * Math.sin((k / 12) * Math.PI)]), "#5a0a26", 9);
        // The tongue, from the tail up the middle.
        c.fillStyle = "#8a0f4a";
        const tongue = (grow) => { c.beginPath(); c.moveTo(MID - 66 - grow, H + 20); c.bezierCurveTo(MID - 110 - grow, 1200, MID - 34 - grow, 1010, MID - 74 - grow, 760); c.bezierCurveTo(MID - 96 - grow, 560 - grow, MID + 62 + grow, 520 - grow, MID + 58 + grow, 740); c.bezierCurveTo(MID + 52 + grow, 1000, MID + 116 + grow, 1180, MID + 62 + grow, H + 20); c.fill(); };
        tongue(12); c.fillStyle = "#ff2a6d"; tongue(0);
        c.save(); tongue(0); c.clip();
        halftone(c, "#b8104e", 500, H, 12, (x, y) => 0.75 * soft(0.1, 1, Math.abs(x - MID + 8) / 84) + 0.4 * soft(1000, 1560, y) - 0.1);
        line(c, [[MID - 12, 660], [MID - 22, 860], [MID - 4, 1100], [MID - 6, 1600]], "#a00d48", 11);
        c.restore();
        fill(c, "#ff9ac0", [[MID - 52, 700], [MID - 40, 640], [MID - 22, 616], [MID - 34, 650], [MID - 44, 730]]);
        // Gums, then teeth: long at the ends, where a dog keeps them.
        const n = 11, q = H / n, long = [150, 118, 74, 88, 70, 80, 68, 86, 76, 122, 146];
        for (const s of [1, -1]) {
            const x = s > 0 ? 0 : W, off = s > 0 ? 0 : q / 2;
            c.fillStyle = "#c2124e";
            c.beginPath(); c.moveTo(x, -20);
            for (let i = -1; i <= n; i++) { const y = i * q + off; c.quadraticCurveTo(x + s * 58, y + q * 0.5, x + s * 24, y + q); }
            c.lineTo(x, H + 20); c.fill();
            for (let i = -1; i <= n; i++) { const y = i * q + off + q * 0.5; c.strokeStyle = "#ff6a9a"; c.lineWidth = 4; c.beginPath(); c.arc(x + s * 6, y, 33, s > 0 ? -0.7 : Math.PI - 0.1, s > 0 ? 0.1 : Math.PI + 0.7); c.stroke(); }
            for (let i = -1; i <= n; i++) {
                const k = clamp(i, 0, n - 1), y = i * q + off + q * 0.5;
                fang(c, x + s * 20, y, long[s > 0 ? k : n - 1 - k], q * (long[k] > 100 ? 0.86 : 0.7), s, y < H / 2 ? 26 : -26);
            }
        }
        // Strings of spit between the long ones.
        for (const [x0, y0, x1, y1, sag] of [[96, 190, 196, 250, 40], [70, 330, 214, 372, 60], [100, 1330, 200, 1290, 34]]) {
            c.strokeStyle = "#ffd0e4cc"; c.lineWidth = 3.4; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo((x0 + x1) / 2, Math.max(y0, y1) + sag, x1, y1); c.stroke();
            dot(c, (x0 + x1) / 2 + 8, (y0 + y1) / 2 + sag * 0.62, 6, "#ffe6f0");
        }
    },
};

/** A four-pointed star with a soft light round it. */
function star(c, x, y, r, color) {
    glow(c, x, y, r * 2.6, color[0] === "#" ? color : hex(color), 0.6);
    const pts = [];
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, k = i % 2 ? r * 0.24 : r * (i % 4 ? 0.8 : 1.15); pts.push([x + Math.sin(a) * k, y - Math.cos(a) * k]); }
    fill(c, color, pts);
    dot(c, x, y, r * 0.3, "#ffffff");
}

/** A flat four-pointed star. */
function fourth(c, x, y, r, color) {
    fill(c, color, Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4, k = i % 2 ? r * 0.3 : r; return [x + Math.sin(a) * k, y - Math.cos(a) * k]; }));
}

/** A torn cut with light coming out of it. */
function slash(c, x0, y0, x1, y1, w) {
    const l = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / l, uy = (y1 - y0) / l, r = seeded(Math.round(x0 * 7 + y0));
    const cut = (grow, color) => {
        const a = [], b = [];
        for (let i = 0; i <= 14; i++) {
            const t = i / 14, k = (w + grow) * Math.sin(Math.PI * clamp(t * 0.92 + 0.02)) ** 0.7 * (0.8 + 0.4 * r()), bow = 16 * Math.sin(Math.PI * t);
            const x = x0 + (x1 - x0) * t - uy * bow, y = y0 + (y1 - y0) * t + ux * bow;
            a.push([x - uy * k * 0.5, y + ux * k * 0.5]); b.unshift([x + uy * k * 0.5, y - ux * k * 0.5]);
        }
        fill(c, color, [...a, ...b]);
    };
    cut(15, "#050210"); cut(3, "#d8164e"); cut(-w * 0.35, "#ff5a3a"); cut(-w * 0.72, "#ffd86b");
}

/** A small chevron pointing at the nose, `half` to each side. */
function chevron2(c, x, y, half, th, color) {
    fill(c, color, [[x - half, y + half * 0.42], [x, y], [x + half, y + half * 0.42], [x + half, y + half * 0.42 + th], [x, y + th], [x - half, y + half * 0.42 + th]]);
}

/** The racing number, a nine leaning into it: a loop and a leg, drawn as one stroke. */
function nine(c, x, y, w, h, th, color, off = [0, 0]) {
    c.save();
    c.translate(x + off[0], y + off[1]);
    c.transform(1, 0, -0.13, 1, 0, 0);
    const a = w / 2 - th / 2, b = h / 2 - th / 2, k = a * 0.8, m = -b + (h - th) * 0.5;
    c.strokeStyle = color; c.lineWidth = th; c.lineJoin = "miter"; c.lineCap = "butt";
    c.beginPath();
    c.moveTo(a, m); c.lineTo(-a + k, m); c.arcTo(-a, m, -a, m - k, k); c.lineTo(-a, -b + k); c.arcTo(-a, -b, -a + k, -b, k);
    c.lineTo(a - k, -b); c.arcTo(a, -b, a, -b + k, k); c.lineTo(a, h / 2);
    c.stroke();
    c.restore();
}

/**
 * One side of board `g` (gear.js) on a fresh canvas, `px` wide and as long as the deck asks.
 * @param {any} g @param {"top"|"base"} [side] @param {number} [px]
 */
export function drawBoard(g, side = "top", px = W) {
    const canvas = document.createElement("canvas");
    canvas.width = px;
    canvas.height = Math.round((px * H) / W);
    const c = canvas.getContext("2d", { willReadFrequently: true });
    c.scale(px / W, px / W);
    c.fillStyle = INK;
    c.fillRect(0, 0, W, H);
    if (g.brand === undefined) (side === "base" ? BASE : TOP)[g.id]?.(c);
    else printSponsor(c, g, side);
    return canvas;
}

/** The deck's outline as a path, for a menu picture `len` px long lying down. */
export function deckPath(c, len) {
    const h = len * (W / H), tip = len * 0.13;
    c.beginPath();
    c.moveTo(tip, 0);
    c.quadraticCurveTo(len / 2, h * 0.16, len - tip, 0);
    c.bezierCurveTo(len * 1.004, 0, len * 1.004, h, len - tip, h);
    c.quadraticCurveTo(len / 2, h * 0.84, tip, h);
    c.bezierCurveTo(-len * 0.004, h, -len * 0.004, 0, tip, 0);
    c.closePath();
}

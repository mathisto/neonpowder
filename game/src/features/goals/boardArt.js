/**
 * The board designs, drawn on a canvas in the game's palette: neon on
 * violet-black. A design fills W by H pixels with the nose at the top, the
 * same shape as the deck (0.27 by 1.56 m), so nothing stretches.
 */

export const W = 128;
export const H = 740;

const INK = "#0a0614";
const MAGENTA = "#ff2bd1", CYAN = "#22f3ff", ACID = "#d7ff3a", AMBER = "#ffb347", RED = "#ff4d6d", VIOLET = "#6b2bff", FROST = "#f2eefe";

/** A repeatable stream of numbers in 0..1. */
function seeded(s) {
    return () => {
        s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
        return s / 0x7fffffff;
    };
}

function line(c, pts, color, width) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineJoin = c.lineCap = "round";
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
}

const mix = (a, b, t) => {
    const h = (s, i) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16);
    return `rgb(${[0, 1, 2].map((i) => Math.round(h(a, i) + (h(b, i) - h(a, i)) * t)).join(" ")})`;
};

const DRAW = {
    // Level bars growing from the middle, cyan to magenta.
    equalizer(c) {
        const n = 30, gap = H / n;
        for (let i = 0; i < n; i++) {
            const t = Math.abs(i / (n - 1) * 2 - 1);
            const v = 0.28 + 0.62 * Math.abs(Math.sin(i * 0.55) * Math.cos(i * 0.23 + 1));
            const cells = Math.round(v * 7);
            for (let k = 0; k < cells; k++) {
                c.fillStyle = k >= 5 ? ACID : mix(CYAN, MAGENTA, t);
                for (const s of [-1, 1]) c.fillRect(W / 2 + s * (k * 9 + 5) - 3.5, i * gap + 4, 7, gap - 8);
            }
        }
    },
    // A topographic map: rings round two peaks.
    contour(c) {
        const field = (x, y) => Math.hypot((x - 34) * 1.25, (y - 210) * 0.5) * 0.92 + 9 * Math.sin(y * 0.024 + x * 0.03)
            - 118 * Math.exp(-(((x - 96) / 60) ** 2) - (((y - 540) / 120) ** 2));
        const img = c.getImageData(0, 0, W, H);
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                const v = field(x, y) / 15, d = Math.abs(v - Math.round(v));
                const gx = field(x + 1, y) - field(x - 1, y), gy = field(x, y + 1) - field(x, y - 1);
                const w = 0.5 * Math.hypot(gx, gy) / 15;
                const major = Math.round(v) % 4 === 0;
                const a = Math.max(0, Math.min(1, (major ? 2.4 : 1.4) - d / Math.max(w, 1e-3)));
                const col = major ? [255, 43, 209] : [34, 243, 255];
                const i = (y * W + x) * 4;
                for (let k = 0; k < 3; k++) img.data[i + k] += (col[k] - img.data[i + k]) * a;
            }
        }
        c.putImageData(img, 0, 0);
    },
    // A floor grid running to a horizon, mirrored nose to tail.
    grid(c) {
        for (const s of [0, 1]) {
            c.save();
            if (s) { c.translate(W, H); c.rotate(Math.PI); }
            const y0 = H / 2 - 20;
            for (let i = -6; i <= 6; i++) line(c, [[W / 2 + i * 7, y0], [W / 2 + i * 44, 0]], MAGENTA, 2.5);
            for (let i = 0; i < 12; i++) {
                const y = y0 * (1 - (i / 12) ** 1.9);
                line(c, [[0, y], [W, y]], i < 2 ? CYAN : MAGENTA, 1.5 + i * 0.22);
            }
            c.restore();
        }
        c.fillStyle = CYAN;
        c.fillRect(0, H / 2 - 21, W, 5);
        c.fillRect(0, H / 2 + 16, W, 5);
    },
    // A low sun cut into slats over a dark ridge.
    "last-light"(c) {
        const g = c.createLinearGradient(0, 150, 0, 590);
        g.addColorStop(0, AMBER);
        g.addColorStop(0.45, RED);
        g.addColorStop(1, VIOLET);
        c.fillStyle = g;
        c.fillRect(0, 0, W, H);
        c.fillStyle = INK;
        for (let i = 0; i < 13; i++) c.fillRect(0, 300 + i * 26, W, 3 + i * 1.6);
        c.fillStyle = "#fff0b0";
        c.beginPath();
        c.arc(W / 2, 190, 40, 0, 7);
        c.fill();
        c.fillStyle = INK;
        c.beginPath();
        c.moveTo(0, H);
        for (const [x, y] of [[0, 640], [22, 600], [40, 632], [70, 566], [92, 616], [110, 596], [128, 630]]) c.lineTo(x, y);
        c.lineTo(W, H);
        c.fill();
    },
    // One long bolt with branches.
    bolt(c) {
        const r = seeded(77);
        const bolt = (x, y, y1, spread, color, w, depth) => {
            const pts = [[x, y]];
            while (y < y1) {
                y += 26 + r() * 30;
                x = Math.max(12, Math.min(W - 12, x + (r() - 0.5) * spread));
                pts.push([x, y]);
                if (depth && r() < 0.62) bolt(x, y, y + 90 + r() * 70, spread * 1.1, MAGENTA, w * 0.45, 0);
            }
            line(c, pts, color, w);
            return pts;
        };
        const spine = bolt(64, -10, H, 74, CYAN, 12, 1);
        line(c, spine, FROST, 4);
    },
    // Two rows of checks at the ends, a course number between.
    checkpoint(c) {
        const q = W / 4;
        for (let row = 0; row < 24; row++) {
            const y = row * q;
            if (y > 5 * q && y < H - 6 * q) continue;
            for (let k = 0; k < 4; k++) if ((row + k) % 2) { c.fillStyle = FROST; c.fillRect(k * q, y, q, q); }
        }
        const y0 = 6 * q, y1 = H - 5 * q;
        c.fillStyle = ACID;
        c.fillRect(0, y0, W, y1 - y0);
        c.fillStyle = INK;
        const mid = (y0 + y1) / 2;
        for (let i = -4; i <= 4; i++) {
            c.beginPath();
            c.moveTo(0, mid + i * 42 + 20); c.lineTo(W / 2, mid + i * 42 - 22); c.lineTo(W, mid + i * 42 + 20);
            c.lineTo(W, mid + i * 42 + 38); c.lineTo(W / 2, mid + i * 42 - 4); c.lineTo(0, mid + i * 42 + 38);
            c.fill();
        }
    },
    // Stars joined into a rider's line.
    constellation(c) {
        const g = c.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, "#160a3c"); g.addColorStop(0.5, "#0a0614"); g.addColorStop(1, "#04243a");
        c.fillStyle = g;
        c.fillRect(0, 0, W, H);
        const r = seeded(5);
        for (let i = 0; i < 170; i++) {
            c.fillStyle = r() < 0.2 ? CYAN : FROST;
            c.globalAlpha = 0.25 + 0.6 * r();
            const s = 1 + 1.6 * r();
            c.fillRect(r() * W, r() * H, s, s);
        }
        c.globalAlpha = 1;
        const pts = [];
        for (let i = 0; i < 10; i++) pts.push([W / 2 + Math.sin(i * 1.7) * 40, 60 + i * 69]);
        line(c, pts, MAGENTA, 3);
        for (const [i, [x, y]] of pts.entries()) {
            c.fillStyle = i % 3 ? CYAN : ACID;
            c.beginPath();
            c.arc(x, y, i % 3 ? 7 : 10, 0, 7);
            c.fill();
        }
    },
    // The Drifthound's mouth, closing from both sides.
    teeth(c) {
        c.fillStyle = "#3a0414";
        c.fillRect(0, 0, W, H);
        const g = c.createLinearGradient(0, 0, W, 0);
        g.addColorStop(0, INK); g.addColorStop(0.5, RED); g.addColorStop(1, INK);
        c.fillStyle = g;
        c.fillRect(30, 0, W - 60, H);
        const n = 11, q = H / n;
        for (let i = 0; i <= n; i++) {
            const big = i % 3 === 0;
            for (const [x, s, o] of [[0, 1, 0], [W, -1, q / 2]]) {
                const y = i * q - o, len = big ? 72 : 50;
                c.fillStyle = FROST;
                c.beginPath();
                c.moveTo(x, y - q * 0.44); c.quadraticCurveTo(x + s * len * 0.6, y - q * 0.12, x + s * len, y + q * 0.2);
                c.quadraticCurveTo(x + s * len * 0.4, y + q * 0.34, x, y + q * 0.44);
                c.fill();
            }
        }
        c.fillStyle = INK;
        c.fillRect(0, 0, 9, H);
        c.fillRect(W - 9, 0, 9, H);
    },
    // The board the rider starts with, for the menu; in the game its shader draws it.
    chevron(c) {
        c.fillStyle = "#20c4dc";
        for (let i = -2; i < 9; i++) {
            const y = H - i * 98;
            c.beginPath();
            c.moveTo(0, y); c.lineTo(W / 2, y - 48); c.lineTo(W, y); c.lineTo(W, y - 34); c.lineTo(W / 2, y - 82); c.lineTo(0, y - 34);
            c.fill();
        }
    },
};

/** Draw design `id` on a fresh canvas. */
export function drawBoard(id) {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext("2d", { willReadFrequently: true });
    c.fillStyle = INK;
    c.fillRect(0, 0, W, H);
    DRAW[id]?.(c);
    return canvas;
}

/** The deck's outline as a path, for a menu picture `len` px long lying down. */
export function deckPath(c, len) {
    const h = len * (0.27 / 1.56), tip = len * 0.1;
    c.beginPath();
    c.moveTo(tip, 0);
    c.quadraticCurveTo(len / 2, h * 0.09, len - tip, 0);
    c.bezierCurveTo(len, 0, len, h, len - tip, h);
    c.quadraticCurveTo(len / 2, h * 0.91, tip, h);
    c.bezierCurveTo(0, h, 0, 0, tip, 0);
    c.closePath();
}

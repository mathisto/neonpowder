/**
 * A recorded run as a short piece of text, small enough to live in a link.
 *
 * The run is sampled RATE times a second. Each value is rounded to a step that
 * is finer than the eye can tell on a ghost, written as the change from what
 * the last two samples predicted, and packed column by column as small
 * integers; the browser's own deflate and base64url do the rest. Two minutes
 * of riding comes to about 2,000 characters.
 *
 * A link is written by whoever made it, so `decodeRun` trusts nothing: the
 * length of the text and of what it unpacks to are capped, every count and
 * value is checked against what a real run can hold, and anything off throws a
 * LinkError. Whatever comes back is numbers in range and a cleaned name.
 *
 * Pure: no Babylon, no DOM (codec.test.mjs).
 */

import { SLOPE_GRADE } from "../../core/world.js";
import { cleanName } from "../../net/protocol.js";

/** Samples a second. */
export const RATE = 5;
/** The clock's range, and the seconds a last trick may take past it. */
export const SECONDS_MIN = 10;
export const SECONDS_MAX = 600;
export const OVERTIME = 10;
export const SAMPLES_MAX = RATE * (SECONDS_MAX + OVERTIME) + 1;

const VERSION = 1;
const SCORE_MAX = 1e9;
/** Longest text accepted, and the most bytes it may unpack to. */
const TEXT_MAX = 16000;
const BYTES_MAX = 60000;
/** How far down and across the mountain a run may be, m, and off the slope's plane. */
const X_MAX = 100000, Z_MAX = 1000000, RELIEF_MAX = 1000;

/** Rounding steps: m, and parts of a turn. */
const Q_POS = 0.1;
const TURN = Math.PI * 2;
const Q_FACE = TURN / 90;
const Q_ROT = TURN / 32;
/** Most turns a trick can hold: far past anything the rider can do. */
const ROT_MAX = 40 * 32;

export const F_GROUND = 1;
export const F_RAIL = 2;
export const F_SWITCH = 4;
export const F_BAIL = 8;
export const GRAB_SHIFT = 4;
const FLAGS_MAX = 255;
const GRAB_MAX = 9;

export class LinkError extends Error {}

/**
 * @typedef {{
 *   seed: number, seconds: number, score: number, name: string,
 *   day: number, daily: boolean,     the UTC day it was ridden, and whether it was that day's scored run
 *   speed: number,                   at the start, m/s
 *   n: number,
 *   x: Float64Array, z: Float64Array,
 *   relief: Float64Array,            height over the slope's plane, m; NaN on the snow, where the ground gives it
 *   facing: Float64Array, spin: Float64Array, flip: Float64Array,
 *   flags: Uint8Array,               F_GROUND, F_RAIL, F_SWITCH, F_BAIL, and the grab above them
 *   points: Float64Array,            the score so far
 * }} Run
 */

/** An empty run with room for `n` samples. @returns {Run} */
export function newRun(n) {
    return {
        seed: 0, seconds: 0, score: 0, name: "Rider", day: 0, daily: false, speed: 10, n: 0,
        x: new Float64Array(n), z: new Float64Array(n), relief: new Float64Array(n),
        facing: new Float64Array(n), spin: new Float64Array(n), flip: new Float64Array(n),
        flags: new Uint8Array(n), points: new Float64Array(n),
    };
}

/** World height of sample `i`, or NaN on the snow. */
export const heightOf = (run, i) => run.relief[i] - SLOPE_GRADE * run.z[i];

// ------------------------------------------------------------------- numbers

class Writer {
    constructor() { this.out = []; }
    byte(v) { this.out.push(v & 255); }
    /** Unsigned, 7 bits a byte. */
    uint(v) {
        v >>>= 0;
        while (v > 127) { this.out.push((v & 127) | 128); v >>>= 7; }
        this.out.push(v);
    }
    /** Signed: small numbers of either sign stay small. */
    int(v) { this.uint((v << 1) ^ (v >> 31)); }
}

class Reader {
    constructor(bytes) { this.b = bytes; this.i = 0; }
    byte() {
        if (this.i >= this.b.length) throw new LinkError("The link is cut short.");
        return this.b[this.i++];
    }
    uint(max = 0xffffffff) {
        let v = 0, k = 1;
        for (let n = 0; ; n++) {
            const b = this.byte();
            v += (b & 127) * k;
            if (b < 128) break;
            if (n === 4) throw new LinkError("A number is too long.");
            k *= 128;
        }
        if (v > max) throw new LinkError("A number is out of range.");
        return v;
    }
    int() {
        const v = this.uint();
        return v % 2 ? -(v + 1) / 2 : v / 2;
    }
}

/** Write a column as the change from the last value, or from the last change too (`order` 2). */
function writeColumn(w, n, order, at) {
    let p = 0, d = 0;
    for (let i = 0; i < n; i++) {
        const v = at(i);
        w.int(order === 2 ? v - p - d : v - p);
        d = v - p;
        p = v;
    }
}

function readColumn(r, n, order, max, put) {
    let p = 0, d = 0;
    for (let i = 0; i < n; i++) {
        const e = r.int();
        d = order === 2 ? d + e : e;
        p += d;
        if (!(Math.abs(p) <= max)) throw new LinkError("A value is out of range.");
        put(i, p);
    }
}

/** The samples that carry a height: off the snow. */
function offSnow(run) {
    const list = [];
    for (let i = 0; i < run.n; i++) if (!(run.flags[i] & F_GROUND)) list.push(i);
    return list;
}

// --------------------------------------------------------------------- bytes

/** @param {Run} run */
export function packRun(run) {
    const w = new Writer(), n = run.n;
    w.byte(VERSION);
    for (let k = 0; k < 4; k++) w.byte(run.seed >>> (8 * k));
    w.byte(run.daily ? 1 : 0);
    w.uint(run.day);
    w.uint(run.seconds);
    w.uint(run.score);
    w.uint(Math.min(500, Math.max(0, Math.round(run.speed * 10))));
    const name = new TextEncoder().encode(tidyName(run.name));
    w.uint(name.length);
    for (const b of name) w.byte(b);
    w.uint(n);
    for (let i = 0, p = 0; i < n; i++) { w.uint(run.flags[i] ^ p); p = run.flags[i]; }
    const col = (a, q, order) => writeColumn(w, n, order, (i) => Math.round(a[i] / q));
    col(run.x, Q_POS, 2);
    col(run.z, Q_POS, 2);
    const up = offSnow(run);
    writeColumn(w, up.length, 2, (i) => Math.round(run.relief[up[i]] / Q_POS));
    col(run.facing, Q_FACE, 2);
    col(run.spin, Q_ROT, 1);
    col(run.flip, Q_ROT, 1);
    for (let i = 0, p = 0; i < n; i++) { w.uint(run.points[i] - p); p = run.points[i]; }
    return Uint8Array.from(w.out);
}

/** @param {Uint8Array} bytes @returns {Run} */
export function unpackRun(bytes) {
    const r = new Reader(bytes);
    if (r.byte() !== VERSION) throw new LinkError("The link is from another version of the game.");
    let seed = 0;
    for (let k = 0; k < 4; k++) seed += r.byte() * 2 ** (8 * k);
    const daily = r.uint(1) === 1;
    const day = r.uint(100000);
    const seconds = r.uint(SECONDS_MAX);
    if (seconds < SECONDS_MIN) throw new LinkError("The run is too short.");
    const score = r.uint(SCORE_MAX);
    const speed = r.uint(500) / 10;
    const len = r.uint(64);
    const raw = new Uint8Array(len);
    for (let i = 0; i < len; i++) raw[i] = r.byte();
    let name;
    try {
        name = tidyName(new TextDecoder("utf-8", { fatal: true }).decode(raw));
    } catch {
        throw new LinkError("The name is not text.");
    }
    const n = r.uint(RATE * (seconds + OVERTIME) + 1);
    if (n < 2) throw new LinkError("The run is empty.");
    const run = newRun(n);
    Object.assign(run, { seed, daily, day, seconds, score, speed, name, n });
    for (let i = 0, p = 0; i < n; i++) {
        p ^= r.uint(FLAGS_MAX);
        if (p >> GRAB_SHIFT > GRAB_MAX) throw new LinkError("A grab does not exist.");
        run.flags[i] = p;
    }
    const col = (a, q, order, max) => readColumn(r, n, order, max, (i, v) => { a[i] = v * q; });
    col(run.x, Q_POS, 2, X_MAX / Q_POS);
    col(run.z, Q_POS, 2, Z_MAX / Q_POS);
    run.relief.fill(NaN);
    const up = offSnow(run);
    readColumn(r, up.length, 2, RELIEF_MAX / Q_POS, (i, v) => { run.relief[up[i]] = v * Q_POS; });
    col(run.facing, Q_FACE, 2, 90000);
    col(run.spin, Q_ROT, 1, ROT_MAX);
    col(run.flip, Q_ROT, 1, ROT_MAX);
    for (let i = 0, p = 0; i < n; i++) {
        p += r.uint(SCORE_MAX);
        if (p > score) throw new LinkError("The points do not add up.");
        run.points[i] = p;
    }
    if (r.i !== bytes.length) throw new LinkError("The link has extra data in it.");
    return run;
}

/**
 * A name fit to show: the room rules (net/protocol.js), and no invisible or
 * direction-changing characters, nor marks piled on one letter.
 */
export function tidyName(text) {
    const flat = String(text ?? "").normalize("NFC").replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").replace(/(\p{M})\p{M}+/gu, "$1");
    // Cut by character, so an emoji at the limit is dropped whole.
    return cleanName([...cleanName(flat)].reduce((s, c) => (s.length + c.length <= 16 ? s + c : s), ""));
}

// ---------------------------------------------------------------------- text

async function pipe(bytes, stream, max) {
    const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
    const parts = [];
    let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > max) {
            await reader.cancel().catch(() => {});
            throw new LinkError("The link unpacks to too much.");
        }
        parts.push(value);
    }
    const out = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
}

function toText(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 4096) s += String.fromCharCode(...bytes.subarray(i, i + 4096));
    return btoa(s).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromText(text) {
    if (typeof text !== "string" || text.length > TEXT_MAX) throw new LinkError("The link is too long.");
    if (text.length < 20 || !/^[A-Za-z0-9_-]+$/.test(text)) throw new LinkError("The link is damaged.");
    let s;
    try {
        s = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
    } catch {
        throw new LinkError("The link is damaged.");
    }
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/** @param {Run} run @returns {Promise<string>} letters, digits, - and _ only */
export async function encodeRun(run) {
    return toText(await pipe(packRun(run), new CompressionStream("deflate-raw"), Infinity));
}

/** @param {string} text @returns {Promise<Run>} throws LinkError on anything but a sound run */
export async function decodeRun(text) {
    const packed = fromText(text);
    let bytes;
    try {
        bytes = await pipe(packed, new DecompressionStream("deflate-raw"), BYTES_MAX);
    } catch (err) {
        if (err instanceof LinkError) throw err;
        throw new LinkError("The link is damaged.");
    }
    return unpackRun(bytes);
}

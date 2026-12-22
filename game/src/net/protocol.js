/**
 * The wire protocol. Every message is one JSON object with a type `t` and the
 * sender's player id `id`. The same messages travel over every transport
 * (BroadcastChannel between tabs, the WebSocket relay); the relay adds two of
 * its own (`welcome`, `leave`) and checks that `id` matches the socket that
 * joined, so nobody can speak for another rider.
 *
 *   hello  {t, id, v, name, color, reply}   on joining; everyone already in
 *                                           the room answers with reply: true
 *   s      {t, id, n, ts, ...state}         state snapshot, 20 Hz (see SEND_HZ)
 *   trick  {t, id, name, points, grade}     a landed trick, a bail, a banked chain
 *   hit    {t, id, to, d, kx, kz, w}        id hit rider `to`: stamina d, a shove of
 *                                           (kx, kz) m/s, with weapon w (combat/)
 *   sb     {t, id, p, v}                    id threw a snowball from p at velocity v
 *   pt, pc                                  Tag and Hot potato (features/party/wire.js)
 *   bye    {t, id}                          leaving on purpose
 *   welcome {t, room, peers}                relay only: you are in
 *   leave  {t, id}                          relay only: that socket closed
 *   error  {t, reason}                      relay only: refused (bad room, full)
 *
 * Pure: no Babylon, no DOM.
 */

export const VERSION = 1;
/** Snapshot rate, per second. */
export const SEND_HZ = 20;
/** A rider silent this long is gone (a closed laptop, a crashed tab), ms. */
export const TIMEOUT = 12000;
/** Riders in one room, the local one included. Matches the relay's cap. */
export const ROOM_MAX = 8;

/**
 * Room codes: 4 to 6 letters. Made-up codes skip I, L and O (they read as 1
 * and 0), but any letters work, so a typed code like HELLO is fine.
 */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_RE = /^[A-Z]{4,6}$/;
export const ID_RE = /^[a-z0-9]{6,16}$/;

function randomInts(n) {
    const a = new Uint32Array(n);
    crypto.getRandomValues(a);
    return a;
}

export function newRoomCode(len = 5) {
    let s = "";
    for (const r of randomInts(len)) s += CODE_ALPHABET[r % CODE_ALPHABET.length];
    return s;
}

export function newPlayerId() {
    let s = "";
    for (const r of randomInts(10)) s += (r % 36).toString(36);
    return s;
}

/** Normalize what a person typed into a room code, or "" if it cannot be one. */
export function cleanCode(text) {
    const c = String(text || "").toUpperCase().replace(/[^A-Z]/g, "");
    return CODE_RE.test(c) ? c : "";
}

export function cleanName(text) {
    // Strip control characters from a name another rider sent: deliberate.
    // eslint-disable-next-line no-control-regex
    const n = String(text || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 16);
    return n || "Rider";
}

/** Outfit colors a rider can pick: the game's palette. */
export const OUTFITS = [
    ["neon", "Neon pink", [1.0, 0.17, 0.82]],
    ["accent", "Ice cyan", [0.13, 0.95, 1.0]],
    ["acid", "Acid green", [0.84, 1.0, 0.23]],
    ["amber", "Amber", [1.0, 0.70, 0.28]],
    ["hazard", "Signal red", [1.0, 0.30, 0.43]],
    ["frost", "Frost white", [0.95, 0.93, 1.0]],
];

export function outfitRgb(key) {
    // An earned jacket travels as its color; a build that does not know it shows the first outfit.
    if (typeof key === "string" && /^#[0-9a-f]{6}$/.test(key)) return [1, 3, 5].map((i) => parseInt(key.slice(i, i + 2), 16) / 255);
    const o = OUTFITS.find((x) => x[0] === key) || OUTFITS[0];
    return o[2];
}

const r3 = (v) => Math.round(v * 1000) / 1000;
const r2 = (v) => Math.round(v * 100) / 100;

/**
 * A snapshot from the local controller. Short keys keep it near 250 bytes.
 * @param {import("../character/controller.js").CharacterController} ch
 */
export function packState(ch, id, seq, ts, trick) {
    const p = ch.position, v = ch.velocity, n = ch.boardNormal;
    const m = {
        t: "s", id, n: seq, ts: Math.round(ts * 10) / 10,
        p: [r3(p.x), r3(p.y), r3(p.z)],
        // On the snow the controller keeps the slope's vertical speed apart from
        // `velocity` (which is horizontal there); in the air it is `vy`.
        v: [r2(v.x), r2(ch.grounded ? (ch._groundVy || 0) : ch.vy), r2(v.z)],
        f: r3(ch.facing), by: r3(ch.bodyYaw),
        nm: [r3(n.x), r3(n.y), r3(n.z)],
        g: ch.grounded ? 1 : 0, a: r2(ch.air01),
        sp: r3(ch.spin), fl: r3(ch.flip),
        gr: ch.grab | 0, g1: r2(ch.grab01), c: r2(ch.crouch01),
        l: r2(ch.lean), e: r3(ch.edge), pr: r2(ch.press01),
        b: r2(ch.bail), r: ch.rail ? 1 : 0, sw: ch.switch ? 1 : 0,
    };
    if (ch.atk01 > 0) {
        // The last entry is the swing's side of the heading, +1 right, -1 left.
        m.ak = [r2(ch.atk01), r2(ch.atkPhase), ch.atkKind | 0, r2(ch.atkDirX), r2(ch.atkDirZ), Math.sign(ch.atkSide || 0)];
    }
    if (ch.weapon) m.w = ch.weapon | 0;
    if (trick) m.k = trick;
    return m;
}

/**
 * No number from a friend's page is taken at any size: loops over the hill's
 * cells and angles never end at 1e300. The hill, speeds and angles all fit well
 * inside these.
 */
const PLACE = 1e6, SPEED = 200, TURN = 1000;
const num = (v, d = 0, max = Infinity) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-max, Math.min(max, v)) : d);
const vec = (a, i, d = 0, max = Infinity) => (Array.isArray(a) ? num(a[i], d, max) : d);

/** A received snapshot, unpacked and sanitized into interp.js state fields. */
export function unpackState(m) {
    return {
        ts: num(m.ts), seq: num(m.n),
        x: vec(m.p, 0, 0, PLACE), y: vec(m.p, 1, 0, PLACE), z: vec(m.p, 2, 0, PLACE),
        vx: vec(m.v, 0, 0, SPEED), vy: vec(m.v, 1, 0, SPEED), vz: vec(m.v, 2, 0, SPEED),
        facing: num(m.f, 0, TURN), bodyYaw: num(m.by, 0, TURN),
        nx: vec(m.nm, 0, 0, 1), ny: vec(m.nm, 1, 1, 1), nz: vec(m.nm, 2, 0, 1),
        grounded: !!m.g, air01: num(m.a, 0, 1),
        spin: num(m.sp, 0, TURN), flip: num(m.fl, 0, TURN),
        grab: num(m.gr) | 0, grab01: num(m.g1, 0, 1), crouch01: num(m.c, 0, 1),
        lean: num(m.l, 0, 10), edge: num(m.e, 0, 10), press01: num(m.pr, 0, 1),
        bail: num(m.b, 0, 60), rail: !!m.r, switch: !!m.sw,
        atk01: Math.min(1, Math.max(0, vec(m.ak, 0))), atkPhase: Math.min(1, Math.max(0, vec(m.ak, 1))),
        atkKind: Math.min(3, Math.max(0, vec(m.ak, 2) | 0)), atkDirX: vec(m.ak, 3, 0, 1), atkDirZ: vec(m.ak, 4, 1, 1),
        atkSide: Math.sign(vec(m.ak, 5)),
        weapon: Math.min(3, Math.max(0, num(m.w) | 0)),
        trick: typeof m.k === "string" ? m.k.slice(0, 60) : "",
    };
}

/** Is this a message we understand, from a well-formed sender? */
export function valid(m) {
    return !!m && typeof m === "object" && typeof m.t === "string"
        && (m.id === undefined || (typeof m.id === "string" && ID_RE.test(m.id)));
}

/**
 * The multiplayer session: one room, the local rider and everyone else in it.
 *
 * Rooms are peer to peer in spirit: there is no host authority, "Host" just
 * makes up a fresh code. Every rider sends its own state 20 times a second and
 * draws everyone else from what arrives (snapshot interpolation, interp.js).
 * Nothing about the world is shared: the mountain is deterministic, so each
 * rider's copy of it already matches. Riders pass through each other; there
 * are no collisions between them yet.
 *
 * Main calls `update` after the trick system each frame (to send state and
 * announce tricks) and `draw` after the camera has moved (to pose puppets and
 * place name tags). A timer keeps snapshots going at a low rate when the tab
 * is in the background and frames stop, so the others see us standing still
 * rather than timing out.
 */

import {
    VERSION, SEND_HZ, TIMEOUT, ROOM_MAX, newRoomCode, newPlayerId, cleanCode, cleanName,
    outfitRgb, OUTFITS, packState, unpackState, valid,
} from "./protocol.js";
import { SnapshotBuffer, blankState } from "./interp.js";
import { BroadcastChannelTransport, RelayTransport } from "./transport.js";
import { PuppetKit } from "./remotePuppet.js";
import { NameTags } from "./nameTags.js";

const STORE = "neonpowder.net.v1";
/** A landed trick's name rides along in snapshots this long, ms, for the floating label. */
const TRICK_SHOW = 2500;
const DEFAULT_RELAY = "ws://localhost:8787";

function loadPrefs() {
    let p = {};
    try {
        p = JSON.parse(localStorage.getItem(STORE) || "{}") || {};
    } catch { /* storage blocked */ }
    return {
        name: cleanName(p.name || "Rider"),
        color: OUTFITS.some((o) => o[0] === p.color) ? p.color : OUTFITS[Math.floor(Math.random() * OUTFITS.length)][0],
        transport: p.transport === "relay" ? "relay" : "local",
        relayUrl: typeof p.relayUrl === "string" && p.relayUrl ? p.relayUrl : DEFAULT_RELAY,
        lastRoom: cleanCode(p.lastRoom),
    };
}

const now = () => performance.timeOrigin + performance.now();

export class NetSession {
    /**
     * @param {{
     *   scene: any, sky: any, night?: any, depthPass?: any,
     *   character: import("../character/controller.js").CharacterController,
     *   log?: (text: string, pts: string, kind: string) => void,
     *   groundAt?: (x: number, z: number) => number,
     *   createPuppetKit?: (scene: any, deps: any) => { create(o: any): any, update(camera: any): void },
     * }} deps
     */
    constructor(deps) {
        this.scene = deps.scene;
        this.character = deps.character;
        this.log = deps.log || (() => {});
        this.groundAt = deps.groundAt || null;
        this.prefs = loadPrefs();
        /** An earned jacket's color, "#rrggbb", shown to friends in place of the picked one. */
        this.jacket = "";
        this.id = newPlayerId();
        /** "off" | "joining" | "in" | "error" */
        this.state = "off";
        this.room = "";
        this.error = "";
        /** A transient note from the transport, such as a reconnect. */
        this.note = "";
        this.transport = null;
        /** id -> remote rider record */
        this.peers = new Map();
        /** Set by the pause menu: called when anything it shows changes. */
        this.onChange = null;

        const makeKit = deps.createPuppetKit || ((scene, d) => new PuppetKit(scene, d));
        this._kitDeps = { sky: deps.sky, night: deps.night, depthPass: deps.depthPass };
        this._makeKit = makeKit;
        this.kit = null;
        this.tags = null;

        this._seq = 0;
        this._lastSend = 0;
        this._nextSend = 0;
        this._trick = "";
        this._trickAt = 0;
        this._timer = 0;
        this._puppetState = { position: { x: 0, y: 0, z: 0 }, facing: 0, normal: { x: 0, y: 1, z: 0 }, pose: null };

        /** Test hooks: a 60 Hz truth stream and a recorder, off unless asked for. */
        this.debug = {
            sendTruth: false,
            /** Per remote: interpolation error samples against its truth stream, metres. */
            errors: [],
            recording: null,
        };

        addEventListener("pagehide", () => this._sendBye());
    }

    static transports() {
        return {
            local: BroadcastChannelTransport.available(),
            relay: RelayTransport.available(),
        };
    }

    savePrefs(patch) {
        Object.assign(this.prefs, patch);
        this.prefs.name = cleanName(this.prefs.name);
        try { localStorage.setItem(STORE, JSON.stringify(this.prefs)); } catch { /* storage blocked */ }
        if (this.state === "in" && (patch.name !== undefined || patch.color !== undefined)) this._hello(false, true);
        this._changed();
    }

    get color() {
        return outfitRgb(this.prefs.color);
    }

    /** Make up a fresh room code and join it. */
    host() {
        return this.join(newRoomCode());
    }

    async join(code) {
        const room = cleanCode(code);
        if (!room) {
            this._fail("A room code is 4 to 6 letters.");
            return false;
        }
        if (this.state !== "off" && this.state !== "error") this.leave();
        this.room = room;
        this.state = "joining";
        this.error = "";
        this.note = "";
        this.savePrefs({ lastRoom: room });
        const t = this.prefs.transport === "relay" ? new RelayTransport(this.prefs.relayUrl) : new BroadcastChannelTransport();
        this.transport = t;
        t.onMessage = (m) => this._receive(m);
        t.onClose = (reason) => {
            if (this.transport !== t) return;
            this._teardown();
            this._fail(reason);
        };
        t.onStatus = (s) => {
            this.note = s;
            this._changed();
        };
        t.onReopen = () => this._hello(false);
        this._changed();
        try {
            await t.open(room, this.id);
        } catch (err) {
            if (this.transport === t) {
                this._teardown();
                this._fail(err.message || String(err));
            }
            return false;
        }
        if (this.transport !== t) return false;
        if (!this.kit) {
            this.kit = this._makeKit(this.scene, this._kitDeps);
            this.tags = new NameTags();
        }
        this.state = "in";
        this._hello(false);
        clearInterval(this._timer);
        // Keep-alive while frames are not running (a background tab): the
        // frame loop sends at SEND_HZ; this only fills gaps.
        this._timer = setInterval(() => this._tick(), 250);
        this._changed();
        return true;
    }

    leave() {
        if (this.state === "off") return;
        this._sendBye();
        this._teardown();
        this.state = "off";
        this.room = "";
        this.note = "";
        this._changed();
    }

    _teardown() {
        clearInterval(this._timer);
        this._timer = 0;
        this.transport?.close();
        this.transport = null;
        for (const id of [...this.peers.keys()]) this._drop(id, false);
    }

    _fail(msg) {
        this.state = "error";
        this.error = msg;
        this._changed();
    }

    _changed() {
        this.onChange?.();
    }

    _send(m) {
        this.transport?.send(m);
    }

    /** Our rider hit theirs (combat/combat.js): their game applies it. */
    sendHit(to, d, kx, kz, w) {
        if (this.state !== "in") return;
        const r2 = (v) => Math.round(v * 100) / 100;
        this._send({ t: "hit", id: this.id, to, d: r2(d), kx: r2(kx), kz: r2(kz), w: String(w).slice(0, 20) });
    }

    /** We threw a snowball: friends draw it. */
    sendShot(p, v) {
        if (this.state !== "in") return;
        const r2 = (x) => Math.round(x * 100) / 100;
        this._send({ t: "sb", id: this.id, p: p.map(r2), v: v.map(r2) });
    }

    /** A feature's own message to the room; the other side gets it in `onExtra`. */
    sendExtra(m) {
        if (this.state === "in") this._send({ ...m, id: this.id });
    }

    _sendBye() {
        if (this.state === "in") this._send({ t: "bye", id: this.id });
    }

    _hello(reply, update = false) {
        this._send({
            t: "hello", id: this.id, v: VERSION, name: this.prefs.name, color: this.jacket || this.prefs.color,
            reply, update,
        });
    }

    // ---------------------------------------------------------------- receive

    _receive(m) {
        if (!valid(m) || m.id === this.id) return;
        const recvT = now();
        switch (m.t) {
            case "hello": {
                if (m.v !== VERSION) return;
                let p = this.peers.get(m.id);
                if (!p) {
                    if (this.peers.size >= ROOM_MAX - 1) return;
                    p = this._add(m);
                    if (!m.update) this.log(`${p.name} joined`, "", "muted");
                } else {
                    this._restyle(p, m);
                }
                p.heard = recvT;
                // A newcomer: tell them who we are.
                if (!m.reply && !m.update) this._hello(true);
                break;
            }
            case "s": {
                const p = this.peers.get(m.id);
                if (!p) {
                    // Snapshots from someone whose hello we missed: ask again.
                    if (!this._asked?.has(m.id)) {
                        (this._asked ||= new Set()).add(m.id);
                        this._hello(false, false);
                    }
                    return;
                }
                p.buf.push(unpackState(m), recvT);
                p.heard = recvT;
                break;
            }
            case "tr": {
                const p = this.peers.get(m.id);
                if (p && Array.isArray(m.p)) {
                    p.truth.push({ ts: m.ts, x: m.p[0], y: m.p[1], z: m.p[2] });
                    if (p.truth.length > 240) p.truth.splice(0, p.truth.length - 240);
                }
                break;
            }
            case "trick": {
                const p = this.peers.get(m.id);
                if (!p || typeof m.name !== "string") return;
                p.heard = recvT;
                const name = m.name.slice(0, 80);
                const pts = typeof m.points === "number" && m.points > 0 ? "+" + Math.round(m.points).toLocaleString("en-US") : "";
                if (m.grade === "bail") this.log(`${p.name}: Bail`, "", "bail");
                else this.log(`${p.name}: ${name}`, pts, m.grade === "sketchy" ? "sketchy" : "");
                break;
            }
            case "hit": {
                const p = this.peers.get(m.id);
                if (!p || m.to !== this.id) return;
                p.heard = recvT;
                this.onHit?.(m, p.name);
                break;
            }
            case "sb": {
                if (this.peers.has(m.id)) this.onShot?.(m);
                break;
            }
            case "bye":
            case "leave":
                this._drop(m.id, true);
                break;
            default:
                // A feature's own message (features/party), from a rider we know.
                if (this.peers.has(m.id)) this.onExtra?.(m);
        }
    }

    _add(m) {
        const p = {
            id: m.id,
            name: cleanName(m.name),
            colorKey: m.color,
            color: outfitRgb(m.color),
            buf: new SnapshotBuffer(),
            state: blankState(),
            truth: [],
            heard: now(),
            puppet: null,
        };
        p.puppet = this.kit.create({ name: p.name, color: p.color });
        p.puppet.setVisible?.(false);
        this.tags.set(p.id, p.name, p.color);
        this.peers.set(p.id, p);
        this._changed();
        return p;
    }

    _restyle(p, m) {
        const name = cleanName(m.name);
        if (name === p.name && m.color === p.colorKey) return;
        p.name = name;
        p.colorKey = m.color;
        p.color = outfitRgb(m.color);
        p.puppet.setOutfit({ name: p.name, color: p.color });
        this.tags.set(p.id, p.name, p.color);
        this._changed();
    }

    _drop(id, announce) {
        const p = this.peers.get(id);
        if (!p) return;
        p.puppet.dispose();
        this.tags.remove(id);
        this.peers.delete(id);
        if (announce) this.log(`${p.name} left`, "", "muted");
        this._changed();
    }

    // ------------------------------------------------------------------- send

    /**
     * Once a frame, after the trick system and the slalom have filled this
     * frame's events.
     * @param {Array<object>} events the trick system's events this frame
     */
    update(events) {
        if (this.state !== "in") return;
        const t = now();
        for (const ev of events) {
            if (ev.kind === "land") {
                this._send({ t: "trick", id: this.id, name: ev.name, points: ev.points, grade: ev.grade });
                this._trick = ev.name;
                this._trickAt = t;
            } else if (ev.kind === "bail") {
                this._send({ t: "trick", id: this.id, name: ev.name || "", points: 0, grade: "bail" });
                this._trick = "";
            }
        }
        // On a schedule rather than "50 ms since the last one", so a 47 fps
        // frame rate still sends 20 a second instead of every third frame.
        if (t >= this._nextSend) {
            this._snapshot(t);
            const next = this._nextSend + 1000 / SEND_HZ;
            this._nextSend = next > t ? next : t + 1000 / SEND_HZ;
        }
        if (this.debug.sendTruth) {
            const p = this.character.position;
            this._send({ t: "tr", id: this.id, ts: t, p: [p.x, p.y, p.z] });
        }
        const rec = this.debug.recording;
        if (rec && rec.length < rec.max) rec.push(packState(this.character, this.id, 0, t, this._trickLabel(t)));
    }

    _trickLabel(t) {
        return this._trick && t - this._trickAt < TRICK_SHOW ? this._trick : "";
    }

    _snapshot(t) {
        this._lastSend = t;
        this._send(packState(this.character, this.id, ++this._seq, t, this._trickLabel(t)));
    }

    _tick() {
        const t = now();
        // Frames stalled (background tab): keep the others from timing us out.
        if (t - this._lastSend > 400) this._snapshot(t);
        for (const p of this.peers.values()) {
            if (t - p.heard > TIMEOUT) {
                const name = p.name;
                this._drop(p.id, false);
                this.log(`${name} lost connection`, "", "muted");
            }
        }
    }

    // ------------------------------------------------------------------- draw

    /**
     * Pose every remote rider and place the name tags. After the camera moves.
     * @param {import("@babylonjs/core/Cameras/camera").Camera} camera
     */
    draw(camera) {
        if (!this.kit || !this.peers.size) return;
        const t = now();
        const ps = this._puppetState;
        for (const p of this.peers.values()) {
            const rt = p.buf.renderTime(t);
            const s = p.state;
            if (!p.buf.sample(rt, s)) continue;
            // Extrapolated riders stay out of the snow.
            if (s.extrapolated && this.groundAt) {
                const g = this.groundAt(s.x, s.z);
                if (s.y < g) s.y = g;
            }
            if (p.truth.length > 1) this._measure(p, rt, s);
            ps.position.x = s.x; ps.position.y = s.y; ps.position.z = s.z;
            ps.facing = s.facing;
            ps.normal.x = s.nx; ps.normal.y = s.ny; ps.normal.z = s.nz;
            ps.pose = s;
            p.puppet.setVisible?.(true);
            p.puppet.setState(ps);
            this.tags.place(p.id, p.puppet.tagPosition, s.trick, this.scene, camera);
        }
        this.kit.update(camera);
    }

    /** Error between the drawn position and the sender's 60 Hz truth at the same instant. */
    _measure(p, rt, s) {
        const tr = p.truth;
        if (rt < tr[0].ts || rt > tr[tr.length - 1].ts) return;
        let i = tr.length - 2;
        while (i > 0 && tr[i].ts > rt) i--;
        const a = tr[i], b = tr[i + 1];
        const k = b.ts > a.ts ? (rt - a.ts) / (b.ts - a.ts) : 0;
        const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, z = a.z + (b.z - a.z) * k;
        const e = this.debug.errors;
        e.push(Math.hypot(s.x - x, s.y - y, s.z - z));
        if (e.length > 20000) e.splice(0, e.length - 20000);
    }

    // ------------------------------------------------------------------ status

    /** One line for the pause menu. */
    status() {
        const via = this.prefs.transport === "relay" ? "through the relay" : "on this computer";
        if (this.state === "joining") return `Joining room ${this.room} ${via}`;
        if (this.state === "error") return this.error;
        if (this.state !== "in") return "Not in a room.";
        const names = [...this.peers.values()].map((p) => p.name);
        const who = names.length ? `Riding with ${names.join(", ")}.` : "Waiting for riders: share the code.";
        return `Room ${this.room} ${via}. ${who}${this.note ? " " + this.note + "." : ""}`;
    }

    /** Numbers for tests and the console. */
    stats() {
        const out = { id: this.id, state: this.state, room: this.room, sent: this._seq, peers: [] };
        for (const p of this.peers.values()) {
            const b = p.buf;
            out.peers.push({
                id: p.id, name: p.name, received: b.received, late: b.late,
                extrapolatedShare: b.frames ? +(b.extrapFrames / b.frames).toFixed(3) : 0,
                leadMs: +b.lead(b.renderTime(now())).toFixed(1),
                offsetMs: b.offset === null ? null : +b.offset.toFixed(1),
                at: [+p.state.x.toFixed(2), +p.state.y.toFixed(2), +p.state.z.toFixed(2)],
            });
        }
        const e = [...this.debug.errors].sort((a, b) => a - b);
        if (e.length) {
            const mean = e.reduce((s, v) => s + v, 0) / e.length;
            out.interpError = {
                samples: e.length, meanM: +mean.toFixed(4),
                p95M: +e[Math.floor(e.length * 0.95)].toFixed(4), maxM: +e[e.length - 1].toFixed(4),
            };
        }
        return out;
    }

    /** Record this rider's own snapshots, every frame, for `seconds`. */
    record(seconds = 10) {
        const r = [];
        r.max = Math.ceil(seconds * 70);
        this.debug.recording = r;
        return r;
    }
}

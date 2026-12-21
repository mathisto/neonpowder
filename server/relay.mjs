#!/usr/bin/env node
/**
 * Neon Powder room relay. Riders join a room by code; every message a rider
 * sends is forwarded to everyone else in that room. Nothing is stored: a room
 * exists while someone is in it.
 *
 *   node server/relay.mjs [--port 8787] [--host 127.0.0.1] [--origin http://localhost:5181]
 *
 * It binds to 127.0.0.1 unless told otherwise, so running it locally exposes
 * nothing to the network. Hosting it for internet play means running it behind
 * a TLS proxy (wss://) with --host set and --origin limited to the game's site.
 *
 * Protocol (see game/src/net/protocol.js): the first message on a socket must
 * be {t: "join", room, id}. The relay answers {t: "welcome", room, peers} or
 * {t: "error", reason} and closes. After that, every JSON object the socket
 * sends is forwarded unchanged, as long as its `id` is the one it joined with.
 * When a socket closes the relay tells the room {t: "leave", id}.
 *
 * Limits: 8 riders a room, 8 KB a message, 60 messages a second per socket
 * (a burst of 120), and a ping every 15 s to drop dead connections.
 */

import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { WebSocketServer } from "ws";

const ROOM_RE = /^[A-HJKMNP-Z]{4,6}$/;
const ID_RE = /^[a-z0-9]{6,16}$/;
const ROOM_MAX = 8;
const MAX_BYTES = 8 * 1024;
const RATE = 60;
const BURST = 120;
const PING_MS = 15000;
const JOIN_MS = 5000;

function args(argv) {
    const o = { port: 8787, host: "127.0.0.1", origin: "", quiet: false };
    for (let i = 2; i < argv.length; i++) {
        const a = argv[i];
        if (a === "--port") o.port = Number(argv[++i]);
        else if (a === "--host") o.host = argv[++i];
        else if (a === "--origin") o.origin = argv[++i];
        else if (a === "--quiet") o.quiet = true;
        else if (a === "--help" || a === "-h") {
            console.log("node server/relay.mjs [--port 8787] [--host 127.0.0.1] [--origin URL] [--quiet]");
            process.exit(0);
        }
    }
    if (!Number.isInteger(o.port) || o.port < 0 || o.port > 65535) throw new Error("--port must be 0-65535");
    return o;
}

/**
 * Start a relay. Returns { server, wss, rooms, close(), port } once listening.
 * @param {{ port?: number, host?: string, origin?: string, quiet?: boolean }} opts
 */
export function startRelay(opts = {}) {
    const o = { port: 8787, host: "127.0.0.1", origin: "", quiet: false, ...opts };
    const log = o.quiet ? () => {} : (...a) => console.log(new Date().toISOString(), ...a);
    /** room code -> Set<socket> */
    const rooms = new Map();
    const stats = { joins: 0, forwarded: 0, dropped: 0 };

    const server = createServer((req, res) => {
        if (req.url === "/health") {
            let riders = 0;
            for (const r of rooms.values()) riders += r.size;
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ ok: true, rooms: rooms.size, riders, ...stats }));
            return;
        }
        res.writeHead(404, { "content-type": "text/plain" });
        res.end("Neon Powder relay: connect with a WebSocket.\n");
    });

    const wss = new WebSocketServer({
        server,
        maxPayload: MAX_BYTES,
        perMessageDeflate: false,
        verifyClient: o.origin ? (info) => info.origin === o.origin : undefined,
    });

    const send = (ws, obj) => {
        if (ws.readyState === 1) ws.send(JSON.stringify(obj));
    };

    const refuse = (ws, reason) => {
        send(ws, { t: "error", reason });
        ws.close(4000, reason.slice(0, 100));
    };

    wss.on("connection", (ws) => {
        ws.alive = true;
        ws.room = null;
        ws.pid = null;
        ws.tokens = BURST;
        ws.lastFill = Date.now();
        ws.on("pong", () => (ws.alive = true));
        const joinTimer = setTimeout(() => {
            if (!ws.room) refuse(ws, "No join message.");
        }, JOIN_MS);

        ws.on("message", (data, isBinary) => {
            // Token bucket: refill, then spend one per message.
            const t = Date.now();
            ws.tokens = Math.min(BURST, ws.tokens + ((t - ws.lastFill) / 1000) * RATE);
            ws.lastFill = t;
            if (ws.tokens < 1) {
                stats.dropped++;
                return;
            }
            ws.tokens -= 1;
            if (isBinary) return;
            let m;
            try {
                m = JSON.parse(data.toString());
            } catch {
                return;
            }
            if (!m || typeof m !== "object" || typeof m.t !== "string") return;

            if (!ws.room) {
                if (m.t !== "join") return refuse(ws, "Join a room first.");
                if (!ROOM_RE.test(m.room)) return refuse(ws, "A room code is 4 to 6 letters.");
                if (!ID_RE.test(m.id)) return refuse(ws, "Bad player id.");
                let room = rooms.get(m.room);
                if (!room) rooms.set(m.room, (room = new Set()));
                if (room.size >= ROOM_MAX) return refuse(ws, `Room ${m.room} is full.`);
                for (const other of room) {
                    if (other.pid === m.id) return refuse(ws, "That player id is already in the room.");
                }
                clearTimeout(joinTimer);
                ws.room = m.room;
                ws.pid = m.id;
                const peers = [...room].map((s) => s.pid);
                room.add(ws);
                stats.joins++;
                send(ws, { t: "welcome", room: m.room, peers });
                log(`join ${m.room} ${m.id} (${room.size} in room)`);
                return;
            }

            // Riders speak only for themselves.
            if (m.id !== ws.pid || m.t === "join" || m.t === "welcome" || m.t === "leave" || m.t === "error") return;
            const text = JSON.stringify(m);
            for (const other of rooms.get(ws.room) || []) {
                if (other !== ws && other.readyState === 1) {
                    other.send(text);
                    stats.forwarded++;
                }
            }
        });

        ws.on("close", () => {
            clearTimeout(joinTimer);
            const room = ws.room && rooms.get(ws.room);
            if (!room) return;
            room.delete(ws);
            for (const other of room) send(other, { t: "leave", id: ws.pid });
            if (!room.size) rooms.delete(ws.room);
            log(`leave ${ws.room} ${ws.pid} (${room.size} left)`);
        });

        ws.on("error", () => {});
    });

    const pinger = setInterval(() => {
        for (const ws of wss.clients) {
            if (!ws.alive) {
                ws.terminate();
                continue;
            }
            ws.alive = false;
            ws.ping();
        }
    }, PING_MS);

    return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(o.port, o.host, () => {
            const port = server.address().port;
            log(`Neon Powder relay on ws://${o.host}:${port}${o.origin ? " for " + o.origin : ""}`);
            resolve({
                server, wss, rooms, stats, port,
                close() {
                    clearInterval(pinger);
                    for (const ws of wss.clients) ws.terminate();
                    return new Promise((r) => wss.close(() => server.close(() => r())));
                },
            });
        });
    });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
    const relay = await startRelay(args(process.argv));
    const stop = async () => {
        await relay.close();
        process.exit(0);
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
}

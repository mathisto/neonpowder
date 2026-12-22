// node --test server/  (needs `npm ci` in server/ first)
import { test } from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { startRelay } from "./relay.mjs";

function client(port) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const inbox = [];
    const waiters = [];
    ws.on("message", (d) => {
        const m = JSON.parse(d.toString());
        const w = waiters.findIndex((x) => x.pred(m));
        if (w >= 0) waiters.splice(w, 1)[0].resolve(m);
        else inbox.push(m);
    });
    const next = (pred = () => true, ms = 2000) => {
        const i = inbox.findIndex(pred);
        if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
        return new Promise((resolve, reject) => {
            const w = { pred, resolve };
            waiters.push(w);
            setTimeout(() => {
                const k = waiters.indexOf(w);
                if (k >= 0) {
                    waiters.splice(k, 1);
                    reject(new Error("timed out waiting for a message"));
                }
            }, ms);
        });
    };
    const opened = new Promise((r) => ws.once("open", r));
    const send = (o) => ws.send(JSON.stringify(o));
    return { ws, next, opened, send, inbox };
}

test("rooms forward, guard ids, and announce leaves", async () => {
    const relay = await startRelay({ port: 0, quiet: true });
    try {
        const a = client(relay.port), b = client(relay.port), c = client(relay.port);
        await Promise.all([a.opened, b.opened, c.opened]);

        a.send({ t: "join", room: "KQXTR", id: "aaaaaa1" });
        assert.deepEqual(await a.next(), { t: "welcome", room: "KQXTR", peers: [] });
        b.send({ t: "join", room: "KQXTR", id: "bbbbbb2" });
        assert.deepEqual((await b.next()).peers, ["aaaaaa1"]);
        c.send({ t: "join", room: "MMMM", id: "cccccc3" });
        await c.next((m) => m.t === "welcome");

        // Forwarded to the room, not back to the sender, not to another room.
        a.send({ t: "s", id: "aaaaaa1", n: 1, p: [1, 2, 3] });
        assert.deepEqual(await b.next(), { t: "s", id: "aaaaaa1", n: 1, p: [1, 2, 3] });
        // Speaking for someone else is dropped.
        a.send({ t: "trick", id: "bbbbbb2", name: "spoof" });
        a.send({ t: "trick", id: "aaaaaa1", name: "Backside 540" });
        assert.equal((await b.next()).name, "Backside 540");
        await new Promise((r) => setTimeout(r, 100));
        assert.equal(a.inbox.length, 0);
        assert.equal(c.inbox.length, 0);

        a.ws.close();
        assert.deepEqual(await b.next((m) => m.t === "leave"), { t: "leave", id: "aaaaaa1" });
        b.ws.close();
        c.ws.close();
    } finally {
        await relay.close();
    }
});

test("the party modes' messages pass through as they are", async () => {
    const relay = await startRelay({ port: 0, quiet: true });
    try {
        const a = client(relay.port), b = client(relay.port);
        await Promise.all([a.opened, b.opened]);
        a.send({ t: "join", room: "KQXTR", id: "aaaaaa1" });
        await a.next();
        b.send({ t: "join", room: "KQXTR", id: "bbbbbb2" });
        await b.next();
        // A state as large as they get: eight riders with long names is under 1 KB.
        const state = { t: "pt", id: "aaaaaa1", g: "gamegame", r: Array.from({ length: 8 }, (_, i) => ["rider" + i, "A name of 16 chr", 0, 12.3]) };
        a.send(state);
        assert.deepEqual(await b.next(), state);
        const claim = { t: "pc", id: "bbbbbb2", g: "gamegame", k: "tag", e: 4, to: "aaaaaa1", how: 1 };
        b.send(claim);
        assert.deepEqual(await a.next((m) => m.t === "pc"), claim);
        a.ws.close();
        b.ws.close();
    } finally {
        await relay.close();
    }
});

test("bad rooms, duplicate ids and full rooms are refused", async () => {
    const relay = await startRelay({ port: 0, quiet: true });
    try {
        const bad = client(relay.port);
        await bad.opened;
        bad.send({ t: "join", room: "ab1", id: "aaaaaa1" });
        assert.equal((await bad.next()).t, "error");

        const riders = [];
        for (let i = 0; i < 8; i++) {
            const r = client(relay.port);
            await r.opened;
            r.send({ t: "join", room: "FUNKY", id: "rider" + i + "x" });
            await r.next((m) => m.t === "welcome");
            riders.push(r);
        }
        const dup = client(relay.port);
        await dup.opened;
        dup.send({ t: "join", room: "FUNKY", id: "rider0x" });
        const e = await dup.next();
        assert.equal(e.t, "error");
        assert.match(e.reason, /full/);
        for (const r of riders) r.ws.close();
    } finally {
        await relay.close();
    }
});

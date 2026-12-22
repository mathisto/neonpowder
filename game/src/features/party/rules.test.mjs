// node --test src/features/party/   (pure modules: no browser, no Babylon)
import { test } from "node:test";
import assert from "node:assert/strict";
import { PartyGame, PHASE, BALL, POTATO, TAG, aimAt, ballHits, ballRadius } from "./rules.js";
import { packState, readState, readClaim, applyState, judge, successors } from "./wire.js";

const IDS = ["aaaaaa", "bbbbbb", "cccccc", "dddddd"];
const seeded = (s = 7) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const flat = () => 0;

/** A game under way, riders 5 m apart. */
function game(kind, n = 3, o = {}) {
    const g = new PartyGame({ kind, id: "game1", seconds: 60, lead: 1, rand: seeded(o.seed), ...o });
    for (let i = 0; i < n; i++) g.add(IDS[i], "R" + i, false);
    const bodies = new Map(IDS.map((id, i) => [id, { x: i * 5, y: 0, z: 0, vx: 0, vy: 0, vz: 10, grounded: true }]));
    const world = { ground: flat, body: (id) => bodies.get(id) || null };
    const run = (s, dt = 1 / 60) => { for (let t = 0; t < s - 1e-9; t += dt) g.step(dt, world); };
    run(1.05);
    return { g, world, run, bodies };
}

const wire = (m) => JSON.parse(JSON.stringify(m));

test("tag: passes, no tag-backs, and least time it wins", () => {
    const { g, run } = game("tag");
    assert.equal(g.phase, PHASE.play);
    const a = g.held, b = g.riders.find((r) => r !== a), c = g.riders.find((r) => r !== a && r !== b);
    assert.equal(g.pass(a.id, b.id), false, "not before the arm time");
    run(TAG.arm + 0.05);
    assert.equal(g.pass(b.id, a.id), false, "only the one who is it can tag");
    assert.equal(g.pass(a.id, a.id), false);
    assert.equal(g.pass(a.id, "zzzzzz"), false);
    assert.equal(g.pass(a.id, b.id), true);
    assert.equal(g.held, b);
    run(TAG.arm + 0.05);
    assert.equal(g.pass(b.id, a.id), false, "no tag-back");
    assert.equal(g.pass(b.id, c.id), true);
    run(60);
    assert.equal(g.phase, PHASE.over);
    const total = g.riders.reduce((s, r) => s + r.time, 0);
    assert.ok(Math.abs(total - 60) < 0.05, "every second was someone's: " + total);
    assert.equal(g.standings()[0], g.riders[g.winner]);
    assert.equal(g.riders[g.winner].time, Math.min(...g.riders.map((r) => r.time)));
    assert.equal(g.standings()[2], c);
});

test("the clock runs the same at 30, 60 and 144 steps a second", () => {
    for (const fps of [30, 60, 144]) {
        const { g, run } = game("tag");
        run(30, 1 / fps);
        assert.ok(Math.abs(g.clock - 30) < 0.1, fps + ": " + g.clock);
    }
});

test("someone in a menu cannot be tagged, and does not stay it for long", () => {
    const { g, run } = game("tag");
    const a = g.held, b = g.riders.find((r) => r !== a);
    run(1);
    g.setAway(b.id, true);
    assert.equal(g.pass(a.id, b.id), false);
    g.setAway(a.id, true);
    run(5.2);
    assert.ok(g.held !== a && g.held !== b, "handed to the one who is there");
});

test("leaving hands it on, and one rider left ends it", () => {
    const { g, run } = game("tag");
    const a = g.held;
    g.leave(a.id);
    assert.notEqual(g.held, a);
    assert.equal(g.active, 2);
    g.leave(g.held.id);
    run(0.1);
    assert.equal(g.phase, PHASE.over);
    assert.equal(g.short, true);
});

test("hot potato: burns down, takes lives, ends with one rider", () => {
    const { g, run } = game("potato", 4);
    let bursts = 0;
    for (let i = 0; i < 400 && g.phase !== PHASE.over; i++) {
        const n = g.eventN;
        run(0.5);
        bursts += g.events.filter((e) => e.n > n && e.kind === "burst").length;
    }
    assert.equal(g.phase, PHASE.over);
    assert.equal(g.active, 1);
    assert.ok(bursts >= 6 && bursts <= 7, "bursts " + bursts);
    const s = g.standings();
    assert.equal(s[0].i, g.winner);
    assert.deepEqual(s.slice(1).map((r) => r.place), [2, 3, 4]);
});

test("a throw lands on the rider it leads, and a dodge sends it back", () => {
    for (const fps of [30, 60, 144]) {
        for (const dodge of [false, true]) {
            const { g, run, bodies, world } = game("potato", 3);
            const a = g.held, b = g.riders.find((r) => r !== a);
            run(POTATO.hold + 0.05);
            const A = bodies.get(a.id), B = bodies.get(b.id);
            Object.assign(A, { x: 0, z: 0, vz: 20 });
            Object.assign(B, { x: 4, z: 18, vz: 24, vx: 2 });
            const o = { x: 0, y: 1.6, z: 0 };
            assert.ok(g.throwBall(a.id, [o.x, o.y, o.z], aimAt(o, A, B, flat), b.id));
            assert.equal(g.throwBall(a.id, [0, 0, 0], [0, 0, 0]), false, "one ball");
            if (dodge) B.vx = 10;
            const dt = 1 / fps;
            let hit = false;
            for (let t = 0; t < 2 && !hit && g.ball.state === BALL.fly; t += dt) {
                for (const q of [A, B]) { q.x += q.vx * dt; q.z += q.vz * dt; }
                g.step(dt, world);
                if (ballHits(g.ball, ballRadius(0), B)) hit = g.catchBall(b.id);
            }
            assert.equal(hit, !dodge, `${fps} fps, dodge ${dodge}`);
            if (dodge) {
                run(POTATO.home + 0.1);
                assert.equal(g.held, a);
                assert.equal(g.ball.state, BALL.held);
            }
        }
    }
});

test("the fuse never goes off in the air, and a clean catch buys time", () => {
    const { g, run, world } = game("potato");
    const a = g.held, b = g.riders.find((r) => r !== a);
    run(POTATO.hold + 0.05);
    g.ball.fuse = 0.1;
    g.throwBall(a.id, [0, 40, 0], [0, 0, 0], b.id);
    run(0.6);
    assert.equal(g.ball.state, BALL.fly);
    assert.ok(g.ball.fuse < 0);
    const before = g.ball.fuse;
    g.catchBall(b.id, true);
    assert.ok(Math.abs(g.ball.fuse - before - POTATO.clean) < 1e-9);
    assert.equal(g.canThrow(b.id), true, "a clean catch can go straight on");
    g.ball.fuse = -1;
    run(0.3);
    assert.equal(b.lives, POTATO.lives - 1);
});

// ------------------------------------------------------------------ the wire

test("a state survives the wire", () => {
    for (const kind of ["tag", "potato"]) {
        const { g, run } = game(kind);
        run(1);
        const st = readState(wire(packState(g, IDS[0], 1, 5)));
        assert.ok(st);
        const c = new PartyGame({ kind, id: "game1" }), link = { host: IDS[0], term: 1, n: 0 };
        assert.ok(applyState(c, link, st));
        assert.equal(c.holder, g.holder);
        assert.equal(c.epoch, g.epoch);
        assert.deepEqual(c.riders.map((r) => r.id), g.riders.map((r) => r.id));
        assert.ok(Math.abs(c.clock - g.clock) < 0.01);
        assert.equal(JSON.stringify(wire(packState(g, IDS[0], 1, 5))).includes("fuse"), false);
        assert.ok(JSON.stringify(packState(g, IDS[0], 1, 5)).length < 900);
    }
});

test("the fuse is not on the wire", () => {
    const { g } = game("potato");
    const m = packState(g, IDS[0], 1, 1);
    g.ball.fuse += 3;
    g.ball.len += 3;
    assert.deepEqual(packState(g, IDS[0], 1, 1), m);
});

test("old, repeated and out-of-order states change nothing", () => {
    const { g, run } = game("tag");
    const early = readState(wire(packState(g, IDS[0], 1, 1)));
    run(1);
    const it = g.held.id;
    g.pass(it, g.riders.find((r) => r.id !== it).id);
    const late = readState(wire(packState(g, IDS[0], 1, 2)));
    const c = new PartyGame({ kind: "tag", id: "game1" }), link = { host: IDS[0], term: 1, n: 0 };
    assert.ok(applyState(c, link, late));
    const h = c.holder;
    assert.equal(applyState(c, link, early), false);
    assert.equal(applyState(c, link, late), false);
    assert.equal(c.holder, h);
});

test("hostile states read as null or stay in bounds", () => {
    const { g } = game("potato");
    const good = () => wire(packState(g, IDS[0], 1, 5));
    const bad = [
        null, 7, "pt", [], {}, { t: "pt" },
        { ...good(), v: 2 }, { ...good(), g: "../x" }, { ...good(), g: 5 }, { ...good(), k: "chess" }, { ...good(), ph: 9 },
        { ...good(), r: [] }, { ...good(), r: "no" }, { ...good(), r: Array(9).fill(["aaaaaa", 1, 0, 0, 0, 0, 0]) },
        { ...good(), r: [["aaaaaa", 1], ["aaaaaa", 1]] }, { ...good(), r: [["<img>", 1]] }, { ...good(), r: [null] },
        { ...good(), id: "NOPE" }, { ...good(), b: null }, { ...good(), b: [1, 2] },
    ];
    for (const m of bad) assert.equal(readState(m), null, JSON.stringify(m)?.slice(0, 80));
    const wild = good();
    Object.assign(wild, { h: 1e9, e: "x", c: Infinity, hf: -4, n: NaN, ev: [[1, 99, 0, 0, 0], "x", [2, 1, 50, -9, 1e9], [-1, 1, 0, 0, 0]] });
    wild.b = Array(12).fill(1e300);
    wild.r[0] = [IDS[0], 1e9, 1e9, 255, -5, "x", 99];
    const st = readState(wild);
    assert.equal(st.holder, 2);
    assert.equal(st.epoch, 0);
    assert.equal(st.clock, 0);
    assert.deepEqual(st.events, [{ n: 2, kind: "it", a: 2, b: -1, x: 99 }]);
    assert.equal(st.riders[0].lives, 9);
    assert.equal(st.riders[0].immune, TAG.noBack);
    assert.ok(st.ball.vx <= 80 && st.ball.state <= 3);
});

test("only the host, or a later term, is followed", () => {
    const { g } = game("tag");
    const c = new PartyGame({ kind: "tag", id: "game1" }), link = { host: IDS[1], term: 2, n: 10 };
    const from = (id, tm, n) => readState(wire(packState(g, id, tm, n)));
    assert.equal(applyState(c, link, from(IDS[0], 1, 99)), false, "the old host");
    assert.equal(applyState(c, link, from(IDS[2], 2, 99)), false, "a rival of the same term");
    assert.equal(applyState(c, link, from("zzzzzz", 3, 1)), false, "someone who is not in the game");
    assert.equal(applyState(c, link, from(IDS[2], 5000, 1)), false, "a made-up term");
    assert.equal(applyState(c, link, from(IDS[1], 2, 11)), true);
    assert.equal(applyState(c, link, from(IDS[0], 2, 1)), true, "the lower id of two that took over");
    assert.equal(link.host, IDS[0]);
});

test("a rider's place in the list cannot change under a copy", () => {
    const { g } = game("tag");
    const c = new PartyGame({ kind: "tag", id: "game1" }), link = { host: IDS[0], term: 1, n: 0 };
    applyState(c, link, readState(wire(packState(g, IDS[0], 1, 1))));
    const m = wire(packState(g, IDS[0], 1, 2));
    m.r.reverse();
    assert.equal(applyState(c, link, readState(m)), false);
    assert.deepEqual(c.riders.map((r) => r.id), IDS.slice(0, 3));
});

test("claims: checked, judged once, and only from whoever may make them", () => {
    const { g, run, bodies } = game("tag");
    run(1);
    const body = (id) => bodies.get(id) || null;
    const a = g.held, b = g.riders.find((r) => r !== a), c = g.riders.find((r) => r !== a && r !== b);
    const claim = (id, o) => readClaim(wire({ t: "pc", id, g: "game1", ...o }));
    for (const m of [null, {}, { t: "pc" }, { t: "pc", id: a.id, g: "game1", k: "win" }, { t: "pc", id: a.id, g: "game1", k: "tag" },
        { t: "pc", id: a.id, g: "game1", k: "throw", p: [0, 0], v: [0, 0, 0] },
        { t: "pc", id: a.id, g: "game1", k: "throw", p: [0, 0, 0], v: [0, 1e9, 0] }]) assert.equal(readClaim(m), null);
    const e = g.epoch;
    assert.equal(judge(g, claim(c.id, { k: "tag", e, to: b.id }), body), false, "not it");
    assert.equal(judge(g, claim(a.id, { k: "tag", e: e - 1, to: b.id }), body), false, "an old epoch");
    assert.equal(judge(g, claim("zzzzzz", { k: "tag", e, to: b.id }), body), false, "a stranger");
    bodies.get(b.id).x = 500;
    assert.equal(judge(g, claim(a.id, { k: "tag", e, to: b.id, how: "touch" }), body), false, "too far to touch");
    bodies.get(b.id).x = bodies.get(a.id).x + 4;
    const ok = claim(a.id, { k: "tag", e, to: b.id, how: "touch" });
    assert.equal(judge(g, ok, body), true);
    assert.equal(judge(g, ok, body), false, "the same claim again");
    assert.equal(g.held, b);
    assert.equal(judge(g, claim(b.id, { k: "out" }), body), true);
    assert.notEqual(g.held, b);
});

test("a room over a bad link ends in step, with one holder throughout", () => {
    // 150 ms each way with up to 100 ms of jitter and one message in five lost.
    const rnd = seeded(99), dt = 1 / 60;
    const { g, world } = game("tag", 3, { seconds: 40 });
    const net = [];
    const post = (to, m) => { if (rnd() > 0.2) net.push({ at: now + 0.15 + rnd() * 0.1, to, m: wire(m) }); };
    let now = 0, n = 0, passes = 0;
    const copies = IDS.slice(1, 3).map((id) => ({ id, g: new PartyGame({ kind: "tag", id: "game1" }), link: { host: IDS[0], term: 1, n: 0 }, next: 0 }));
    for (let i = 0; now < 46; i++) {
        now += dt;
        g.step(dt, world);
        if (i % 10 === 0) for (const c of copies) post(c.id, packState(g, IDS[0], 1, ++n));
        for (let k = net.length - 1; k >= 0; k--) {
            if (net[k].at > now) continue;
            const { to, m } = net.splice(k, 1)[0];
            if (to === IDS[0]) { if (judge(g, readClaim(m), () => ({ x: 0, y: 0, z: 0 }))) passes++; }
            else { const c = copies.find((q) => q.id === to); applyState(c.g, c.link, readState(m)); }
        }
        // Whoever is it tags the next rider as soon as their own game lets them.
        const h = g.held;
        if (h && h.id === IDS[0] && g.heldFor > 2) g.pass(IDS[0], IDS[1]);
        for (const c of copies) {
            c.g.tick(dt, world);
            const me = c.g.held;
            if (!me || me.id !== c.id || c.g.heldFor < 1.5 || now < c.next) continue;
            const to = c.g.riders.find((r) => r.id !== c.id && c.g.canPass(c.id, r.id));
            if (!to) continue;
            c.next = now + 0.15;
            post(IDS[0], { t: "pc", id: c.id, g: "game1", k: "tag", e: c.g.epoch, to: to.id, how: "touch" });
        }
    }
    assert.ok(passes > 5, "passes over the wire: " + passes);
    for (const c of copies) {
        assert.equal(c.g.phase, PHASE.over);
        assert.equal(c.g.winner, g.winner);
        c.g.riders.forEach((r, i) => assert.ok(Math.abs(r.time - g.riders[i].time) < 0.02));
    }
});

test("the host leaves: the next one carries on from its copy", () => {
    const { g, run, world } = game("potato", 3);
    run(2);
    const copy = new PartyGame({ kind: "potato", id: "game1", rand: seeded(3) }), link = { host: IDS[0], term: 1, n: 0 };
    applyState(copy, link, readState(wire(packState(g, IDS[0], 1, 1))));
    assert.deepEqual(successors(copy, IDS[0], () => true), [IDS[1], IDS[2]]);
    copy.takeOver();
    copy.leave(IDS[0]);
    for (let i = 0; i < 60 * 200 && copy.phase !== PHASE.over; i++) copy.step(1 / 60, world);
    assert.equal(copy.phase, PHASE.over);
    assert.notEqual(copy.riders[copy.winner].id, IDS[0]);
});

test("a hit reported just after the host called a miss still counts, once, for the rider it was thrown at", () => {
    const { g, run, world } = game("potato", 3);
    run(4);
    while (g.ball.state !== BALL.held || g.heldFor < 1) g.step(1 / 60, world);
    const [to, other] = g.riders.filter((r) => r !== g.held), a = world.body(g.held.id);
    assert.ok(g.throwBall(g.held.id, [a.x, a.y + 1.7, a.z], [40, 1, 0], to.id));
    const e = g.epoch;
    while (g.ball.state === BALL.fly) g.step(1 / 60, world);
    assert.equal(g.epoch, e + 1);
    const claim = (id) => readClaim({ t: "pc", id, g: "game1", k: "catch", e, c: 0 });
    assert.equal(judge(g, claim(other.id), world.body), false);
    assert.equal(judge(g, claim(to.id), world.body), true);
    assert.equal(g.held, to);
    assert.equal(judge(g, claim(to.id), world.body), false);
});

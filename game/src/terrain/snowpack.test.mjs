import test from "node:test";
import assert from "node:assert/strict";
import { Snowpack } from "./snowpack.js";
import { cutTrack } from "./contact.js";
import { crustCover } from "./drifts.js";

const field = { texel: 0.04, stroke() {} };

test("flat base skims a plate, a loaded edge breaks through, the return pass finds powder", () => {
    const pack = new Snowpack();
    const pass = () => cutTrack(field, 0, -1, 0, 0, 0, 0, 0, false, 1, 1, false, false, pack);
    assert.equal(crustCover(0.35), 0);
    assert.equal(crustCover(0.90), 1);
    assert.equal(pack.load(0, 0, 1, 0.52, 0.02), 0);
    const skim = pass();
    const crack = pack.load(0, 0, 1, 0.9, 0.02);
    assert.ok(crack > 0 && crack <= 1);
    const depth = pass();
    assert.ok(depth > 4 * skim);
    assert.equal(pack.load(0, 0, 1, 0.9, 1), 0);
    assert.equal(pack.load(0, 0, 1, 0.52, 1), 0);
    assert.equal(pass(), depth);
    pack.reset();
    assert.equal(pack.load(0, 0, 1, 0.52, 1), 0);
    assert.equal(pass(), skim);
});

test("skid throws to the loaded side, carries through stops and cuts down on recrossing", () => {
    const pack = new Snowpack();
    pack.enabled = true;
    const skid = () => cutTrack(field, 0, -2, 0, 2, -1.1, 0, 0, false, 1, 1, false, false, pack);
    skid();
    const bank = pack.height(1, 0);
    assert.ok(bank > 0.035 && bank <= 0.085);
    assert.ok(pack.height(-1, 0) < bank / 4);
    for (let i = 0; i < 40; i++) skid();
    assert.equal(pack.height(1, 0), bank);
    assert.equal(pack.height(0, 0), 0);
    pack.follow(2, -15);
    assert.equal(pack.height(1, 0), bank);
    cutTrack(field, 0, 0, 2, 0, Math.PI / 2, 0, 0, false, 1, 1, false, false, pack);
    assert.equal(pack.height(1, 0), 0);
});

test("no frame seams, repeated cracks or cadence-dependent berm mass", () => {
    const samples = [];
    for (const hz of [30, 60, 144]) {
        const pack = new Snowpack();
        pack.enabled = true;
        let events = 0;
        for (let i = 1; i <= hz; i++) {
            const z = 18 * i / hz;
            if (pack.load(0, z, 1, 0.92, 1 / hz)) events++;
            cutTrack(field, 0, z - 18 / hz, 0, z, -1.1, 0, 0, false, 1, 1, false, false, pack);
        }
        assert.equal(events, 1);
        let mass = 0;
        for (let i = 1; i < 90; i++) {
            const height = pack.height(1, i / 5);
            assert.ok(height > 0.025, String([hz, i, height]));
            mass += height;
        }
        samples.push(mass);
    }
    assert.ok(Math.max(...samples) / Math.min(...samples) < 1.02);
});

test("wrapping clears stale snow in both directions and another field is isolated", () => {
    for (const [x, z] of [[48, 0], [-48, 0], [0, 48], [0, -48], [0, 200]]) {
        const pack = new Snowpack();
        pack.enabled = true;
        pack.sweep(-2, -1, -2, 1, 0.7, 0.045, 1);
        assert.ok(pack.height(-1, 0) > 0);
        assert.equal(new Snowpack().height(-1, 0), 0);
        assert.equal(pack.height(-1, 80), 0);
        pack.follow(x, z);
        pack.follow(0, 0);
        assert.equal(pack.height(-1, 0), 0);
    }
});

test("the controller reports one crack to audio, debits glide and writes a rideable shoulder", async () => {
    const { registerHooks } = await import("node:module");
    const hooks = registerHooks({
        resolve(s, context, next) {
            return next(s.startsWith("@babylonjs/") && !s.endsWith(".js") ? s + ".js" : s, context);
        },
        load(url, context, next) {
            return url.includes(".wgsl") ? { format: "module", shortCircuit: true, source: 'export default ""' } : next(url, context);
        },
    });
    try {
        const { CharacterController } = await import("../character/controller.js");
        const { SnowContact } = await import("../character/snowContact.js");
        const { powderDepth } = await import("./drifts.js");
        const { groomSD } = await import("./groom.js");
        const rig = { chaseYaw: 0, addTrauma() {} };
        let x = 0;
        while (x < 5000 && (powderDepth(x, 0) < 0.92 || groomSD(x, 0) < 5)) x++;
        assert.ok(x < 5000);
        for (const hz of [30, 60, 144]) {
            const pack = new Snowpack();
            const deform = { ...field, snowpack: pack };
            const ch = new CharacterController({
                deform,
                heightAt: (x, z) => pack.height(x, z),
                normalAt: (x, z, n) => n.set(0, 1, 0),
            });
            const contact = new SnowContact(ch, deform);
            ch.tracks = { sense() {}, inTrack: false, crossed: 0 };
            ch.position.set(x, 0, 0);
            ch.facing = 0;
            ch.velocity.z = ch.speed = 12;
            ch.update(1 / hz, rig);
            assert.equal(ch.crust, 0);
            assert.equal(ch.crustBreak, 0);
            pack.enabled = true;
            ch.update(1 / hz, rig);
            contact.update(1 / hz);
            assert.equal(ch.crust, 1);
            const skim = ch.snowDrag;
            ch.facing = -1.2;
            ch.carve = 0.8;
            ch.update(1 / hz, rig);
            contact.update(1 / hz);
            assert.ok(ch.crustBreak > 0.5 && ch.crustBreak <= 1);
            assert.ok(ch.snowDrag > skim);
            assert.ok(pack.hasBerms);
            ch.update(0, rig);
            assert.equal(ch.crustBreak, 0);
        }
    } finally {
        hooks.deregister();
    }
});

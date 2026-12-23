import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { PlacementWindow } from "./placementWindow.js";
import { Park, pipeHeight, PIPE_LIP } from "../terrain/park.js";

registerHooks({
    resolve(spec, context, next) {
        return next(spec.startsWith("@babylonjs/") && !spec.endsWith(".js") ? spec + ".js" : spec.replace(/\?raw$/, ""), context);
    },
    load(url, context, next) {
        return url.endsWith(".wgsl") ? { format: "module", source: "export default \"\";", shortCircuit: true } : next(url, context);
    },
});
const { Night, pylonAt, spotFor, fillLights } = await import("./night.js");
const { MAX_SPELL_LIGHTS } = await import("../spells/spellLights.js");

function fixture() {
    const n = Object.create(Night.prototype);
    Object.assign(n, { park: new Park(), pylons: new Map(), extra: [], only: null,
        _pylonWindow: new PlacementWindow(), _spotBounds: [NaN, NaN, NaN, NaN], _spots: [], _keep: new Set(),
        terrain: { heightAt: (x, z) => x * 0.01 - z * 0.27, heightfield: { covers: () => true, cpuVersion: 1 } },
        _raise() { this._towers = false; }, _rebuild() { this._towers = false; } });
    return n;
}

function uncachedKeys(n, rider) {
    const keys = new Set(), hf = n.terrain.heightfield;
    for (let j = Math.floor((rider.z - 90) / 70); j <= Math.floor((rider.z + 260) / 70); j++) {
        for (let i = Math.floor((rider.x - 160) / 56); i <= Math.floor((rider.x + 160) / 56); i++) {
            const p = pylonAt(i, j, n.park);
            if (p && hf.covers(p.x, p.z)) keys.add(p.key);
        }
    }
    for (const k of n.park.featuresIn(rider.x - 160, rider.z - 90, rider.x + 160, rider.z + 260)) {
        for (const p of [spotFor(k), ...fillLights(k)]) {
            if (hf.covers(p.x, p.z) && hf.covers(p.tx, p.tz)) keys.add(p.key);
        }
    }
    for (const p of n.extra) if (p.z >= rider.z - 90 && p.z <= rider.z + 420 && hf.covers(p.x, p.z)) keys.add(p.key);
    return [...keys];
}

test("cached night placement preserves order and membership at both window edges and teleports", () => {
    const n = fixture();
    const reference = new Map();
    const compare = (rider) => {
        const wanted = new Set(uncachedKeys(n, rider));
        // The original streaming map keeps existing insertion order and appends
        // new towers before pruning. Equal-distance lamp ties depend on it.
        for (const key of wanted) if (!reference.has(key)) reference.set(key, true);
        for (const key of reference.keys()) if (!wanted.has(key)) reference.delete(key);
        assert.deepEqual([...n.pylons.keys()], [...reference.keys()], `${rider.x},${rider.z}`);
    };
    n.extra.push({ key: "custom", x: 20, z: 200, h: 8 });
    for (const [x, z] of [[0, 0], [0.1, 0.1], [9, 19], [9.01, 20.01], [47.99, 119.99], [48, 120], [-400, -200], [1400, 6500], [0, 200]]) {
        const rider = { x, z };
        n._place(rider);
        compare(rider);
    }
    // Newly covered terrain must be admitted even without a cell crossing.
    n.terrain.heightfield.covers = (x) => x < 0;
    n._place({ x: 0, z: 200 });
    compare({ x: 0, z: 200 });
    n.terrain.heightfield.covers = () => true;
    n.terrain.heightfield.cpuVersion++;
    n._place({ x: 0, z: 200 });
    compare({ x: 0, z: 200 });
});

test("stage overrides and tower LOD hysteresis still work without window motion", () => {
    const n = fixture(), stage = { key: "stage", x: 0, z: 0, h: 8 };
    n.only = [stage]; n._place({ x: 0, z: 0 });
    assert.deepEqual([...n.pylons.values()], [stage]);
    n.only = null;
    n._place({ x: 0, z: 200 });
    assert.deepEqual([...n.pylons.keys()], uncachedKeys(n, { x: 0, z: 200 }));
    const p = [...n.pylons.values()][0];
    p.far = 0;
    n._place({ x: p.x, z: p.z + 40 });
    assert.equal(p.far, 0, "8 m hysteresis keeps the near tower");
    n._place({ x: p.x, z: p.z + 43 });
    assert.equal(p.far, 1);
    n._place({ x: p.x, z: p.z + 35 });
    assert.equal(p.far, 1);
    n._place({ x: p.x, z: p.z + 33 });
    assert.equal(p.far, 0);
});

test("bounded light selection equals stable sorting with occupied pool slots and ties", () => {
    for (const occupied of [0, 3, MAX_SPELL_LIGHTS]) {
        const n = fixture(), added = [];
        n.pylons.clear();
        const data = Array.from({ length: 30 }, (_, i) => ({ key: i, x: i % 2 ? 10 : -10, z: 22 + Math.floor(i / 2) * 5,
            h: 10, ly: 12, dir: [0, -1, 0], power: 1 }));
        for (const p of data) n.pylons.set(p.key, p);
        n.lights = { count: occupied, add(...v) { added.push(v); } };
        n._nearest = Array.from({ length: MAX_SPELL_LIGHTS + 1 }, () => ({ d: 0, p: null }));
        n._snow = () => {}; n.amount = 1; n._daySun = 20;
        const camera = { getViewMatrix: () => ({ m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }) };
        n._light(1 / 60, camera, { x: 0, z: 0 });
        const near = data.map((p) => ({ p, d: Math.hypot(p.x, p.z - 22) })).filter((v) => v.d < 140).sort((a, b) => a.d - b.d);
        const count = Math.min(MAX_SPELL_LIGHTS - occupied, near.length), cut = near[count]?.d ?? 140;
        const expected = near.slice(0, count).filter(({ d }) => {
            const t = Math.min(1, Math.max(0, (cut - d) / Math.max(8, cut * 0.25)));
            return t * t * (3 - 2 * t) > 0.001;
        });
        assert.deepEqual(added.map((v) => [v[0], v[2]]), expected.map(({ p }) => [p.x, p.z]));
    }
});

test("deck lamps aim inside their throw, off the lip and outside lift corridors", () => {
    const n = fixture();
    n.terrain.heightAt = (x, z) => pipeHeight(x, z) - z * 0.27;
    let pipes = 0, jumps = 0, lit = 0;
    for (const f of n.park.featuresIn(-1100, 120, 1100, 6000)) {
        const fill = fillLights(f);
        assert.deepEqual(fill, fillLights(f));
        for (const s of fill) assert.ok(Math.abs(s.x - Math.round(s.x / 56) * 56) >= 6.8);
        if (f.pipe) {
            pipes++;
            const lights = [spotFor(f), ...fill].sort((a, b) => a.z - b.z);
            assert.equal(new Set(lights.map((p) => p.key)).size, 4);
            for (const s of lights) {
                assert.ok(Math.abs(s.x - f.x) > PIPE_LIP + 5);
                assert.ok(Math.abs(s.tx - f.x) < 4 && s.tz > s.z && s.tz < f.z + f.L);
                n._ground(s);
                assert.ok(s.len / 1.15 < 34);
            }
        } else if (f.line && !f.runout && f.n % 2 && !f.rail) {
            jumps++;
            for (const s of fill) {
                lit++;
                assert.ok(Math.abs((s.x - f.x) * f.dz - (s.z - f.z) * f.dx) > f.W * 0.5 + 4);
                assert.ok(Math.abs(s.tz - f.z - f.L * f.dz) < 1e-6);
            }
        } else if (f.runout || !f.line) assert.deepEqual(fill, []);
    }
    assert.ok(pipes > 100 && jumps > 100 && lit / jumps > 0.9, JSON.stringify({ pipes, jumps, lit }));
});

test("unbuilt or hidden lamps cannot knock a rider down", () => {
    const n = fixture();
    const t = { x: 1, z: 10, ly: 12, spot: true };
    n.amount = 1;
    n.pylons.set("test", t);
    let crashes = 0;
    const ch = {
        position: { x: 1.1, y: 2, z: 10 }, velocity: { x: -12, z: 0 }, facing: 0,
        crash() { crashes++; },
    };
    n.collide(ch);
    n.poles = { mesh: { isVisible: true } };
    n.collide(ch);
    t.kit = {};
    n.poles.mesh.isVisible = false;
    n.collide(ch);
    assert.equal(crashes, 0);
    n.poles.mesh.isVisible = true;
    n.collide(ch);
    assert.equal(crashes, 1);
});

test("a passed tower still lights the takeoff ahead with just one pool slot", () => {
    const n = fixture(), added = [];
    n.pylons.set("takeoff", { x: 10, z: -10, ly: 12, tx: 0, tz: 12, spread: 1.65, spot: true, dir: [0, -1, 0] });
    n.pylons.set("side", { x: 24, z: 22, ly: 12, dir: [0, -1, 0] });
    n.lights = { count: MAX_SPELL_LIGHTS - 1, add(...v) { added.push(v); } };
    n._nearest = Array.from({ length: MAX_SPELL_LIGHTS + 1 }, () => ({ d: 0, p: null }));
    n._snow = () => {};
    n.amount = 1;
    n._daySun = 20;
    n._light(1 / 60, { getViewMatrix: () => ({ m: { 2: 0, 10: 1 } }) }, { x: 0, z: 0 });
    assert.equal(added.length, 1);
    assert.equal(added[0][0], 10);
});

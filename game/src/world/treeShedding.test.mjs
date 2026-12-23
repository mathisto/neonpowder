import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDecor } from "./treeMesh.js";
import { TreeShedding } from "./treeShedding.js";
import { TreePiles } from "../terrain/treePiles.js";

const tree = { x: 2, z: 1 };

test("a bough sheds once per contact, keeps its deficit across streaming, and reloads only in snow", () => {
    for (const hz of [30, 60, 144]) {
        const gate = new TreeShedding();
        assert.equal(gate.take(tree, 0.5), 0.5);
        for (let i = 1; i < hz * 2; i++) {
            gate.update(1 / hz, 0);
            assert.equal(gate.take(tree, 1), 0);
        }
        gate.update(60, 0);
        assert.equal(gate.take({ ...tree }, 1), 0.5);
        gate.update(60, 0);
        assert.equal(gate.take(tree, 1), 0);
        for (let i = 0; i < 45 * hz; i++) gate.update(1 / hz, 1);
        assert.ok(Math.abs(gate.take(tree, 1) - 0.5) < 1e-8);
        for (let i = 1; i < 9; i++) gate.take({ x: tree.x + i, z: tree.z }, 1);
        const active = new Float32Array(16);
        gate.write(active, tree, new Float32Array(4));
        assert.deepEqual([active[0], active[4], active[8], active[12]], [2, 3, 4, 5]);
    }
});

test("a trunk impact releases the remainder of a brush without another full packet", () => {
    const gate = new TreeShedding();
    const first = gate.take(tree, 0.6);
    gate.update(0.1, 0);
    const rest = gate.take(tree, 1, 0, true);
    assert.equal(first + rest, 1);
    assert.equal(gate.take(tree, 1, 0, true), 0);
});

test("tree deposits arrive with clods, hold a smooth rideable crown and persist on return", () => {
    for (const hz of [30, 60, 144]) {
        const piles = new TreePiles();
        piles.drop(1, 6.35, 1, 1, 0, 1, () => 0);
        for (let i = 0; i < hz; i++) piles.update(1 / hz, tree);
        assert.ok(piles.height(2, 1) < 1e-6);
        for (let i = 0; i < hz; i++) piles.update(1 / hz, tree);
        const peak = piles.height(2, 1);
        assert.ok(Math.abs(peak - 0.19) < 1e-6);
        assert.ok(piles.height(2.4, 1) < peak);
        assert.ok(piles.height(3.049, 1) < 1e-7);
        assert.equal(piles.height(3.1, 1), 0);
        piles.update(60, { x: 100, z: 1 });
        assert.equal(piles.count, 0);
        piles.update(0, tree);
        assert.equal(piles.height(2, 1), peak);
        for (let i = 0; i < 12; i++) piles.drop(4 + i, 2, 1, 0, 0, 1, () => 0);
        piles.update(5, tree);
        assert.equal(piles.count, 8);
        assert.equal(piles.height(2, 1), peak);
    }
});

test("only real glass detaches, a trunk blow releases more and snowfall never rehangs it", () => {
    const state = new TreeShedding(), t = { ...tree, decor:1, yaw:.73 };
    state.take({x:-1,z:3},1);
    assert.equal(state.drops.length,0);
    state.take(t,.3,.4);
    const first = state.drops[0].k;
    assert.ok(first && !(first & (first-1)));
    state.update(.11,0);
    state.take(t,1,.5,true);
    const mask = state.drops[0].k;
    assert.ok(mask & first);
    assert.equal(state.drops[0].at,0);
    const g = buildDecor(0), balls = new Set();
    for (let i=0; i<g.aux.length/4; i++) {
        if (g.aux[i*4] !== 5) continue;
        const bough = g.anchor[i*3+2];
        if (mask & (1 << (bough-3))) {
            assert.ok(g.aux[i*4+2] > 0);
            balls.add(bough);
        }
    }
    assert.equal(balls.size,5);
    state.update(180,1);
    state.take(t,1,1,true);
    const data = new Float32Array(16);
    state.write(data,t,null,state.drops);
    assert.equal(data[3],mask);
    assert.ok(data[2] >= 180);
    for (let x=4; x<60; x++) state.take({...t,x},1,0,true);
    assert.equal(state.drops.length,32);
});

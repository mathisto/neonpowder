import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTree } from './treeMesh.js';

test('near snow pillows and their shadow proxies are closed outward volumes', () => {
    for (const lod of [0, 2]) {
        const mesh = buildTree(lod), edges = new Map();
        let triangles = 0, volume = 0;
        const isCap = (v) => mesh.part[v] > 1.5 && mesh.part[v] < 2.5;
        const point = (v) => [mesh.positions[v * 3], mesh.part[v] - 2, mesh.positions[v * 3 + 1]];
        for (let i = 0; i < mesh.indices.length; i += 3) {
            const tri = mesh.indices.slice(i, i + 3);
            if (!isCap(tri[0])) continue;
            assert.ok(tri.every(isCap), 'a pillow does not join a needle card');
            triangles++;
            const [a, b, c] = tri.map(point);
            volume += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
            for (let j = 0; j < 3; j++) {
                const a = tri[j], b = tri[(j + 1) % 3], key = a < b ? `${a}:${b}` : `${b}:${a}`;
                const edge = edges.get(key) || [0, 0];
                edge[0]++; edge[1] += a < b ? 1 : -1;
                edges.set(key, edge);
            }
        }
        assert.ok(triangles > 0);
        assert.ok(volume > 0, 'outward winding encloses positive volume');
        for (const [count, direction] of edges.values()) {
            assert.equal(count, 2, 'no open rim');
            assert.equal(direction, 0, 'neighbor faces have opposite edge directions');
        }
    }
});

test('middle trees keep their inexpensive cards and generated geometry repeats', () => {
    const middle = buildTree(1);
    assert.ok(middle.part.every((p) => p === 0 || p === 1 || p === 3));
    assert.deepEqual(buildTree(0), buildTree(0));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Geometry is pure, but shapes.js also imports the browser renderer.
// Load the real generator and its actual random-stream function without it.
const shapes = readFileSync(new URL('./shapes.js', import.meta.url), 'utf8');
const random = shapes.slice(shapes.indexOf('export function rng'), shapes.indexOf('/** Area-weighted'));
const coat = readFileSync(new URL('./coat.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '');
const { layCoat, HAIR } = await import('data:text/javascript,' + encodeURIComponent(random + coat));
const patch = (length) => ({
    position: [0, 0, 0, 1, 0, 0, 0, 0, 1], normal: [0, 127, 0, 0, 127, 0, 0, 127, 0],
    flow: [255, 127.5, 127.5, 128, 255, 127.5, 127.5, 128, 255, 127.5, 127.5, 128],
    coat: [length * 510, 190, 0, length * 510, 190, 0, length * 510, 190, 0],
    color: [128, 128, 128, 140, 128, 128, 128, 140, 128, 128, 128, 140],
    skin: [1, 1, 1, 255, 0, 0, 1, 1, 1, 255, 0, 0, 1, 1, 1, 255, 0, 0], index: [0, 2, 1],
});

test('fine undercoat lies close to the hide, with full coverage and repeatable skinning', () => {
    const out = layCoat(patch(0.03), 96);
    assert.deepEqual(out, layCoat(patch(0.03), 96));
    for (const stream of Object.values(out)) assert.ok(stream.every(Number.isFinite));
    for (let i = 0; i < out.position.length; i += 12) {
        const width = Math.hypot(...out.position.slice(i, i + 3).map((v, k) => v - out.position[i + 3 + k]));
        assert.ok(width > 0.02 && width < 0.045, 'short locks keep enough width to cover stretched hide');
        for (let j = i; j < i + 12; j += 3) assert.ok(out.position[j + 1] > -0.006 && out.position[j + 1] < 0.025, 'bounded short-hair stand-off');
    }
    for (let i = 0; i < out.surf.length; i += 4) assert.ok(out.surf[i + 2] > HAIR && out.surf[i + 2] < HAIR + 0.1, 'beauty/depth/shadow keep recognizing hair');
    for (let i = 0; i < out.skin.length; i += 3) {
        assert.equal(out.skin[i], 1 + 64 + 4096);
        assert.equal(out.skin[i + 1], 1);
        assert.equal(out.skin[i + 2], 0);
    }
});

test('long mane retains its original material code and free silhouette', () => {
    const out = layCoat(patch(0.3), 96);
    for (let i = 2; i < out.surf.length; i += 4) assert.equal(out.surf[i], HAIR);
    assert.ok(out.position.some((v, i) => i % 3 === 1 && v > 0.08));
});

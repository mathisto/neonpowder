/**
 * Models made in Blender (art/lib/npart.py writes them).
 *
 * `<name>.npm` in public/models: "NPMZ" and a gzip-compressed NPM1 payload.
 * Raw NPM1 remains readable for development exports. NPM1 holds the
 * length of a JSON header, the
 * header, then the arrays it lists. A file holds one or more parts (levels of
 * detail, or pieces), each with position, normal, uv, index and whatever else
 * the model needs (bone weights, material slots). Vectors are stored as 16-bit
 * steps over their range and come out as Float32Array.
 *
 * `<name>.webp`, if there is one: normal x and y in red and green, occlusion
 * in blue. Load it with `loadMaps`.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";

const TYPES = { f32: Float32Array, i8: Int8Array, i16: Int16Array, u16: Uint16Array, u8: Uint8Array, u32: Uint32Array };

/** Lossless transport envelope, decoded once behind the loading screen. */
export async function unpackModel(buf) {
    const bytes = new Uint8Array(buf);
    if (bytes[0] !== 78 || bytes[1] !== 80 || bytes[2] !== 77 || bytes[3] !== 90) return buf;
    const stream = new Blob([bytes.subarray(4)]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream).arrayBuffer();
}

/**
 * @param {ArrayBuffer} buf
 * @returns {{ meta: any, parts: Record<string, Record<string, any>> }}
 */
export function parseModel(buf) {
    const bytes = new Uint8Array(buf);
    if (String.fromCharCode(...bytes.subarray(0, 4)) !== "NPM1") throw new Error("not a model file");
    const n = new DataView(buf).getUint32(4, true);
    const head = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + n)));
    const parts = {};
    for (const [name, streams] of Object.entries(head.parts)) {
        const p = (parts[name] = {});
        for (const [k, s] of Object.entries(streams)) {
            const raw = new TYPES[s.type](buf, 8 + n + s.at, s.count * s.items);
            if (k === "index") { p[k] = raw; continue; }
            const out = new Float32Array(raw.length);
            for (let i = 0; i < out.length; i++) {
                const c = i % s.items;
                out[i] = raw[i] * (s.scale ? s.scale[c] : 1) + (s.base ? s.base[c] : 0);
            }
            p[k] = out;
        }
    }
    return { meta: head.meta, parts };
}

const loaded = new Map();
/** One fetch per model, however many ask. */
export function loadModel(name) {
    if (!loaded.has(name)) {
        loaded.set(name, fetch(`${import.meta.env.BASE_URL}models/${name}.npm`).then((r) => {
            if (!r.ok) throw new Error(`model ${name}: ${r.status}`);
            return r.arrayBuffer();
        }).then(unpackModel).then(parseModel));
    }
    return loaded.get(name);
}

const maps = new Map();
/** The model's packed map, mipmapped; one however many ask. Resolves once it is on the GPU. */
export function loadMaps(name, scene) {
    if (!maps.has(name)) maps.set(name, new Promise((ok, fail) => {
        const t = new Texture(`${import.meta.env.BASE_URL}models/${name}.webp`, scene, {
            samplingMode: Texture.TRILINEAR_SAMPLINGMODE, gammaSpace: false,
            // Babylon 9.40 leaves the smaller mips of a file loaded behind the loading
            // screen black, so the map would vanish with distance: make them again.
            onLoad: () => {
                const e = scene.getEngine();
                e.generateMipmaps(t.getInternalTexture());
                e.flushFramebuffer();
                ok(t);
            },
            onError: (m) => fail(new Error(`maps ${name}: ${m}`)),
        });
        t.anisotropicFilteringLevel = 8;
    }));
    return maps.get(name);
}

/** A mesh from one part; streams that Babylon has no name for keep their own. */
export function modelMesh(name, part, scene) {
    const m = new Mesh(name, scene);
    for (const [k, v] of Object.entries(part)) {
        if (k !== "index") m.setVerticesData(k === "uv" ? VertexBuffer.UVKind : k, v, false, v.length / (part.position.length / 3));
    }
    m.setIndices(part.index);
    return m;
}

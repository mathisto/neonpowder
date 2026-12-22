/**
 * Models made in Blender (art/lib/npart.py writes them).
 *
 * `<name>.npm` in public/models: "NPM1", the length of a JSON header, the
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
        }).then(parseModel));
    }
    return loaded.get(name);
}

/**
 * Babylon draws the smaller levels in the frame's own command buffer. Behind the
 * loading screen that buffer is refused (its canvas texture has expired), and the
 * levels stay empty: draw them again in a buffer of their own.
 */
function mips(t) {
    const hw = t.getInternalTexture()._hardwareTexture;
    t.getScene().getEngine()._textureHelper?.generateMipmaps(hw, hw.underlyingResource.mipLevelCount);
}

/** The model's packed map, mipmapped. Resolves once it is on the GPU. */
export function loadMaps(name, scene) {
    return new Promise((ok, fail) => {
        const t = new Texture(`${import.meta.env.BASE_URL}models/${name}.webp`, scene, {
            samplingMode: Texture.TRILINEAR_SAMPLINGMODE, gammaSpace: false,
            onLoad: () => { mips(t); ok(t); }, onError: (m) => fail(new Error(`maps ${name}: ${m}`)),
        });
        t.anisotropicFilteringLevel = 8;
    });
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

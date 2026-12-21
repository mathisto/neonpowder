/**
 * Draws the park's rails: one merged mesh of steel bars on posts, rebuilt when
 * the set of nearby rails changes (every few seconds at speed). Lit by the
 * board's shader in prop mode, and it casts shadows like the board does.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Color3 } from "@babylonjs/core/Maths/math.color";

import { S } from "../core/settings.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";
import { whenReady } from "../core/gpuUtil.js";

const BAR = 0.045; // half-width of the rail bar, metres
const POST = 0.03;
/** A box: half-width and half-thickness of its slide surface, and its legs. */
const BOX_W = 0.26;
const BOX_T = 0.06;
const BOX_LEG = 0.08;

export class RailMeshes {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../render/shadows.js").ShadowSystem} shadows
     * @param {import("./park.js").Park} park
     */
    constructor(scene, sky, shadows, park) {
        this.scene = scene;
        this.sky = sky;
        this.park = park;
        this._version = -1;

        this.mesh = new Mesh("rails", scene);
        this.mesh.renderingGroupId = 1;
        this.mesh.alwaysSelectAsActiveMesh = true;
        this.mesh.doNotSyncBoundingInfo = true;
        this._apply([], [], []);

        this.material = new ShaderMaterial(
            "rails", scene, { vertex: "board", fragment: "board" },
            {
                attributes: ["position", "normal"],
                uniforms: [
                    "world", "viewProjection", "cameraPos", "sunDir", "sunRadiance",
                    "shR", "ambientIntensity", "topColor", "stripeColor", "propMode", "glow", "glowColor",
                    ...SPELL_LIGHT_UNIFORMS,
                ],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        this.material.backFaceCulling = true;
        this.material.setColor3("topColor", new Color3(0.02, 0.80, 0.96)); // powder-coated cyan, matching the dye
        this.material.setColor3("stripeColor", new Color3(0.02, 0.80, 0.96));
        this.material.setFloat("propMode", 1);
        // Warm amber LED, a shade off the yellow paint so it reads as light.
        this.material.setColor3("glowColor", new Color3(0.10, 0.90, 1.0)); // neon cyan
        this.mesh.material = this.material;

        shadows.registerCaster(this.mesh, (c) => new ShaderMaterial(
            "railsDepth" + c, scene, { vertex: "boardDepth", fragment: "terrainDepth" },
            {
                attributes: ["position"],
                uniforms: ["world", "lightViewProjection"],
                shaderLanguage: ShaderLanguage.WGSL,
                defines: ["BOARD_CASCADE " + c],
            }
        ));
    }

    /** @param {import("../render/depthPass.js").DepthPass} depth */
    registerPrepass(depth) {
        this.prepassMat = new ShaderMaterial(
            "railsPrepass", this.scene, { vertex: "boardPrepass", fragment: "prepass" },
            {
                attributes: ["position"],
                uniforms: ["world", "viewProjection"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        depth.registerCaster(this.mesh, this.prepassMat);
    }

    async warmUp() {
        await whenReady(this.material, "rails", [this.mesh, false]);
    }

    update(cameraPos) {
        if (this.park.version !== this._version) {
            this._version = this.park.version;
            this._rebuild();
        }
        const m = this.material;
        m.setVector3("cameraPos", cameraPos);
        m.setVector3("sunDir", this.sky.sunDir);
        m.setColor3("sunRadiance", this.sky.sunRadiance);
        m.setArray4("shR", this.sky.sh);
        m.setFloat("ambientIntensity", S.ambientIntensity);
    }

    _rebuild() {
        const pos = [], nrm = [], idx = [];
        for (const r of this.park.rails.values()) {
            // The bar, one box per segment of a kinked or rainbow rail: its
            // top is the rail line the rider stands on. A box is a wide slab
            // on wider legs.
            const hw = r.box ? BOX_W : BAR, hh = r.box ? BOX_T : BAR;
            for (let i = 0; i < r.n; i++) {
                box(pos, nrm, idx, r.xs[i], r.ys[i] - hh, r.zs[i], r.xs[i + 1], r.ys[i + 1] - hh, r.zs[i + 1], hw, hh);
            }
            const post = r.box ? BOX_LEG : POST;
            for (const [x, y, z, g] of r.posts) {
                box(pos, nrm, idx, x, y - hh * 2, z, x, g, z, post, post);
            }
        }
        this._apply(pos, nrm, idx);
    }

    _apply(pos, nrm, idx) {
        if (!idx.length) {
            // Babylon wants at least one triangle; a degenerate one draws nothing.
            pos = [0, -1e4, 0, 0, -1e4, 0, 0, -1e4, 0];
            nrm = [0, 1, 0, 0, 1, 0, 0, 1, 0];
            idx = [0, 1, 2];
        }
        const vd = new VertexData();
        vd.positions = pos;
        vd.normals = nrm;
        vd.indices = idx;
        vd.applyToMesh(this.mesh, true);
    }
}

/**
 * A box along the segment A-B with half-sizes hw (side) and hh (up), flat
 * shaded: 24 vertices, 12 triangles.
 */
function box(pos, nrm, idx, ax, ay, az, bx, by, bz, hw, hh) {
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l; dy /= l; dz /= l;
    // Side axis: horizontal, across the segment (or world X for a vertical one).
    let sx = dz, sy = 0, sz = -dx;
    let sl = Math.hypot(sx, sz);
    if (sl < 1e-4) { sx = 1; sz = 0; sl = 1; }
    sx /= sl; sz /= sl;
    // Up axis completes the frame: d x s.
    const ux = dy * sz - dz * sy, uy = dz * sx - dx * sz, uz = dx * sy - dy * sx;

    const c = (t, a, b) => [
        (t ? bx : ax) + sx * a * hw + ux * b * hh,
        (t ? by : ay) + sy * a * hw + uy * b * hh,
        (t ? bz : az) + sz * a * hw + uz * b * hh,
    ];
    const face = (p0, p1, p2, p3, n) => {
        const base = pos.length / 3;
        for (const p of [p0, p1, p2, p3]) {
            pos.push(p[0], p[1], p[2]);
            nrm.push(n[0], n[1], n[2]);
        }
        // Both windings would need checking per face; emit both so culling
        // can never hide a side.
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    };
    const S = [sx, sy, sz], U = [ux, uy, uz], D = [dx, dy, dz];
    const neg = (v) => [-v[0], -v[1], -v[2]];
    face(c(0, -1, 1), c(1, -1, 1), c(1, 1, 1), c(0, 1, 1), U);
    face(c(0, -1, -1), c(0, 1, -1), c(1, 1, -1), c(1, -1, -1), neg(U));
    face(c(0, 1, -1), c(0, 1, 1), c(1, 1, 1), c(1, 1, -1), S);
    face(c(0, -1, -1), c(1, -1, -1), c(1, -1, 1), c(0, -1, 1), neg(S));
    face(c(1, -1, -1), c(1, 1, -1), c(1, 1, 1), c(1, -1, 1), D);
    face(c(0, -1, -1), c(0, -1, 1), c(0, 1, 1), c(0, 1, -1), neg(D));
}

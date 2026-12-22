/**
 * The snowboard: a procedural mesh placed under the rider's feet each frame.
 *
 * Geometry is built once at load: a top and a base surface over a sidecut
 * outline with rounded ends, nose and tail kicked up, joined by a thin side
 * wall. The controller owns the board's attitude (`boardNormal`, `facing`,
 * `edge`); this file only turns that into a world matrix.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Matrix, Vector3, Color3, Quaternion } from "@babylonjs/core/Maths/math";
import { S } from "../core/settings.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { whenReady } from "../core/gpuUtil.js";

const LENGTH = 1.56;
const WIDTH = 0.27; // at nose and tail; the waist is narrower (sidecut)
const WAIST = 0.245;
const THICK = 0.018;
const KICK = 0.06; // nose and tail rise, metres
const KICK_LEN = 0.17;
const SEG_U = 64;
/** Where the tip curve starts, as a fraction of the half length: the contact point. */
const TIP = 0.8;
const SEG_V = 6;

/** Half-width at a point along the board, u in [-1, 1]. */
function halfWidth(u) {
    const a = Math.abs(u);
    // Sidecut: a shallow arc from tip width to waist width.
    const side = WAIST + (WIDTH - WAIST) * a * a;
    // A real board's tip: past the contact point the outline closes on an
    // elliptical curve over the last fifth of each half, so the end reads
    // round instead of cut (the old 6% rounding drew a hexagon).
    if (a <= TIP) return side / 2;
    const t = (a - TIP) / (1 - TIP);
    return (side / 2) * Math.sqrt(Math.max(0, 1 - t * t));
}

/** Station i of SEG_U along the board, u in [-1, 1], packed toward the tips. */
function uAt(i) {
    const s = (i / SEG_U) * 2 - 1;
    return Math.sign(s) * (1 - (1 - Math.abs(s)) ** 1.6);
}

/** Rise of the base at a point along the board. */
function kick(u) {
    const z = Math.abs(u) * (LENGTH / 2);
    const start = LENGTH / 2 - KICK_LEN;
    if (z <= start) return 0;
    const t = (z - start) / KICK_LEN;
    return KICK * t * t;
}

function buildGeometry(mesh) {
    const pos = [];
    const idx = [];

    // Top (y = +THICK) and base (y = 0) grids, then the side wall.
    for (const top of [true, false]) {
        const base = pos.length / 3;
        for (let i = 0; i <= SEG_U; i++) {
            const u = uAt(i);
            const hw = halfWidth(u);
            const y = kick(u) + (top ? THICK : 0);
            for (let j = 0; j <= SEG_V; j++) {
                const v = (j / SEG_V) * 2 - 1;
                pos.push(v * hw, y, u * (LENGTH / 2));
            }
        }
        const row = SEG_V + 1;
        for (let i = 0; i < SEG_U; i++) {
            for (let j = 0; j < SEG_V; j++) {
                const a = base + i * row + j;
                const b = a + row;
                if (top) idx.push(a, a + 1, b, b, a + 1, b + 1);
                else idx.push(a, b, a + 1, b, b + 1, a + 1);
            }
        }
    }

    // Side wall around the outline: left edge, right edge, both ends closed by
    // the rounded outline collapsing to zero width.
    const wallBase = pos.length / 3;
    for (let i = 0; i <= SEG_U; i++) {
        const u = uAt(i);
        const hw = halfWidth(u);
        const y = kick(u);
        const z = u * (LENGTH / 2);
        pos.push(-hw, y, z, -hw, y + THICK, z, hw, y, z, hw, y + THICK, z);
    }
    for (let i = 0; i < SEG_U; i++) {
        const a = wallBase + i * 4;
        const b = a + 4;
        // left wall (x < 0), facing -x
        idx.push(a, b, a + 1, a + 1, b, b + 1);
        // right wall (x > 0), facing +x
        idx.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);
    }

    const vd = new VertexData();
    vd.positions = pos;
    vd.indices = idx;
    const normals = [];
    VertexData.ComputeNormals(pos, idx, normals);
    vd.normals = normals;
    vd.applyToMesh(mesh);
}

const _m = new Matrix();
const _x = new Vector3();
const _y = new Vector3();
const _z = new Vector3();
const _t = new Vector3();

export class Board {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../render/shadows.js").ShadowSystem} shadows
     * @param {import("./controller.js").CharacterController} rider
     */
    constructor(scene, sky, shadows, rider) {
        this.scene = scene;
        this.sky = sky;
        this.rider = rider;

        this.mesh = new Mesh("snowboard", scene);
        buildGeometry(this.mesh);
        this.mesh.renderingGroupId = 1;
        this.mesh.alwaysSelectAsActiveMesh = true;
        this.mesh.doNotSyncBoundingInfo = true;

        this.material = new ShaderMaterial(
            "board", scene, { vertex: "board", fragment: "board" },
            {
                attributes: ["position", "normal"],
                uniforms: [
                    "world", "viewProjection", "cameraPos", "sunDir", "sunRadiance",
                    "shR", "ambientIntensity", "topColor", "stripeColor", "propMode", "glow", "glowColor",
                    "edgeColor", "edgeGlow", "graphicOn",
                    ...SPELL_LIGHT_UNIFORMS,
                ],
                // A drawn design for the deck (features/goals/); off, the stock chevrons show.
                samplers: ["graphicTex"],
                defines: ["BOARD_GRAPHIC"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        this.material.backFaceCulling = true;
        // A neon rim around the board's outline, bright enough to bloom.
        this.material.setColor3("edgeColor", new Color3(1.0, 0.17, 0.82));
        this.material.setFloat("edgeGlow", 2.8);
        // Black topsheet, orange and yellow chevrons (research 09).
        this.material.setColor3("topColor", new Color3(0.018, 0.019, 0.022));
        this.material.setColor3("stripeColor", new Color3(0.02, 0.62, 0.78)); // cyan graphic
        this.material.setFloat("propMode", 0);
        this.material.setFloat("graphicOn", 0);
        this.material.setTexture("graphicTex", RawTexture.CreateRGBATexture(new Uint8Array(4), 1, 1, scene, false, false));
        this.mesh.material = this.material;

        shadows.registerCaster(this.mesh, (c) => new ShaderMaterial(
            "boardDepth" + c, scene, { vertex: "boardDepth", fragment: "terrainDepth" },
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
            "boardPrepass", this.scene, { vertex: "boardPrepass", fragment: "prepass" },
            {
                attributes: ["position"],
                uniforms: ["world", "viewProjection"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        depth.registerCaster(this.mesh, this.prepassMat);
    }

    async warmUp() {
        await whenReady(this.material, "board", [this.mesh, false]);
    }

    /**
     * Place the board under the rider and push lighting uniforms.
     * @param {Vector3} cameraPos
     */
    update(cameraPos) {
        const r = this.rider;
        const n = r.boardNormal;

        // Along-board axis: the travel facing, projected into the board plane.
        _z.set(Math.sin(r.facing), 0, Math.cos(r.facing));
        const d = Vector3.Dot(_z, n);
        _z.subtractInPlace(n.scale(d)).normalize();
        Vector3.CrossToRef(n, _z, _x).normalize();

        // Edge angle: roll the board about its long axis.
        const c = Math.cos(r.edge), s = Math.sin(r.edge);
        _y.set(n.x * c + _x.x * s, n.y * c + _x.y * s, n.z * c + _x.z * s);
        Vector3.CrossToRef(_y, _z, _x).normalize();

        const p = r.position;
        const lift = r.boardLift;
        let bx = p.x + n.x * lift, by = p.y + n.y * lift, bz = p.z + n.z * lift;
        // Spins and flips: the same rigid rotation the figure gets.
        if (r.trickActive) {
            const m = r.trickMatrix, q = r.trickPivot;
            Vector3.TransformNormalToRef(_x, m, _x);
            Vector3.TransformNormalToRef(_y, m, _y);
            Vector3.TransformNormalToRef(_z, m, _z);
            Vector3.TransformNormalFromFloatsToRef(bx - q.x, by - q.y, bz - q.z, m, _t);
            bx = q.x + _t.x; by = q.y + _t.y; bz = q.z + _t.z;
        }
        Matrix.FromValuesToRef(
            _x.x, _x.y, _x.z, 0,
            _y.x, _y.y, _y.z, 0,
            _z.x, _z.y, _z.z, 0,
            0, 0, 0, 1,
            _m
        );
        if (!this.mesh.rotationQuaternion) this.mesh.rotationQuaternion = new Quaternion();
        Quaternion.FromRotationMatrixToRef(_m, this.mesh.rotationQuaternion);
        this.mesh.position.set(bx, by, bz);

        const m = this.material;
        m.setVector3("cameraPos", cameraPos);
        m.setVector3("sunDir", this.sky.sunDir);
        m.setColor3("sunRadiance", this.sky.sunRadiance);
        m.setArray4("shR", this.sky.sh);
        m.setFloat("ambientIntensity", S.ambientIntensity);
    }

    setVisible(v) {
        this.mesh.isVisible = v;
    }
}

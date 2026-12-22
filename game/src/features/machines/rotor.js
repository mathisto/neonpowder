/**
 * The helicopter's rotors at speed. Drawn blades would jump from place to place
 * at this rate, so each rotor is a see-through disc with the blades smeared over
 * the angle they cover in a frame (rotor.fragment.wgsl).
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Color3, Matrix, Vector2, Vector4 } from "@babylonjs/core/Maths/math";
import { whenReady } from "../../core/gpuUtil.js";
import vert from "./rotor.vertex.wgsl?raw";
import frag from "./rotor.fragment.wgsl?raw";

const RINGS = 6;
const SIDES = 40;

export class RotorBlur {
    /**
     * @param {*} game
     * @param {{ name: string, r: number, root: number, chord: number, blades: number, cone: number, smear: number }} o
     *   `cone`: how much the blades rise, m per m; `smear`: angle covered in a frame
     */
    constructor({ scene, sky, lifts, night }, o) {
        ShaderStore.ShadersStoreWGSL.rotorBlurVertexShader = vert;
        ShaderStore.ShadersStoreWGSL.rotorBlurPixelShader = frag;
        const m = new ShaderMaterial(o.name, scene, { vertex: "rotorBlur", fragment: "rotorBlur" }, {
            attributes: ["position"],
            uniforms: [
                "viewProjection", "pose", "cameraPos", "sunDir", "sunRadiance", "shR", "ambientIntensity",
                "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength", "glow", "beaconColor", "blade", "turn",
            ],
            samplers: ["skyLUT"], shaderLanguage: ShaderLanguage.WGSL, needAlphaBlending: true,
        });
        m.backFaceCulling = false;
        m.disableDepthWrite = true;
        m.alphaMode = Constants.ALPHA_PREMULTIPLIED;
        m.needAlphaBlending = () => true;
        m.setTexture("skyLUT", sky.lut);
        m.setColor3("beaconColor", new Color3(1.0, 0.1, 0.62));
        m.setFloat("glow", 0);
        m.setVector4("blade", new Vector4(o.r, o.root, o.chord, o.blades));
        lifts.extraMaterials.push(m);
        night.glowMats.push(m);
        this.material = m;
        this._pose = new Matrix();
        this._turn = new Vector2(0, o.smear);

        const pos = [], idx = [];
        for (let i = 0; i <= RINGS; i++) {
            // A little past the edge: the mesh's rim is a polygon, the shader's is round.
            const r = o.root + (o.r * 1.006 - o.root) * (i / RINGS);
            for (let j = 0; j < SIDES; j++) {
                const a = (j / SIDES) * Math.PI * 2;
                pos.push(Math.cos(a) * r, r * o.cone, Math.sin(a) * r);
                if (i === RINGS) continue;
                const p = i * SIDES + j, q = i * SIDES + ((j + 1) % SIDES);
                idx.push(p, q, p + SIDES, q, q + SIDES, p + SIDES);
            }
        }
        const mesh = new Mesh(o.name, scene);
        mesh.setVerticesData(VertexBuffer.PositionKind, pos, false, 3);
        mesh.setIndices(idx);
        // With the other see-through things, over the finished ground and machines.
        mesh.renderingGroupId = 2;
        mesh.alwaysSelectAsActiveMesh = true;
        mesh.doNotSyncBoundingInfo = true;
        mesh.isPickable = false;
        mesh.isVisible = false;
        mesh.material = m;
        this.mesh = mesh;
    }

    async warmUp() {
        this.mesh.isVisible = true;
        await whenReady(this.material, this.material.name, [this.mesh, false]);
        this.mesh.isVisible = false;
    }

    /** On the pose `m` at a local point, turned by `a`; `across` for a rotor on its side. */
    put(m, x, y, z, a, across) {
        const p = this._pose.asArray();
        for (let i = 0; i < 3; i++) {
            const X = m[i], Y = m[4 + i], Z = m[8 + i];
            p[i] = across ? Y : X;
            p[4 + i] = across ? -X : Y;
            p[8 + i] = Z;
            p[12 + i] = X * x + Y * y + Z * z + m[12 + i];
        }
        p[15] = 1;
        this._pose.markAsUpdated();
        this.material.setMatrix("pose", this._pose);
        this._turn.x = a % (Math.PI * 2);
        this.material.setVector2("turn", this._turn);
        this.mesh.isVisible = true;
    }
}

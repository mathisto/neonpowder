/** Sparse, solid pieces of broken snow. Board events go up; clods stay on the GPU. */
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";
import { S } from "../core/settings.js";
import { weather } from "../core/weather.js";
import { whenReady, bindMatrixArray } from "../core/gpuUtil.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";
import { ClodAnchors, CLOD_ANCHORS, CLODS_PER_ANCHOR } from "./clodAnchors.js";
import vertex from "./clods.vertex.wgsl?raw";
import fragment from "./clods.fragment.wgsl?raw";
import prepassFragment from "../shaders/prepassMoving.fragment.wgsl?raw";

const POSE = ["clodTime", "cameraPos"];
const ATTRIBUTES = ["position", "normal", "clod"];
let registered = false;
function register() {
    if (registered) return;
    registered = true;
    ShaderStore.ShadersStoreWGSL.clodsVertexShader = vertex;
    ShaderStore.ShadersStoreWGSL.clodsPixelShader = fragment;
    ShaderStore.ShadersStoreWGSL.clodsDepthVertexShader = vertex.replaceAll("viewProjection", "lightViewProjection");
    ShaderStore.ShadersStoreWGSL.clodsDepthPixelShader = "@fragment fn main(input: FragmentInputs) -> FragmentOutputs { fragmentOutputs.color = vec4f(input.position.z, 0.0, 0.0, 1.0); }";
    ShaderStore.ShadersStoreWGSL.clodsPrepassVertexShader = vertex;
    ShaderStore.ShadersStoreWGSL.clodsPrepassPixelShader = prepassFragment;
}

export class SnowClods {
    constructor(scene, terrain, sky, shadows) {
        register();
        this.scene = scene;
        this.terrain = terrain;
        this.sky = sky;
        this.shadows = shadows;
        this.anchors = new ClodAnchors();
        this.enabled = true;
        this._materials = [];
        this._splits = new Vector4();
        this._normal = new Vector3();
        this.dataTex = RawTexture.CreateRGBATexture(this.anchors.data, CLOD_ANCHORS, 3, scene, false, false,
            Constants.TEXTURE_NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_FLOAT);
        this.mesh = buildMesh(scene);
        this.mesh.renderingGroupId = 1;
        this.material = this._makeMaterial("clods", [
            "viewProjection", ...POSE, "sunDir", "sunRadiance", "shR", "ambientIntensity",
            "cascadeMatrices", "cascadeSplits", "cascadeParams", "shadowTexel", "shadowSoftness", "shadowBias",
            "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength", ...SPELL_LIGHT_UNIFORMS,
        ], ["skyLUT", "cascade0", "cascade1", "cascade2"]);
        this.material.setTexture("skyLUT", sky.lut);
        for (let i = 0; i < 3; i++) this.material.setTexture("cascade" + i, shadows.maps[i]);
        this.mesh.material = this.material;
        this.mesh.isVisible = false;
        // Nearby solid clods receive and cast real shadows, and share their
        // analytic trajectories with the depth prepass. Far cascades gain little.
        shadows.registerCaster(this.mesh, () => this._makeMaterial("clodsDepth", ["lightViewProjection", ...POSE]), 1);
    }

    _makeMaterial(name, uniforms, samplers = []) {
        const m = new ShaderMaterial(name, this.scene, { vertex: name, fragment: name }, {
            attributes: ATTRIBUTES, uniforms, samplers: ["clodTex", ...samplers], shaderLanguage: ShaderLanguage.WGSL,
        });
        m.setTexture("clodTex", this.dataTex);
        m.setFloat("clodTime", 0);
        this._materials.push(m);
        return m;
    }

    registerPrepass(depth) {
        if (this.prepassMat) return;
        this.prepassMat = this._makeMaterial("clodsPrepass", ["viewProjection", ...POSE]);
        depth.registerCaster(this.mesh, this.prepassMat);
    }

    /** A tree contact drops one packet from its actual bough, on a caller-owned cooldown. */
    burst(x, y, z, vx = 0, vz = 0, strength = 1) {
        if (!this.enabled) return;
        const groundY = this.terrain.heightAt(x, z), n = this._normal;
        if (!Number.isFinite(groundY)) return;
        this.terrain.normalAt(x, z, n);
        this.anchors.burst(x, y, z, vx, vz, strength, groundY, n.x, n.y, n.z);
        this.dataTex.update(this.anchors.data);
    }

    update(dt, character, cameraPos) {
        const a = this.anchors;
        if (!this.enabled) {
            if (this.mesh.isVisible) { a.clear(); this.dataTex.update(a.data); }
            this.mesh.isVisible = false;
            return;
        }
        if (a.update(dt, character)) this.dataTex.update(a.data);
        this.mesh.isVisible = a.activeUntil > a.time;
        for (const m of this._materials) {
            m.setFloat("clodTime", a.time);
            m.setVector3("cameraPos", cameraPos);
        }
        if (!this.mesh.isVisible) return;
        const m = this.material, sky = this.sky, sh = this.shadows;
        m.setVector3("sunDir", sky.sunDir);
        m.setColor3("sunRadiance", sky.sunRadiance);
        m.setArray4("shR", sky.sh);
        m.setFloat("ambientIntensity", S.ambientIntensity);
        bindMatrixArray(m, "cascadeMatrices", sh.matrixData);
        this._splits.set(sh.splits[0], sh.splits[1], sh.splits[2], sh.splits[3]);
        m.setVector4("cascadeSplits", this._splits);
        m.setArray4("cascadeParams", sh.paramData);
        m.setFloat("shadowTexel", sh.texelSize);
        m.setFloat("shadowSoftness", 1.2);
        m.setFloat("shadowBias", 0.025);
        m.setFloat("fogDensity", S.fogDensity * weather.fogScale);
        m.setFloat("fogHeightFalloff", S.fogHeightFalloff);
        m.setFloat("fogStart", S.fogStart * weather.fogStartScale);
        m.setFloat("aerialStrength", S.aerialStrength);
    }

    async warmUp() {
        for (const m of this._materials) await whenReady(m, m.name, [this.mesh, false]);
        // Empty records collapse every triangle, but the loading screen's real
        // warm-up frames must still bind all three render pipelines. The first
        // update restores normal visibility before riding begins.
        this.mesh.isVisible = true;
    }

    dispose() {
        this.mesh.dispose();
        for (const m of this._materials) m.dispose();
        this.dataTex.dispose();
    }
}

function buildMesh(scene) {
    const count = CLOD_ANCHORS * CLODS_PER_ANCHOR;
    const pos = new Float32Array(count * 24 * 3), normals = new Float32Array(pos.length);
    const ids = new Float32Array(count * 24), indices = new Uint16Array(ids.length);
    // Closed octahedra with flat faces and per-clod anisotropic scale/rotation.
    const points = [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]];
    for (let id = 0; id < count; id++) for (let half = 0; half < 2; half++) for (let face = 0; face < 4; face++) {
        const sign = half ? -1 : 1, a = points[face], b = points[(face + 1) % 4];
        const verts = half ? [[0, -1, 0], a, b] : [[0, 1, 0], b, a];
        for (let v = 0; v < 3; v++) {
            const at = id * 24 + half * 12 + face * 3 + v;
            pos.set(verts[v], at * 3);
            normals.set([(a[0] + b[0]) / Math.sqrt(3), sign / Math.sqrt(3), (a[2] + b[2]) / Math.sqrt(3)], at * 3);
            ids[at] = id; indices[at] = at;
        }
    }
    const mesh = new Mesh("snowClods", scene), vd = new VertexData();
    vd.positions = pos; vd.normals = normals; vd.indices = indices;
    vd.applyToMesh(mesh, false);
    mesh.setVerticesData("clod", ids, false, 1);
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = true;
    mesh.metadata = { triangles: count * 8, vertices: count * 24 };
    return mesh;
}

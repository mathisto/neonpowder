/**
 * The player's rider: the skeleton, the skinned model, what hangs loose on it,
 * and the pipelines that draw it.
 *
 * One small texture carries everything that changes per frame. Rows 0 to 3
 * hold the bones' skinning matrices, row 4 the loose cloth (drape.js). One
 * `update()` writes both into a staging array and uploads it once.
 *
 * Allocation per frame: none.
 */

import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Vector2, Vector3, Vector4 } from "@babylonjs/core/Maths/math";

import { SnowWear } from "./snowWear.js";
import { Figure, BONE_COUNT } from "./figure.js";
import { Drape, NODES, WIND_TEXEL } from "./drape.js";
import { buildBody, POSE_STREAMS } from "./build.js";
import { PALETTE, SURFACE } from "./palette.js";
import { bindSheet, registerWorn } from "./worn.js";
import { S } from "../core/settings.js";
import { weather } from "../core/weather.js";
import { whenReady, bindMatrixArray } from "../core/gpuUtil.js";
import { CASCADE_COUNT } from "../render/shadows.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";

/** Transform texture: bones across, four rows of matrix and one of drape nodes. */
const TEX_W = 24;
const TEX_H = 5;
const DRAPE_ROW = 4;

/** How many cascades the figure casts into. See `ShadowSystem.registerCaster`. */
const CHAR_CASCADES = 2;

// ------------------------------------------------------- module-scope scratch
const _screen = new Vector2();

export class Character {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../terrain/terrain.js").Terrain} terrain
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../render/shadows.js").ShadowSystem} shadows
     * @param {import("./controller.js").CharacterController} controller
     * @param {Awaited<ReturnType<import("./build.js").loadPeople>>["rider"]} rider the model and its maps
     */
    constructor(scene, terrain, sky, shadows, controller, rider) {
        this.scene = scene;
        this.terrain = terrain;
        this.sky = sky;
        this.shadows = shadows;
        this.controller = controller;

        this.figure = new Figure(terrain);
        /** The model as loaded, for whoever cuts it up (features/hunt/remains.js). */
        this.model = rider;
        this.maps = rider.maps;
        this.drape = new Drape(rider.meta.tails);
        /** Loose cloth, under the name the clip recorder and player look for. */
        this.panels = [this.drape.nodes, { count: 1, pos: new Float32Array(3), prev: new Float32Array(3) }];
        /** How far each hand is closed, left and right, with the panels so a clip has it too. */
        this.grip = this.panels[1].pos;
        this.snowWear = new SnowWear();
        this.panels.push(this.snowWear);

        // ---- transform texture -------------------------------------------
        this._texData = new Float32Array(TEX_W * TEX_H * 4);
        this.charTex = RawTexture.CreateRGBATexture(
            this._texData, TEX_W, TEX_H, scene,
            false, false,
            Constants.TEXTURE_NEAREST_SAMPLINGMODE,
            Constants.TEXTURETYPE_FLOAT
        );
        this.charTex.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this.charTex.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;

        // ---- palette ------------------------------------------------------
        this._matAlbedo = new Float32Array(PALETTE.flat());
        this._matParams = new Float32Array(SURFACE.flat());

        // ---- mesh and materials -------------------------------------------
        this.bodyMesh = buildBody(scene, rider);
        this.bodyMat = this._makeSurfaceMaterial();
        this.bodyMesh.material = this.bodyMat;
        this.bodyMesh.renderingGroupId = 1;

        /** @type {ShaderMaterial[]} */
        this._depthMats = [];
        shadows.registerCaster(this.bodyMesh, (c) => this._makeDepthMaterial(c), CHAR_CASCADES);

        this.triangles = this.bodyMesh.metadata.triangles;

        this._cameraPos = new Vector3();
        this._splits = new Vector4(0, 0, 0, 0);
        this._needSettle = true;

        this._visible = true;
        this.setVisible(S.showCharacter !== false);
    }

    /** The jacket used to be a mesh and a material of its own; other code still asks for both. */
    get clothMesh() { return this.bodyMesh; }
    get clothMat() { return this.bodyMat; }

    /**
     * Whose name the jacket carries (brands/brands.js, 0 to 12), -1 for nobody's. Its colors are
     * the palette's as ever. The marks show once their sheet has arrived (character/worn.js).
     * @param {number} [brand]
     */
    setBrand(brand = -1, cut = 0) {
        this.bodyMat.setFloat("jacketCut", cut);
        this.bodyMat.setFloat("jacketBrand", brand);
    }

    _makeSurfaceMaterial() {
        registerWorn();
        const mat = new ShaderMaterial(
            "charBody", this.scene, { vertex: "char", fragment: "char" },
            {
                attributes: [...POSE_STREAMS, "uv", "slot"],
                uniforms: [
                    "viewProjection", "cameraPos",
                    "sunDir", "sunRadiance", "shR",
                    "cascadeMatrices", "cascadeSplits", "cascadeParams",
                    "shadowTexel", "shadowSoftness", "shadowBias",
                    "matAlbedo", "matParams", "jacketBrand", "jacketCut", "snowZones", "snowDust",
                    "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
                    "ambientIntensity", "sssStrength",
                    "screenSize",
                    ...SPELL_LIGHT_UNIFORMS,
                ],
                samplers: ["charTex", "skyLUT", "detailTex", "cascade0", "cascade1", "cascade2", "brandTex"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        // Tails and the hood's edge show both sides; the fragment shader turns the normal to the viewer.
        mat.backFaceCulling = false;
        mat.setTexture("charTex", this.charTex);
        mat.setTexture("skyLUT", this.sky.lut);
        mat.setTexture("detailTex", this.maps);
        for (let i = 0; i < CASCADE_COUNT; i++) {
            mat.setTexture("cascade" + i, this.shadows.maps[i]);
        }
        mat.setFloat("jacketBrand", -1);
        mat.setFloat("jacketCut", 0);
        bindSheet(mat, "brandTex", "marks");
        return mat;
    }

    _makeDepthMaterial(cascade) {
        const mat = new ShaderMaterial(
            "charDepth" + cascade, this.scene,
            { vertex: "charDepth", fragment: "terrainDepth" },
            {
                attributes: POSE_STREAMS,
                uniforms: ["lightViewProjection"],
                samplers: ["charTex"],
                shaderLanguage: ShaderLanguage.WGSL,
                // Forces a distinct Effect per cascade, so each can hold its own
                // matrix without any mid-frame uniform juggling.
                defines: ["CHAR_CASCADE " + cascade],
            }
        );
        mat.backFaceCulling = false;
        mat.setTexture("charTex", this.charTex);
        this._depthMats.push(mat);
        return mat;
    }

    /** @param {import("../render/depthPass.js").DepthPass} depth */
    registerPrepass(depth) {
        const mat = new ShaderMaterial(
            "charPrepass", this.scene,
            { vertex: "charPrepass", fragment: "prepass" },
            {
                attributes: POSE_STREAMS,
                uniforms: ["viewProjection"],
                samplers: ["charTex"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        mat.backFaceCulling = false;
        mat.setTexture("charTex", this.charTex);
        this._prepassMats = [mat];
        depth.registerCaster(this.bodyMesh, mat);
    }

    setVisible(v) {
        this._visible = !!v;
        this.bodyMesh.isVisible = this._visible;
    }

    /**
     * Pose the skeleton, swing what hangs on it, upload both.
     *
     * @param {number} dt
     * @param {import("../vfx/particles.js").SprayField} [spray]
     */
    update(dt, spray) {
        const ch = this.controller;
        this.figure.update(dt, ch);
        this.snowWear.update(dt, ch, this.figure, weather, this._visible && spray);
        if (this._needSettle) {
            this.drape.settle();
            this._needSettle = false;
        }
        this.drape.update(dt, this.figure.skin, ch);
        const grip = this.figure.grip;
        for (let i = 0; i < 2; i++) this.grip[i] = grip ? grip[i] : 0;
        this._uploadTransforms();
    }

    /**
     * Push this frame's uniforms. Split from `update` because the skeleton has
     * to be posed before the contact system reads the feet, while the uniforms
     * cannot be written until the camera has moved and the cascades have been
     * refitted. Doing both at one point in the frame means one of them is a
     * frame stale, and the visible symptom — a shadow that lags the figure by a
     * frame during a fast carve — is exactly the sort of thing that reads as
     * "cheap" without being identifiable.
     *
     * @param {Vector3} cameraPos
     */
    sync(cameraPos) {
        this._cameraPos.copyFrom(cameraPos);
        this._pushUniforms();
    }

    _uploadTransforms() {
        const d = this._texData;
        const skin = this.figure.skin;

        // Rows 0-3: bone matrices, one column per bone, one row per matrix
        // column. Written as four separate row writes rather than one blit,
        // because the texture is column-major in bones and row-major in memory.
        for (let b = 0; b < BONE_COUNT; b++) {
            const s = b * 16;
            for (let c = 0; c < 4; c++) {
                const o = (c * TEX_W + b) * 4;
                d[o] = skin[s + c * 4];
                d[o + 1] = skin[s + c * 4 + 1];
                d[o + 2] = skin[s + c * 4 + 2];
                d[o + 3] = skin[s + c * 4 + 3];
            }
        }

        const row = DRAPE_ROW * TEX_W * 4, pos = this.drape.nodes.pos;
        for (let n = 0; n < NODES; n++) {
            d[row + n * 4] = pos[n * 3];
            d[row + n * 4 + 1] = pos[n * 3 + 1];
            d[row + n * 4 + 2] = pos[n * 3 + 2];
        }
        d[row + WIND_TEXEL * 4] = this.drape.phase;
        d[row + WIND_TEXEL * 4 + 1] = this.drape.depth;
        d[row + WIND_TEXEL * 4 + 2] = this.grip[0];
        d[row + WIND_TEXEL * 4 + 3] = this.grip[1];

        this.charTex.update(d);
    }

    _pushUniforms() {
        const sky = this.sky;
        const sh = this.shadows;
        this._splits.set(sh.splits[0], sh.splits[1], sh.splits[2], sh.splits[3]);

        const m = this.bodyMat;
        m.setVector3("cameraPos", this._cameraPos);
        m.setVector3("sunDir", sky.sunDir);
        m.setColor3("sunRadiance", sky.sunRadiance);
        m.setArray4("shR", sky.sh);

        bindMatrixArray(m, "cascadeMatrices", sh.matrixData);
        m.setVector4("cascadeSplits", this._splits);
        m.setArray4("cascadeParams", sh.paramData);
        m.setFloat("shadowTexel", sh.texelSize);
        m.setFloat("shadowSoftness", 1.4);
        // Tighter than the terrain's: the figure is small, its cascade is
        // the near one, and a large bias here detaches the contact shadow
        // between the boots and the snow — which is the shadow that tells
        // you the character is standing on the ground rather than in it.
        m.setFloat("shadowBias", 0.012);

        m.setFloat("fogDensity", S.fogDensity * weather.fogScale);
        m.setFloat("fogHeightFalloff", S.fogHeightFalloff);
        m.setFloat("fogStart", S.fogStart * weather.fogStartScale);
        m.setFloat("aerialStrength", S.aerialStrength);
        m.setFloat("ambientIntensity", S.ambientIntensity);

        const eng = this.scene.getEngine();
        _screen.set(eng.getRenderWidth(), eng.getRenderHeight());

        m.setArray4("matAlbedo", this._matAlbedo);
        m.setArray4("matParams", this._matParams);
        m.setArray4("snowZones", this.snowWear.zones);
        m.setFloat("snowDust", this.snowWear.pos[8]);
        m.setFloat("sssStrength", S.sssStrength);
        m.setVector2("screenSize", _screen);
    }

    /** Compile every pipeline behind the loading screen. */
    async warmUp() {
        await whenReady(this.bodyMat, "character body material", [this.bodyMesh, false]);
        for (const m of [...this._depthMats, ...(this._prepassMats || [])]) {
            await whenReady(m, m.name, [this.bodyMesh, false]);
        }
    }

    dispose() {
        this.bodyMesh.dispose();
        this.bodyMat.dispose();
        this.charTex.dispose();
    }
}

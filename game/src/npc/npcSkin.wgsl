// -----------------------------------------------------------------------------
// npcSkin: the crowd's vertex-side transforms (src/npc/crowd.js).
//
// One RGBA32F texture holds every other rider. Rider `slot` owns rows
// slot*4 .. slot*4+3; column b of those rows is bone b's skinning matrix, one
// row per matrix column, the same layout charSkin uses for the player. Column
// 18 is the board's world matrix and column 19, row 0, holds the rider's flags:
// (gear: 0 board, 1 skis; shown: 0 or 1; 0; 0). Columns 20 and 21 are the
// left and right ski poles' frames.
//
// Every vertex carries `npc = (slot, part)`. Part 0 is the rider, 1 the
// snowboard, 2 the skis and poles; a part the rider is not using, and every
// vertex of an empty slot, is thrown outside the clip volume.
// -----------------------------------------------------------------------------

fn npcCol(tex: texture_2d<f32>, slot: i32, b: i32, c: i32) -> vec4f {
    return textureLoad(tex, vec2i(b, slot * 4 + c), 0);
}

fn npcSkinPoint1(tex: texture_2d<f32>, slot: i32, b: i32, p: vec3f) -> vec3f {
    return npcCol(tex, slot, b, 0).xyz * p.x + npcCol(tex, slot, b, 1).xyz * p.y
         + npcCol(tex, slot, b, 2).xyz * p.z + npcCol(tex, slot, b, 3).xyz;
}

fn npcSkinDir1(tex: texture_2d<f32>, slot: i32, b: i32, d: vec3f) -> vec3f {
    return npcCol(tex, slot, b, 0).xyz * d.x + npcCol(tex, slot, b, 1).xyz * d.y
         + npcCol(tex, slot, b, 2).xyz * d.z;
}

fn npcSkinPoint(tex: texture_2d<f32>, slot: i32, idx: vec4f, wt: vec4f, p: vec3f) -> vec3f {
    var r = npcSkinPoint1(tex, slot, i32(idx.x), p) * wt.x;
    if (wt.y > 0.0001) { r += npcSkinPoint1(tex, slot, i32(idx.y), p) * wt.y; }
    return r / max(1e-4, wt.x + wt.y);
}

fn npcSkinNormal(tex: texture_2d<f32>, slot: i32, idx: vec4f, wt: vec4f, n: vec3f) -> vec3f {
    var r = npcSkinDir1(tex, slot, i32(idx.x), n) * wt.x;
    if (wt.y > 0.0001) { r += npcSkinDir1(tex, slot, i32(idx.y), n) * wt.y; }
    return normalize(r);
}

/// 1 if this vertex's part is drawn for its rider, else 0.
fn npcShown(tex: texture_2d<f32>, slot: i32, part: f32) -> f32 {
    let f = npcCol(tex, slot, 19, 0);
    var keep = f.y;
    if (part > 0.5 && part < 1.5 && f.x > 0.5) { keep = 0.0; }
    if (part > 1.5 && f.x < 0.5) { keep = 0.0; }
    return keep;
}

// -----------------------------------------------------------------------------
// npcSkin: the crowd's vertex-side transforms (src/npc/crowd.js).
//
// One RGBA32F texture holds every other rider. Rider `slot` owns rows
// slot*4 .. slot*4+3; column b of those rows is bone b's skinning matrix, one
// row per matrix column, the same layout and the same skinning as the player's
// (charSkin). Column 18 is the board's world matrix, 20 and 21 are the ski
// poles' frames. Column 19 is the rider's own:
//
//   row 0  gear (0 board, 1 skis), shown, pattern on the jacket, look code
//   row 1  where the wind has the loose cloth, meters, and whose jacket and board (markCode, npc/sponsored.js)
//   row 2  the flutter's phase and depth, how far the left and right hands are closed
//
// Vertices come packed (npc/wardrobe.js): positions at 1/2.2, bones and tags
// as bytes over 255.
// -----------------------------------------------------------------------------

#include<snowCharSkin>

const NPC_REACH: f32 = 2.2;

/// `at` is the packed position, `center` the joint with the sway amount in w,
/// `tag` = (material, slot, how much of it is sleeve, 0).
fn npcPose(tex: texture_2d<f32>, tag: vec4f, idx: vec4f, wt: vec4f, center: vec4f, at: vec3f, n: vec3f) -> Skinned {
    let row = i32(tag.y * 255.0 + 0.5) * 4;
    let h = closeHand(at * NPC_REACH, n, idx.x * 255.0, textureLoad(tex, vec2i(19, row + 2), 0).zw);
    var s = underArm(tex, row, idx * 255.0, wt, skinBlend(tex, row, idx * 255.0, wt, center.xyz * NPC_REACH, h.pos, h.nrm));
    if (center.w > 0.003) {
        let air = textureLoad(tex, vec2i(19, row + 1), 0).xyz;
        let wind = textureLoad(tex, vec2i(19, row + 2), 0).xy;
        let p = at * NPC_REACH;
        let w = sin(dot(p, vec3f(31.0, 23.0, 27.0)) + wind.x) + 0.6 * sin(dot(p, vec3f(-19.0, 41.0, 13.0)) + wind.x * 1.37);
        s.pos += (air * clothSide(air, s.nrm) + s.nrm * w * wind.y) * center.w;
    }
    return s;
}

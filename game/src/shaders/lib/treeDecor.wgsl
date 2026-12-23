// -----------------------------------------------------------------------------
// treeDecor — where one Christmas decoration vertex lands on its tree.
//
// Shared by the beauty pass and the depth prepass of the decoration mesh
// (`buildDecor` in treeMesh.js). Include <snowClipmap> and <treeInstance>
// first. The anchor is a place on one of the spruce's boughs, found exactly as the
// bough's own card finds it (droop, lean, sway), then the offset, in metres for a
// 9 m tree, is scaled to the tree, turned by its yaw and added. The star (part 6)
// stands on the tip and turns to face the camera instead.
// -----------------------------------------------------------------------------

const DECOR_REF_H: f32 = 9.0;

fn decorPlace(off: vec3f, n: vec3f, anchor: vec3f, aux: vec4f, i0: vec4f, i1: vec4f, i2: vec4f, cam: vec3f) -> TreePoint {
    var lp = vec3f(0.0, 0.985, 0.0);
    var yaw = i0.z;
    if (anchor.z > -0.5) {
        let i = i32(anchor.z);
        lp = treeBough(anchor.x, anchor.y, i, treeKind(i2), i1.w, i2.y * (1.0 - treeShed(i0, i1.w, i, treeKind(i2))), treeKeep(distance(cam.xz, i0.xy)), treeShake(i, i0, i1.w)).p;
    }
    let at = vec3f(i0.x, treeGround(i0.xy), i0.y) + treeStand(lp, i0, i1);
    if (aux.x > 5.5) {
        let to = cam.xz - at.xz;
        yaw = atan2(to.x, to.y);
    }
    return TreePoint(at + treeTurn(off * (i0.w / DECOR_REF_H), yaw), treeTurn(n, yaw));
}

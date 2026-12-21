// -----------------------------------------------------------------------------
// treeDecor — where one Christmas decoration vertex lands on its tree.
//
// Shared by the beauty pass and the depth prepass of the decoration mesh
// (`buildDecor` in treeMesh.js). Include <snowClipmap> and <treeInstance>
// first. The anchor is placed exactly as the tree's own needle vertex there
// would be (tier jitter, lean, sway), then the offset, in metres for a 9 m
// tree, is scaled to the tree, turned by its yaw and added. The star (part 6)
// turns to face the camera instead.
// -----------------------------------------------------------------------------

const DECOR_REF_H: f32 = 9.0;

fn decorPlace(off: vec3f, n: vec3f, anchor: vec4f, aux: vec4f, i0: vec4f, i1: vec4f, cam: vec3f) -> TreePoint {
    let tp = treePlace(anchor.xyz, vec3f(0.0, 1.0, 0.0), vec4f(1.0, 0.0, aux.z, anchor.w), i0, i1);
    var yaw = i0.z;
    if (aux.x > 5.5) {
        let to = cam.xz - tp.world.xz;
        yaw = atan2(to.x, to.y);
    }
    let c = cos(yaw);
    let s = sin(yaw);
    let q = off * (i0.w / DECOR_REF_H);
    let r = vec3f(c * q.x + s * q.z, q.y, -s * q.x + c * q.z);
    let nn = vec3f(c * n.x + s * n.z, n.y, -s * n.x + c * n.z);
    return TreePoint(tp.world + r, nn);
}

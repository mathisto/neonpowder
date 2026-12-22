// The straps of the player's bindings, shared by the board's color, shadow and
// prepass vertex stages. `extra` is the strap a vertex belongs to, 0 for none,
// with 10 added on the binding at the tail.

#ifdef GEAR_STRAPS
uniform strapsOpen: vec2f;

fn strapOpen(slot: f32, extra: f32, open: vec2f) -> f32 {
    if (slot < 3.5 || extra < 0.5) { return 0.0; }
    return select(open.x, open.y, extra > 9.5);
}
#endif

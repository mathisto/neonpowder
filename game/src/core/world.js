/**
 * World-shape constants shared by the CPU code and every shader.
 *
 * The mountain is one endless downhill: the macro heightfield gets a constant
 * grade toward +Z added on top of the dune noise. The shaders receive the same
 * number through `registerShaders`, which replaces the token SLOPE_GRADE_VALUE
 * in every WGSL source, so the GPU and the CPU cannot disagree about it.
 */

/** Rise over run of the downhill, toward +Z. 0.27 is about 15 degrees. */
export const SLOPE_GRADE = 0.27;

/**
 * Height of a point above the tilted reference plane. Anything that used to
 * depend on absolute height (fog, shadow bounds) uses this instead, because
 * absolute height falls without limit as the rider descends.
 * @param {number} y @param {number} z
 */
export function slopeRelY(y, z) {
    return y + SLOPE_GRADE * z;
}

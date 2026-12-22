/**
 * The meshes of a render target that can be seen now.
 *
 * Babylon asks every mesh on a target's list whether it is ready before it
 * looks at whether it is shown, and each shadow map and the depth pass has a
 * list of its own. Most of the lift, park and machine meshes are hidden most of
 * the time, so leaving them out here saves that question four times a frame.
 */

/** Hidden meshes stay on a list this many frames first: being asked is what compiles their pipelines. */
const SETTLE = 90;

/** @param {import("@babylonjs/core/Materials/Textures/renderTargetTexture").RenderTargetTexture} rtt */
export function onlyShown(rtt) {
    const out = [], asked = new Map();
    rtt.getCustomRenderList = (_layer, list, n) => {
        out.length = 0;
        for (let i = 0; i < n; i++) {
            const m = list[i];
            if (!m.isVisible || !m.isEnabled()) {
                const k = asked.get(m) || 0;
                if (k >= SETTLE) continue;
                asked.set(m, k + 1);
            }
            out.push(m);
        }
        return out;
    };
}

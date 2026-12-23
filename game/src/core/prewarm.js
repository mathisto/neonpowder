/** Bind real native render pipelines behind loading, including hidden LODs.
 * ShaderMaterial.isReady() alone does not populate WebGPU's pipeline cache for
 * every vertex layout and target format. No game simulation runs here.
 */
export async function warmScenePipelines(scene, nextFrame) {
    const engine = scene.getEngine?.();
    const nodes = [...scene.transformNodes, ...scene.meshes];
    const saved = nodes.map(node => ({ node, enabled: node.isEnabled(false),
        visible: node.isVisible, visibility: node.visibility, count: node.thinInstanceCount,
        always: node.alwaysSelectAsActiveMesh }));
    // Render observers may select a gameplay LOD or consume a feature's startup
    // countdown. Their own normal loading frames have already completed; keep
    // their state unchanged while exercising these additional native variants.
    const observers = [scene.onBeforeRenderObservable, scene.onAfterRenderObservable].filter(Boolean);
    const notifications = observers.map(o => [o, o.notifyObservers, Object.hasOwn(o, "notifyObservers")]);
    try {
        for (const [o] of notifications) o.notifyObservers = () => true;
        for (const { node } of saved) {
            node.setEnabled(true);
            if (node.isVisible !== undefined && node.material && node.geometry) {
                node.isVisible = true;
                node.visibility = 1;
                node.alwaysSelectAsActiveMesh = true;
                // Existing instance buffers contain a valid hidden sentinel.
                // Do not create geometry or grow buffers during this pass.
                if (node.thinInstanceCount === 0 && node._thinInstanceDataStorage?.matrixData?.length >= 16) node.thinInstanceCount = 1;
            }
        }
        for (let i = 0; i < 3; i++) {
            engine?.beginFrame();
            try { scene.render(); } finally { engine?.endFrame(); }
            await nextFrame();
        }
    } finally {
        for (const [o, notify, own] of notifications) {
            if (own) o.notifyObservers = notify;
            else delete o.notifyObservers;
        }
        for (const { node, enabled, visible, visibility, count, always } of saved) {
            node.setEnabled(enabled);
            if (visible !== undefined) node.isVisible = visible;
            if (visibility !== undefined) node.visibility = visibility;
            if (count !== undefined) node.thinInstanceCount = count;
            if (always !== undefined) node.alwaysSelectAsActiveMesh = always;
        }
    }
}

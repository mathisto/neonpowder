/** Runs before page scripts so loading-screen GPU failures cannot escape a probe. */
export function installWebGpuErrorCapture() {
    if (globalThis.__probeGpuErrors) return;
    const state = globalThis.__probeGpuErrors = { installed: false, total: 0, messages: [] };
    const prototype = globalThis.GPUAdapter?.prototype;
    if (!prototype || typeof prototype.requestDevice !== "function") return;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, "requestDevice");
    const requestDevice = prototype.requestDevice;
    const record = (message) => {
        state.total++;
        if (state.messages.length >= 20) return;
        state.messages.push(message);
        console.error("probe WebGPU: " + message);
    };
    Object.defineProperty(prototype, "requestDevice", { ...descriptor, value: async function (...args) {
        const device = await requestDevice.apply(this, args);
        device.addEventListener("uncapturederror", event => record(event.error?.message || String(event.error)));
        device.lost?.then(info => {
            // Explicit destruction is normal cleanup, including browser shutdown.
            if (info.reason !== "destroyed") record("device lost: " + (info.message || info.reason || "unknown reason"));
        });
        return device;
    } });
    state.installed = true;
}

/** Babylon reports native validation failures as warnings, not console errors. */
export function isWebGpuErrorMessage(message) {
    return /WebGPU uncaptured error|GPUValidationError|GPUOutOfMemoryError|GPUInternalError/.test(message);
}

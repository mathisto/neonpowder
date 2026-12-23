import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { installWebGpuErrorCapture, isWebGpuErrorMessage } from "./gpu-errors.mjs";

test("the early device hook preserves request arguments and captures loading errors", async () => {
    const listeners = new Map(), logged = [];
    let forwarded, receiver, lose;
    const device = { addEventListener(type, fn) { listeners.set(type, fn); }, lost: new Promise(resolve => lose = resolve) };
    class Adapter { async requestDevice(...args) { receiver = this; forwarded = args; return device; } }
    const context = { GPUAdapter: Adapter, console: { error: s => logged.push(s) } };
    runInNewContext("(" + installWebGpuErrorCapture.toString() + ")()", context);
    const adapter = new Adapter(), descriptor = { requiredFeatures: ["timestamp-query"] };
    assert.equal(await adapter.requestDevice(descriptor), device);
    assert.equal(receiver, adapter);
    assert.equal(forwarded[0], descriptor);
    listeners.get("uncapturederror")({ error: { message: "Vertex buffer count (10) exceeds maximum (8)." } });
    assert.equal(context.__probeGpuErrors.total, 1);
    assert.match(logged[0], /Vertex buffer count/);
    lose({ reason: "unknown", message: "fixture reset" });
    await Promise.resolve();
    assert.match(logged[1], /device lost: fixture reset/);
    runInNewContext("(" + installWebGpuErrorCapture.toString() + ")()", context);
    assert.equal(context.__probeGpuErrors.total, 2, "reinstall does not discard or duplicate the collector");
});

test("native warnings are errors, ordinary WebGPU platform notices are not", () => {
    assert.equal(isWebGpuErrorMessage("BJS - [Frame 2] WebGPU uncaptured error (1): destroyed texture"), true);
    assert.equal(isWebGpuErrorMessage("GPUValidationError: invalid render pipeline"), true);
    assert.equal(isWebGpuErrorMessage("The powerPreference option is currently ignored on Windows"), false);
});

test("the hook tolerates unsupported WebGPU and bounds repeated error storage", async () => {
    const empty = {};
    runInNewContext("(" + installWebGpuErrorCapture.toString() + ")()", empty);
    assert.equal(empty.__probeGpuErrors.installed, false);
    let listener, logs = 0;
    class Adapter { async requestDevice() { return { addEventListener(_type, fn) { listener = fn; } }; } }
    const context = { GPUAdapter: Adapter, console: { error() { logs++; } } };
    runInNewContext("(" + installWebGpuErrorCapture.toString() + ")()", context);
    await new Adapter().requestDevice();
    for (let i = 0; i < 100; i++) listener({ error: { message: "bad submission" } });
    assert.equal(context.__probeGpuErrors.total, 100);
    assert.equal(context.__probeGpuErrors.messages.length, 20);
    assert.equal(logs, 20);
});

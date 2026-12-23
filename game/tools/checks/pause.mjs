// Exercise the actual native dialog with keyboard, pointer and simulated pad.
import assert from "node:assert/strict";
export default async ({ page, run, shot, log }) => {
    const press = (key) => page.keyboard.press(key);
    const focus = async (label) => assert.equal(await run(() => document.activeElement.textContent), label);
    const photo = async (label) => { if (process.env.SHOTS) await shot(process.env.SHOTS + "/" + label + ".png"); };
    await run(async () => {
        document.querySelector("#boot")?.remove();
        const g = SNOWFLOW;
        await g.ride(4, { render: true, drive: (i) => { i.tuck = .5; } });
        g.menu.open();
        await document.fonts.ready;
    });
    await focus("Resume");
    await photo("paused");
    await press("ArrowDown");
    await focus("Ride Modes");
    await press("ArrowDown");
    await focus("Gear");
    await press("Enter");
    await focus("Jackets");
    await press("ArrowRight");
    await focus("Boards");
    await press("ArrowDown");
    assert.ok(await run(() => document.activeElement.closest(".gl-gear-board") !== null));
    await press("Escape");
    await focus("Gear");
    await press("ArrowUp");
    await press("ArrowUp");
    for (let i = 0; i < 5; i++) await press("ArrowDown");
    await focus("Settings");
    await press("Enter");
    await focus("Riding HUD");
    await photo("settings");
    await press("Enter");
    await focus("Riding HUD");
    await press("Escape");
    await focus("Riding HUD");
    await press("Escape");
    await focus("Settings");
    await press("ArrowUp");
    await press("Enter");
    assert.equal(await run(() => document.activeElement.labels[0].textContent), "Device");
    await page.evaluate(() => document.fonts.ready);
    assert.match(await page.locator(".ctl-action .ctl-binding-summary").first().evaluate(el => getComputedStyle(el).fontFamily), /DM Sans/);
    await photo("studio-controls");
    await page.locator('[data-action="turnRight"]').click();
    assert.equal(await run(() => document.activeElement.dataset.focus), "turnRight-change-0");
    await press("Escape");
    assert.equal(await run(() => document.activeElement.dataset.action), "turnRight");
    await press("Escape");
    await focus("Controls");

    const result = await run(() => {
        const menu = SNOWFLOW.menu;
        const saved = Object.getOwnPropertyDescriptor(navigator, "getGamepads");
        const pad = { connected: true, buttons: Array.from({ length: 16 }, () => ({ pressed: false })), axes: [0, 0] };
        Object.defineProperty(navigator, "getGamepads", { value: () => [pad], configurable: true });
        const tap = (index) => {
            pad.buttons[index].pressed = true;
            menu._pad(.017);
            pad.buttons[index].pressed = false;
            menu._pad(.017);
        };
        try {
            tap(13);
            tap(0);
            tap(0);
            tap(4);
            const page = menu.section;
            const device = document.activeElement.labels?.[0]?.textContent;
            tap(1);
            return [page, device, document.activeElement.textContent];
        } finally {
            if (saved) Object.defineProperty(navigator, "getGamepads", saved);
            else delete navigator.getGamepads;
        }
    });
    assert.deepEqual(result, ["Controls", "Device", "Controls"]);
    for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 720 });
        assert.ok(await run(() => {
            const d = SNOWFLOW.menu.dialog;
            return d.scrollWidth <= d.clientWidth && [...d.querySelectorAll("nav:not([hidden]) button")].every((b) => b.getBoundingClientRect().height >= 44);
        }));
        await photo("pause-" + width);
    }
    await press("Escape");
    assert.equal(await run(() => SNOWFLOW.menu.isOpen), false);
    await run(() => {
        const g = SNOWFLOW;
        g.runs.start("score");
        g.menu.open();
    });
    await press("ArrowDown");
    await press("Enter");
    await focus("Restart timed run");
    await press("Enter");
    await focus("Cancel");
    await photo("confirm");
    await press("Escape");
    await focus("Restart timed run");
    await press("ArrowDown");
    await focus("Mill Creek");
    await press("Enter");
    await focus("Cancel");
    await press("Escape");
    await focus("Mill Creek");
    await press("ArrowDown");
    await focus("Events");
    await press("ArrowDown");
    await focus("Career");
    await press("Enter");
    await press("ArrowDown");
    await focus("Start a new career");
    await press("Enter");
    await focus("Cancel");
    assert.match(await run(() => SNOWFLOW.menu.confirm.textContent), /current run will end/);
    await press("Escape");
    await focus("Start a new career");
    await press("Escape");
    assert.equal(await run(() => SNOWFLOW.runs.state), "run");
    await page.getByRole("button", { name: "Leave the run", exact: true }).click();
    await focus("Cancel");
    await press("ArrowDown");
    await press("Enter");
    assert.deepEqual(await run(() => [SNOWFLOW.menu.isOpen, SNOWFLOW.runs.state]), [false, "free"]);
    await run(async () => {
        const g = SNOWFLOW;
        g.runs.start("score");
        await g.ride(2);
        g.runs.finish("Run complete");
        await g.ride(.1); // Deliver the finish event.
        g.results.update(.7); // Release the held-input guard before navigating.
    });
    await focus("Ride again");
    await press("ArrowDown");
    await focus("Free ride");
    await run(() => {
        const saved = Object.getOwnPropertyDescriptor(navigator, "getGamepads");
        const pad = { connected: true, buttons: [], axes: [0, -1] };
        Object.defineProperty(navigator, "getGamepads", { value: () => [pad], configurable: true });
        try {
            SNOWFLOW.results._pad();
        } finally {
            if (saved) Object.defineProperty(navigator, "getGamepads", saved);
            else delete navigator.getGamepads;
        }
    });
    await focus("Ride again");
    await press("Escape");
    assert.equal(await run(() => document.querySelectorAll("dialog[open]").length), 0);
    log("pause passed");
};

// Real hidden-game menu coverage. Optional SHOTS directory receives day/night,
// desktop/narrow Controls and enlarged-HUD previews. No human acceptance claim.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
export default async ({ run, page, shot, log }) => {
    const shots = process.env.SHOTS;
    const viewport = page.viewportSize();
    const saved = await run(async () => {
        const b = await import("/src/core/bindings.js"), h = await import("/src/ui/hudSettings.js");
        return { bindings: b.snapshotBindings(), hud: { ...h.hudSettings }, night: SNOWFLOW.night.enabled,
            open: SNOWFLOW.menu.isOpen, page: SNOWFLOW.menu.pageIndex };
    });
    try {
    const photo = async (name) => { if (shots) await shot(shots + "/" + name + ".png"); };
    await run(async () => {
        const g = SNOWFLOW;
        const b = await import("/src/core/bindings.js");
        b.resetBindings(); g.results.close(); g.menu.open(); g.menu.showPage("Controls");
        await document.fonts.ready;
    });
    await page.waitForTimeout(1000); // Loading-screen CSS fade is wall-time.
    const button = (name) => page.getByRole("button", { name, exact: true });
    const binding = (id, slot = 0) => run(async ({ id, slot }) => (await import("/src/core/bindings.js")).getBindings(id)[slot], { id, slot });
    const capture = async (name, key) => { await button(name).click(); await page.keyboard.press(key); };
    assert.deepEqual(await run(() => SNOWFLOW.menu.pages.map((p) => p.name)), ["Ride Modes", "Gear", "Goals & Records", "Controls", "Settings", "Multiplayer"]);
    await capture("Change primary for Turn left", "KeyH");
    assert.equal((await binding("turnLeft")).codes[0], "KeyH");
    assert.equal(await run(() => document.activeElement?.dataset.focus), "turnLeft-change-0");
    await button("Change primary for Turn left").click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(0);
    assert.equal(await run(() => document.querySelector(".ctl-capture").open), false);
    await button("Change primary for Turn left").click();
    await button("Cancel").click(); // Must not capture the Cancel click as Mouse0.
    assert.equal((await binding("turnLeft")).codes[0], "KeyH");
    await capture("Change primary for Turn left", "KeyD");
    await button("Cancel").click();
    assert.equal((await binding("turnLeft")).codes[0], "KeyH");
    await capture("Change primary for Turn left", "KeyD");
    await photo("controls-conflict");
    await button("Swap").click();
    assert.equal((await binding("turnLeft")).codes[0], "KeyD");
    assert.equal((await binding("turnRight")).codes[0], "KeyH");
    await button("Undo last binding change").click();
    assert.equal((await binding("turnLeft")).codes[0], "KeyH");
    await capture("Change primary for Turn left", "KeyD");
    await button("Replace").click();
    assert.equal(await binding("turnRight"), null);
    await button("Undo last binding change").click();
    await capture("Change alternate for Turn left", "F12");
    assert.equal((await binding("turnLeft", 1)).codes[0], "F12");
    assert.ok(await run(() => [...document.querySelectorAll(".ctl-key-active text")].some((n) => n.textContent === "F12")));
    await button("Unbind Turn left alternate").click();
    assert.equal(await binding("turnLeft", 1), null);
    await button("Reset this action").click();
    assert.equal((await binding("turnLeft")).codes[0], "KeyA");
    // Blur cancels, leaves saved mapping unchanged, and keeps a recoverable menu.
    await button("Change primary for Turn left").click();
    await run(() => window.dispatchEvent(new Event("blur")));
    await page.waitForTimeout(0);
    assert.equal(await run(() => document.querySelector(".ctl-capture").open), false);
    assert.equal((await binding("turnLeft")).codes[0], "KeyA");
    await button("Reset all keyboard bindings").click();
    await button("Cancel").click();
    await button("Reset all keyboard bindings").click();
    await button("Reset all").click();
    // Persisted state is read through the same schema as a reload, without
    // launching another GPU device simply to test localStorage serialization.
    assert.equal(await run(async () => {
        const b = await import("/src/core/bindings.js");
        return new b.BindingStore(localStorage).get("turnLeft")[0].codes[0];
    }), "KeyA");
    // A silent adapter may precede the pad in use. Test the actual poll path
    // while paused, a manual override, and returning to automatic prompts.
    const families = await run(async () => {
        const { pollInput } = await import("/src/core/input.js");
        const b = await import("/src/core/bindings.js");
        const pref = b.getGlyphPreference();
        const saved = Object.getOwnPropertyDescriptor(navigator, "getGamepads");
        const pads = ["USB adapter", "DualSense Wireless Controller", "Xbox Wireless Controller", "Nintendo Switch Pro Controller"]
            .map((id, index) => ({ id, index, connected: true, mapping: "standard", axes: [0, 0, 0, 0],
                buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }));
        Object.defineProperty(navigator, "getGamepads", { value: () => pads, configurable: true });
        const menu = SNOWFLOW.menu;
        const observed = [];
        const read = () => {
            pollInput();
            menu.controlsView.sync();
            observed.push(document.querySelector(".ctl-detail svg").dataset.family);
        };
        try {
            b.setGlyphPreference("auto");
            for (const i of [1, 2, 3, 0]) {
                pads[i].buttons[2].pressed = true;
                read();
                pads[i].buttons[2].pressed = false;
                pollInput();
            }
            const labels = [...document.querySelectorAll(".ctl-filters select")].find(n => n.labels[0].textContent === "Button labels");
            for (const value of ["playstation", "auto"]) {
                labels.value = value;
                labels.dispatchEvent(new Event("change"));
                read();
            }
        } finally {
            if (saved) Object.defineProperty(navigator, "getGamepads", saved);
            else delete navigator.getGamepads;
            b.setGlyphPreference(pref);
            b.noteDevice("keyboard");
            pollInput();
            menu.controlsView.sync();
        }
        return observed;
    });
    assert.deepEqual(families, ["playstation", "xbox", "nintendo", "generic", "playstation", "generic"]);
    const layouts = [];
    for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        for (const night of [false, true]) {
            await run(async (night) => { const g = SNOWFLOW; g.night.setEnabled(night); g.menu.showPage("Controls"); await g.ride(.1); }, night);
            await page.getByRole("combobox", { name: "Device", exact: true }).selectOption("keyboard");
            layouts.push(await run(() => {
                const menu = SNOWFLOW.menu.dialog;
                const list = document.querySelector(".ctl-action-list");
                const visible = [...menu.querySelectorAll("button,select,input")].filter((n) => !n.disabled && n.getClientRects().length);
                const rgb = (text) => text.trim().startsWith("#") ? text.trim().slice(1).match(/../g).map((v) => parseInt(v, 16)) : text.match(/[\d.]+/g).slice(0, 3).map(Number);
                const lum = (text) => rgb(text).map((v) => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0);
                const ratio = (a, b) => { a = lum(a); b = lum(b); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); };
                const style = getComputedStyle(menu), muted = getComputedStyle(menu.querySelector(".ctl-muted")), primary = getComputedStyle(SNOWFLOW.menu.direct);
                return { width: innerWidth, night: SNOWFLOW.night.enabled,
                    open: menu.open, visibleControls: visible.length,
                    sideways: menu.scrollWidth > menu.clientWidth || list.scrollWidth > list.clientWidth,
                    minimumButtonHeight: Math.min(...visible.filter((n) => n.tagName === "BUTTON").map((n) => n.getBoundingClientRect().height)),
                    bodyAccent: getComputedStyle(document.body).getPropertyValue("--accent").trim(),
                    menuFocus: getComputedStyle(menu).getPropertyValue("--dv-focus").trim(),
                    labels: document.querySelectorAll(".ctl-action").length,
                    contrast: { body: ratio(style.color, style.backgroundColor), secondary: ratio(muted.color, style.backgroundColor),
                        primary: ratio(primary.color, primary.backgroundColor), focus: ratio(style.getPropertyValue("--dv-focus"), style.backgroundColor) } };
            }));
            assert.equal(layouts.at(-1).open, true);
            assert.ok(layouts.at(-1).visibleControls > 20);
            assert.ok(Number.isFinite(layouts.at(-1).minimumButtonHeight));
            assert.equal(layouts.at(-1).sideways, false);
            assert.ok(layouts.at(-1).minimumButtonHeight >= 44);
            assert.equal(layouts.at(-1).bodyAccent, "#22f3ff");
            for (const [name, value] of Object.entries(layouts.at(-1).contrast)) assert.ok(value >= (name === "focus" ? 3 : 4.5), `${name} contrast ${value}`);
            await run(() => { SNOWFLOW.menu.dialog.querySelector(".pm-body").scrollTop = 0; document.querySelector(".ctl-action-list").scrollTop = 0; });
            await photo(`controls-${night ? "night" : "day"}-${width}`);
            await page.getByRole("combobox", { name: "Device", exact: true }).selectOption("gamepad");
            await run(() => document.querySelector(".ctl-detail").scrollIntoView({ block: "start" }));
            await photo(`controller-${night ? "night" : "day"}-${width}`);
            await run(async () => { SNOWFLOW.menu.showPage("Riding HUD"); const h = await import("/src/ui/hudSettings.js"); h.setHudSetting("textScale", 2); });
            await run(() => document.querySelector(".ctl-previews").scrollIntoView({ block: "start" }));
            await photo(`hud-${night ? "night" : "day"}-${width}`);
            assert.equal(await run(() => SNOWFLOW.menu.dialog.scrollWidth > SNOWFLOW.menu.dialog.clientWidth), false);
        }
    }
    await run(async () => {
        (await import("/src/ui/hudSettings.js")).setHudSetting("textScale", 1);
        SNOWFLOW.menu.showPage("Gear"); SNOWFLOW.menu.showPage("Gaps"); SNOWFLOW.menu.close();
    });
    await run(async () => {
        const bindings = await import("/src/core/bindings.js");
        bindings.clearBinding("pause", 0);
        bindings.clearBinding("pause", 1);
        await SNOWFLOW.ride(0.1);
        const rect = document.querySelector(".ride-pause").getBoundingClientRect();
        if (rect.left < 0 || rect.top < 0 || rect.height < 44 || Math.abs(innerWidth - rect.right - 16) > 1) {
            throw new Error("Pause recovery button must remain fully visible at the upper right");
        }
    });
    await button("Pause").click();
    assert.equal(await run(() => SNOWFLOW.menu.isOpen), true, "Pause button must recover access after keyboard pause bindings are cleared");
    if (process.env.CONTROLS_REPORT) writeFileSync(process.env.CONTROLS_REPORT, JSON.stringify({ layouts }, null, 2) + "\n");
    log("controls passed"); return { layouts };
    } finally {
        if (viewport) await page.setViewportSize(viewport);
        await run(async (saved) => {
            const b = await import("/src/core/bindings.js"), h = await import("/src/ui/hudSettings.js");
            b.cancelCapture(); b.restoreBindings(saved.bindings);
            for (const [key, value] of Object.entries(saved.hud)) h.setHudSetting(key, value);
            SNOWFLOW.night.setEnabled(saved.night);
            if (saved.open) { SNOWFLOW.menu.open(); SNOWFLOW.menu._page(saved.page); } else SNOWFLOW.menu.close();
        }, saved);
    }
};

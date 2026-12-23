import { ACTIONS, ACTION_BY_ID } from "../../core/actions.js";
import { input, setScheme } from "../../core/input.js";
import * as bindings from "../../core/bindings.js";
import { element, button, selectField } from "./dom.js";
import { deviceDiagram } from "./deviceDiagram.js";
import { createPracticeView } from "./practiceView.js";
import { wireActions } from "../dialogActions.js";
import "./controls.css";

const CONTEXTS = [["ground", "On snow"], ["air", "In air"], ["combat", "Combat"], ["camera", "Camera"], ["menus", "Menus & audio"], ["replay", "Replay"]];
const families = { xbox: "Xbox", playstation: "PlayStation", nintendo: "Nintendo Switch", generic: "Generic PC" };
/** Keep descriptor vocabulary and grouping in core/actions, not another map. */
export function actionInContext(action, context) {
    if (context === "all") return true;
    if (context === "menus") return action.contexts?.includes("global") || ["System", "Audio"].includes(action.group);
    if (context === "replay") return action.id === "replay";
    return action.contexts?.includes(context) || action.group?.toLowerCase() === context;
}
export function createControlsView({ coach } = {}) {
    const root = element("section", "", "ctl-page");
    let selected = ACTIONS[0]?.id;
    let context = "all", deviceMode = "auto", device = input.lastDevice || "keyboard", glyphFamily = "generic";
    let pending = null, sourceButton = null, lastScheme = "", lastDevice = "", captureStarted = false;
    const filters = element("div", "", "ctl-filters");
    const deviceField = selectField("Device", [["auto", "Follow last input"], ["keyboard", "Keyboard & mouse"], ["gamepad", "Controller"]], (value) => { deviceMode = value; sync(true); });
    const presetField = selectField("Controller preset", [["advanced", "Advanced"], ["classic", "Classic"]], (value) => { setScheme(value); sync(true); });
    const glyphField = selectField("Button labels", [["auto", "Automatic"], ...Object.entries(families)], bindings.setGlyphPreference);
    const contextField = selectField("Situation", [["all", "All actions"], ...CONTEXTS], (value) => {
        context = value;
        list.scrollTop = 0;
        renderList();
        renderDetail();
    });
    filters.append(deviceField.wrap, presetField.wrap, glyphField.wrap, contextField.wrap);

    const layout = element("div", "", "ctl-layout");
    const listPane = element("div", "", "ctl-list-pane");
    const listHeading = element("h3", "Actions", "ctl-list-title");
    const list = element("ul", "", "ctl-action-list");
    list.setAttribute("role", "list"); // Restore Safari list semantics with list-style:none.
    list.setAttribute("aria-labelledby", "ctl-list-title");
    listHeading.id = "ctl-list-title";
    listPane.append(listHeading, list);
    const detail = element("div", "", "ctl-detail");
    layout.append(listPane, detail);
    const foot = element("div", "", "ctl-footer");
    const status = element("p", "", "dv-status ctl-status");
    status.setAttribute("role", "status");
    const undo = button("Undo last binding change", () => {
        status.textContent = bindings.undoBindings() ? "Restored previous bindings. Use again to redo." : "No binding change to undo.";
        sync(true);
    });
    const reset = button("Reset all keyboard bindings", () => confirmReset());
    foot.append(undo, reset);
    root.append(filters, layout, foot, status);
    const practiceView = coach ? createPracticeView(coach) : null;
    if (practiceView) {
        const practice = button("Practice a move", () => {
            practiceView.element.hidden = !practiceView.element.hidden;
            practice.setAttribute("aria-expanded", String(!practiceView.element.hidden));
            if (!practiceView.element.hidden) practiceView.element.querySelector("select")?.focus();
        }, "ctl-practice");
        practice.setAttribute("aria-expanded", "false");
        practiceView.element.hidden = true;
        root.append(practice, practiceView.element);
    }

    const capture = element("dialog", "", "ctl-capture");
    capture.setAttribute("aria-labelledby", "ctl-capture-title");
    const captureTitle = element("h1", "Change binding");
    captureTitle.id = "ctl-capture-title";
    const captureMessage = element("p");
    const captureActions = element("div", "", "ctl-footer");
    capture.append(captureTitle, captureMessage, captureActions);
    root.append(capture);
    wireActions(capture);
    capture.addEventListener("cancel", () => { bindings.cancelCapture(); pending = null; });
    capture.addEventListener("close", () => { captureStarted = false; bindings.cancelCapture(); pending = null; sourceButton = null; capture.returnValue = ""; });

    function closeCapture() {
        captureStarted = false; bindings.cancelCapture(); pending = null;
        if (capture.open) capture.close();
    }
    function openCapture(title, message, actions, invoker) {
        bindings.cancelCapture(); pending = null;
        sourceButton = invoker || document.activeElement;
        captureTitle.textContent = title;
        captureMessage.textContent = message;
        for (const action of actions) if (action.textContent === "Cancel") action.dataset.bindingCancel = "";
        captureActions.replaceChildren(...actions);
        if (!capture.open) capture.showModal();
        actions.at(-1)?.focus(); // Safe Cancel is last; native dialog restores invoker.
    }
    function confirmReset() {
        openCapture("Reset keyboard bindings?", "This restores every primary and alternate keyboard/mouse control. Controller schemes are unchanged.", [
            button("Reset all", () => { bindings.resetBindings(); closeCapture(); status.textContent = "Default keyboard bindings restored."; sync(true); }),
            button("Cancel", closeCapture),
        ]);
    }
    function commit(resolve = "cancel") {
        if (!pending) return;
        const { id, slot, binding } = pending;
        const result = bindings.setBinding(id, slot, binding, { resolve });
        if (result.ok) {
            const label = ACTION_BY_ID[id]?.label || id;
            closeCapture(); sync(true);
            status.textContent = label + " saved. " + bindings.formatBinding(binding);
        } else if (result.conflicts?.length) {
            const names = result.conflicts.map((c) => ACTION_BY_ID[c.actionId || c.id]?.label || c.label || c.actionId || c.id).filter(Boolean);
            captureTitle.textContent = "This control is already used";
            captureMessage.textContent = `${bindings.formatBinding(binding)} also activates ${names.join(", ") || "another action"} in this situation. Swap exchanges bindings; Replace clears the conflicting binding. Cancel keeps everything as it was.`;
            captureActions.replaceChildren(button("Swap", () => commit("swap")), button("Replace", () => commit("replace")), button("Cancel", closeCapture));
            captureActions.lastElementChild.focus();
        } else {
            captureMessage.textContent = result.error || "That binding cannot be used. Your saved controls are unchanged.";
            captureActions.replaceChildren(button("Cancel", closeCapture));
            captureActions.lastElementChild.focus();
        }
    }
    function beginCapture(id, slot, invoker) {
        openCapture("Change " + ACTION_BY_ID[id].label, "Release the opening input, then press a key, hold a chord, click a mouse button or scroll. Escape cancels. Some system/browser shortcuts cannot be captured.", [button("Cancel", closeCapture)], invoker);
        captureStarted = true;
        bindings.startCapture(id, slot, { onCaptured: (binding) => {
            pending = { id, slot, binding };
            commit();
        } });
    }
    function currentBindings(id) { return bindings.getBindings(id, device, input.scheme); }
    function renderList() {
        const actions = ACTIONS.filter((a) => actionInContext(a, context));
        if (!actions.some((a) => a.id === selected)) selected = actions[0]?.id;
        const scroll = list.scrollTop;
        list.replaceChildren();
        for (const action of actions) {
            const item = element("li");
            const preview = () => {
                if (selected === action.id) return;
                selected = action.id;
                for (const row of list.querySelectorAll("button")) row.setAttribute("aria-pressed", String(row === select));
                renderDetail();
            };
            const select = button("", () => {
                preview();
                const edit = detail.querySelector("button, select");
                if (edit) edit.focus();
                else if (matchMedia("(max-width: 760px)").matches) detail.querySelector("h3").focus();
            }, "ctl-action");
            select.addEventListener("focus", preview);
            select.dataset.action = action.id;
            select.setAttribute("aria-pressed", String(selected === action.id));
            select.append(element("span", action.label), element("span", currentBindings(action.id).filter(Boolean).map((b) => bindings.formatBinding(b, { glyphFamily })).join(" / ") || "Unbound", "ctl-binding-summary"));
            item.append(select); list.append(item);
        }
        list.scrollTop = scroll;
        const active = list.querySelector('[aria-pressed="true"]');
        if (active && list.clientHeight) {
            const top = active.getBoundingClientRect().top - list.getBoundingClientRect().top;
            if (top < 0 || top + active.offsetHeight > list.clientHeight) list.scrollTop += top - list.clientHeight / 2;
        }
        if (!actions.length) list.append(element("li", "No actions in this situation."));
    }
    function renderDetail() {
        const action = ACTION_BY_ID[selected];
        detail.replaceChildren();
        if (!action) return;
        const heading = element("h3", action.label);
        heading.tabIndex = -1;
        const meaning = { hold: "Hold", press: "Press", chord: "Press together", "hold-release": "Hold to charge, release to jump" };
        const description = element("p", meaning[action.semantics] || "", "ctl-semantics");
        const figure = element("figure", "", "ctl-figure");
        figure.append(deviceDiagram(device, currentBindings(action.id), glyphFamily));
        const summary = element("div", "", "ctl-summary");
        summary.append(heading, description);
        detail.append(summary, figure);
        if (device === "gamepad") {
            const label = bindings.formatBinding(currentBindings(action.id)[0], { glyphFamily });
            detail.append(element("p", label === "—" ? "Keyboard only" : label, "ctl-pad-binding"));
        }
        const slots = element("div", "", "ctl-slots");
        if (device === "keyboard") currentBindings(action.id).forEach((binding, slot) => {
            const group = element("div", "", "ctl-slot");
            group.append(element("h4", slot ? "Alternate" : "Primary"), element("p", binding ? bindings.formatBinding(binding, { glyphFamily }) : "Unbound", "ctl-key-label"));
            const change = button((slot ? "Change alternate" : "Change primary"), () => beginCapture(action.id, slot, change));
            change.dataset.focus = action.id + "-change-" + slot;
            change.setAttribute("aria-label", change.textContent + " for " + action.label);
            const clear = button("Unbind", () => {
                const result = bindings.clearBinding(action.id, slot);
                status.textContent = result?.ok === false ? result.error || "Keep a route to pause and reset." : action.label + " " + (slot ? "alternate" : "primary") + " unbound.";
                sync(true);
            });
            clear.dataset.focus = action.id + "-clear-" + slot;
            clear.disabled = !binding;
            clear.setAttribute("aria-label", "Unbind " + action.label + (slot ? " alternate" : " primary"));
            group.append(change, clear);
            slots.append(group);
        });
        if (device === "keyboard") detail.append(slots);
        if (device === "keyboard") detail.append(button("Reset this action", () => {
            const result = bindings.resetAction(action.id);
            if (result?.ok === false) {
                const replace = () => {
                    const reset = bindings.resetAction(action.id, { resolve: "replace" });
                    if (reset?.ok === false) { captureMessage.textContent = reset.error || "Defaults could not be restored."; return; }
                    closeCapture(); sync(true); status.textContent = action.label + " defaults restored.";
                };
                openCapture("Restore this action's controls?", "Another action now uses a default control. Replace clears the conflicting bindings; Cancel keeps your current controls.", [button("Replace", replace), button("Cancel", closeCapture)]);
            } else { status.textContent = action.label + " defaults restored."; sync(true); }
        }));
        else if (action.id === "transfer") {
            const field = selectField("Transfer on the way up", Object.entries(bindings.transferLabels).map(([id, label]) =>
                [id, bindings.formatBinding({ type: "pad", label }, { glyphFamily })]), bindings.setTransferControl);
            field.select.value = bindings.transferControl;
            field.select.dataset.focus = "transfer-pad";
            detail.append(field.wrap);
        }
        if (action.id === "transfer") detail.append(element("p", "Press while climbing a wall to land on the deck. Without enough speed, you return to the wall.", "ctl-semantics"));
        if (device === "gamepad" && currentBindings(action.id).some((b) => /\bL3\b|\bR3\b/i.test(b?.label || ""))) detail.append(element("p", "Click the stick straight down.", "ctl-muted"));
        if (/^manual/.test(action.id)) {
            const line = device !== "gamepad"
                ? `Hold the manual and tap ${bindings.bindingLabel("tuck", { device: "keyboard" })} or ${bindings.bindingLabel("brake", { device: "keyboard" })} to center the needle.`
                : input.scheme === "advanced"
                    ? "Hold the trigger fully. If the needle rises, pull the left stick down. If it drops, push up. Release the trigger to finish."
                    : "Hold the stick forward or back. Nudge left or right to center the needle.";
            detail.append(element("p", line, "ctl-semantics"));
        }
        if (/^flip/.test(action.id)) {
            const extra = device === "gamepad" && input.scheme === "advanced" ? " Push the left stick up or down to tip the board." : "";
            detail.append(element("p", "Use a ramp or a drop for flips. A flat hop only tips the board." + extra, "ctl-semantics"));
        }
    }
    function sync(force = false) {
        const focused = document.activeElement;
        const focusKey = focused?.dataset?.focus;
        const focusAction = focused?.dataset?.action;
        device = deviceMode === "auto" ? input.lastDevice || "keyboard" : deviceMode;
        const family = bindings.getGlyphFamily();
        if (!force && lastDevice === device && lastScheme === input.scheme && family === glyphFamily) return;
        glyphFamily = family;
        lastDevice = device; lastScheme = input.scheme;
        root.dataset.device = device;
        presetField.select.value = input.scheme;
        glyphField.select.value = bindings.getGlyphPreference();
        glyphField.select.options[0].textContent = "Auto (" + families[bindings.detectPadFamily(input.padId)] + ")";
        deviceField.select.options[0].textContent = device === "gamepad" ? "Auto (controller)" : "Auto (keyboard)";
        glyphField.wrap.hidden = presetField.wrap.hidden = device !== "gamepad";
        foot.hidden = device !== "keyboard";
        // Intentional-device changes update labels without replacing the focused
        // filter or moving focus. Selected action survives the device transition.
        renderList(); renderDetail();
        practiceView?.sync();
        if (root.contains(focused) && focused.closest("[hidden]") && root.offsetParent) deviceField.select.focus();
        if (focused && !focused.isConnected && !capture.open) {
            const target = focusKey && root.querySelector(`[data-focus="${focusKey}"]`)
                || root.querySelector(`[data-action="${focusAction || selected}"]`);
            target?.focus({ preventScroll: true });
        }
    }
    const unsubscribe = bindings.onChange(() => {
        if (!capture.open) sync(true);
        // The input layer consumes Escape and blur before native dialog events.
        // finishCapture notifies before its callback, so wait until the callback
        // has either committed or presented a conflict before closing on cancel.
        else if (captureStarted && !bindings.getCapture().active) queueMicrotask(() => {
            if (capture.open && captureStarted && !pending && !bindings.getCapture().active) closeCapture();
        });
    });
    sync(true);
    function backToList() {
        if (!detail.contains(document.activeElement)) return false;
        list.querySelector('[aria-pressed="true"]')?.focus();
        return true;
    }
    return { element: root, sync, cancel: closeCapture, backToList,
        get glyphFamily() { return bindings.getGlyphFamily(); },
        get bumpers() { return ({ generic: "Bumpers", xbox: "LB/RB", playstation: "L1/R1", nintendo: "L/R" })[bindings.getGlyphFamily()]; },
        get capturing() { return capture.open; }, destroy() { closeCapture(); unsubscribe(); root.remove(); } };
}

import { HUD_SCHEMA, hudSettings, setHudSetting, onHudSettings } from "../hudSettings.js";
import { element, selectField } from "./dom.js";

/** Presentation only; the HUD owner applies these persistent preferences. */
export function createHudSettingsView() {
    const root = element("section", "", "ctl-page ctl-hud-settings");
    const help = element("p", "", "ctl-muted");
    root.append(help);
    const fields = element("div", "", "ctl-hud-fields");
    const controls = [];
    for (const spec of HUD_SCHEMA) {
        let input, wrap, output;
        if (spec.type === "select") {
            const field = selectField(spec.key === "preset" ? "Display" : spec.label, spec.options.map((v) => [v, v.charAt(0).toUpperCase() + v.slice(1)]), (v) => setHudSetting(spec.key, v));
            input = field.select; wrap = field.wrap;
        } else {
            wrap = element("div", "", "dv-field ctl-hud-field");
            input = element("input");
            input.type = spec.type === "boolean" ? "checkbox" : "range";
            input.id = "ctl-hud-" + spec.key;
            const label = element("label", spec.label); label.htmlFor = input.id;
            if (spec.type === "range") {
                input.min = spec.min; input.max = spec.max; input.step = spec.step;
                output = element("output"); output.htmlFor = input.id;
                input.addEventListener("input", () => setHudSetting(spec.key, Number(input.value)));
            } else input.addEventListener("change", () => setHudSetting(spec.key, input.checked));
            wrap.append(label, input);
            if (output) wrap.append(output);
        }
        controls.push({ spec, input, output }); fields.append(wrap);
    }
    const previews = element("div", "", "ctl-previews");
    const samples = [];
    for (const [theme, label] of [["day", "Bright snow preview"], ["night", "Night park preview"]]) {
        const figure = element("figure", "", "ctl-preview ctl-preview-" + theme);
        figure.setAttribute("data-dv-preserve", "");
        const sample = element("div", "", "ctl-preview-sample");
        sample.append(element("span", "62 km/h", "ctl-preview-speed"), element("strong", "Clean landing"), element("span", "Avalanche · keep moving", "ctl-preview-danger"));
        figure.append(element("figcaption", label), sample); previews.append(figure); samples.push(sample);
    }
    root.append(fields, previews);
    function sync() {
        help.textContent = {
            contextual: "Show cues as you ride. Choose what stays on screen below.",
            detailed: "Keep speed, scores and trick history on screen throughout the run.",
            hidden: "Hide riding information. You can still keep danger warnings on."
        }[hudSettings.preset];
        for (const { spec, input, output } of controls) {
            if (spec.type === "boolean") input.checked = hudSettings[spec.key]; else input.value = hudSettings[spec.key];
            if (output) { output.textContent = Math.round(hudSettings[spec.key] * 100) + "%"; input.setAttribute("aria-valuetext", output.textContent); }
        }
        for (const sample of samples) {
            sample.style.fontSize = hudSettings.textScale + "rem";
            sample.querySelector(".ctl-preview-speed").hidden = hudSettings.preset === "hidden" || (!hudSettings.speed && hudSettings.preset !== "detailed");
            sample.querySelector("strong").hidden = hudSettings.preset === "hidden";
            sample.querySelector(".ctl-preview-danger").hidden = hudSettings.preset === "hidden" && !hudSettings.danger;
        }
    }
    const unsubscribe = onHudSettings(sync); sync();
    return { element: root, sync, destroy() { unsubscribe(); root.remove(); } };
}

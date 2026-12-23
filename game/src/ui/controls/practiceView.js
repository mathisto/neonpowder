import { setHudSetting } from "../hudSettings.js";
import { element, button, selectField } from "./dom.js";
/** Coach owns lessons and progress. Controls only selects a real lesson. */
export function createPracticeView(coach) {
    const root = element("div", "", "ctl-teaching");
    root.append(element("h3", "Try it on the mountain"), element("p", "Choose one lesson. Practicing enables riding tips; return to the mountain with Resume. Offered tips and demonstrated moves are recorded separately.", "ctl-muted"));
    const field = selectField("Practice lesson", [], sync);
    const description = element("p");
    const progress = element("p", "", "ctl-muted");
    const status = element("p", "", "dv-status"); status.setAttribute("role", "status");
    const start = (revisit) => {
        setHudSetting("teaching", true);
        const ok = revisit ? coach.revisit(field.select.value) : coach.practice(field.select.value);
        status.textContent = ok ? "Lesson selected. Resume riding to practice when the line is clear." : "This lesson is unavailable.";
        sync();
    };
    root.append(field.wrap, description, progress, button("Practice lesson", () => start(false)), button("Revisit lesson", () => start(true)), status);
    function sync() {
        const lessons = coach.lessons || [];
        const old = field.select.value;
        field.select.replaceChildren(...lessons.map((lesson) => {
            const option = element("option", lesson.id.charAt(0).toUpperCase() + lesson.id.slice(1)); option.value = lesson.id; return option;
        }));
        if (lessons.some((lesson) => lesson.id === old)) field.select.value = old;
        const lesson = lessons.find((lesson) => lesson.id === field.select.value);
        description.textContent = lesson?.text || "No lessons available.";
        progress.textContent = lesson ? `${lesson.offered ? "Tip offered" : "Tip not offered yet"} · ${lesson.demonstrated ? "Move demonstrated" : "Not demonstrated yet"}${lesson.selected ? " · Selected for practice" : ""}` : "";
    }
    sync(); return { element: root, sync };
}

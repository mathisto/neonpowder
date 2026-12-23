export function element(tag, text = "", className = "") {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
}
export function button(label, action, className = "") {
    const node = element("button", label, "dv-button " + className);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
}
let serial = 0;
export function selectField(label, options, change) {
    const wrap = element("div", "", "dv-field");
    const text = element("label", label);
    const select = element("select");
    select.id = "np-control-" + ++serial;
    text.htmlFor = select.id;
    for (const [value, label] of options) {
        const option = element("option", label);
        option.value = value;
        select.append(option);
    }
    select.addEventListener("change", () => change(select.value));
    wrap.append(text, select);
    return { wrap, select };
}

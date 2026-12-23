/** Exact local Deliverator export; manifest pins every asset, including licenses.
 * Native compositions use the library's button/field/range contracts. No global
 * application adapter: the mountain, HUD, and expressive game type stay owned by
 * the game. Styles are requested only when the pause menu is constructed. */
export function loadMenuDesign() {
    if (document.getElementById("np-deliverator")) return;
    // The canonical palette uses --accent, also used by the game's riding HUD.
    // Preserve existing product variables on its body. Deliverator semantic
    // aliases resolve at :root and retain the canonical palette for menu UI.
    const existing = getComputedStyle(document.documentElement);
    for (const name of ["bg", "bg-alt", "bg-hl", "line", "fg", "muted", "accent", "red", "orange", "yellow", "green", "cyan", "blue", "magenta"]) {
        const value = existing.getPropertyValue("--" + name).trim();
        if (value && !document.body.style.getPropertyValue("--" + name)) document.body.style.setProperty("--" + name, value);
    }
    for (const [i, path] of ["palette/signal.css", "ui/tokens.css", "ui/controls.css", "ui/fields.css"].entries()) {
        const sheet = document.createElement("link");
        if (!i) sheet.id = "np-deliverator";
        sheet.rel = "stylesheet";
        sheet.href = "/vendor/deliverator/" + path;
        document.head.append(sheet);
    }
}

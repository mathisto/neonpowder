/**
 * Pause-menu entries that features add. Register them in `create(game)`: the
 * menu is built after every feature, reads the list once, saves the values
 * with its own and applies them at load.
 */

/** @type {any[]} */
export const extraOptions = [];
/** @type {{ name: string, build: (menu: any) => HTMLElement, sync?: () => void }[]} */
export const extraPages = [];

/**
 * @param {{ page?: "Game"|"Music"|"Graphics", kind: "select"|"check"|"range", key: string, label: string,
 *   def: any, options?: [any, string][], min?: number, max?: number, step?: number,
 *   fmt?: (v: number) => string, apply: (v: any) => void }} o
 */
export function addOption(o) {
    extraOptions.push({ page: "Game", ...o });
}

/** A page of its own. `build` returns a <section>; `sync` runs each time the menu opens. */
export function addPage(p) {
    extraPages.push(p);
}

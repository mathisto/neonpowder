/** Boughs have a finite load: contact emits once, then recovers gradually. */
export class TreeShedding {
    constructor() { this.times = new WeakMap(); }

    /** Fraction of the requested burst available; sustained scraping is silent. */
    take(tree, time, count) {
        if (count < 8) return 0;
        const last = this.times.get(tree);
        const elapsed = last === undefined ? 30 : Math.max(0, time - last);
        if (elapsed < 2.4) return 0;
        this.times.set(tree, time);
        return Math.min(1, elapsed / 30);
    }
}

/** A bounded deterministic cell window. Null results are cached too. */
export class PlacementWindow {
    constructor() {
        this.cells = new Map();
        this.bounds = [NaN, NaN, NaN, NaN];
        this.source = null;
    }

    update(x0, z0, x1, z1, source, create) {
        const b = this.bounds;
        if (this.source === source && b[0] === x0 && b[1] === z0 && b[2] === x1 && b[3] === z1) return false;
        const old = this.source === source ? this.cells : new Map(), next = new Map();
        for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
            const key = x + "," + z;
            next.set(key, old.has(key) ? old.get(key) : create(x, z));
        }
        this.cells = next;
        this.source = source;
        b[0] = x0; b[1] = z0; b[2] = x1; b[3] = z1;
        return true;
    }
}

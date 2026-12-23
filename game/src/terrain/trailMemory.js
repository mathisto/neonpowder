// Return visits to a player's own line. Retain the actual swept sections,
// including their measured skid width, pressure, stroke side and fracture.
// The 80 m texture stays the authority nearby. This ring only restores a
// section when it has left the window and comes back. No new GPU buffer.
const LIMIT = 4096, STRIDE = 13;
const BUDGET = 3;

export class TrailMemory {
    constructor() {
        this.rows = new Float32Array(LIMIT * STRIDE);
        this.reset();
    }

    reset() {
        this.next = this.count = this.start = this.age = 0;
        this.x = this.z = Infinity;
    }

    // Join short, nearly straight adjacent samples for storage only. Keep
    // discontinuities at takeoffs, bends and abrupt changes of pressure.
    record(ax, az, x, z, radius, depth, ridge, comp, side, scale, body, fracture) {
        const r = this.rows;
        let i = ((this.next + LIMIT - 1) % LIMIT) * STRIDE;
        const dx = x - r[i], dz = z - r[i+1], len2 = dx*dx + dz*dz;
        const join = this.count && r[i+12] > 0 && len2 < 0.64 && r[i+10] === +body &&
            Math.abs(ax - r[i+2]) + Math.abs(az - r[i+3]) < 0.025 &&
            (ax-r[i])*dx + (az-r[i+1])*dz > 0 && (x-ax)*dx + (z-az)*dz > 0 &&
            ((ax-r[i])*dz - (az-r[i+1])*dx)**2 < 0.0004*len2 &&
            Math.abs(radius-r[i+4]) < 0.04 && Math.abs(depth-r[i+5]) < 0.014 &&
            Math.abs(side-r[i+8]) < 0.14 && Math.abs(scale-r[i+9]) < 0.04 &&
            (r[i+11] >= 0.2) === (fracture >= 0.2) && (r[i+11] < 0) === (fracture < 0);
        if (!join) {
            i = this.next * STRIDE;
            this.next = (this.next + 1) % LIMIT;
            this.count = Math.min(LIMIT, this.count + 1);
            r[i] = ax; r[i+1] = az;
        }
        r[i+2] = x; r[i+3] = z; r[i+4] = radius; r[i+5] = depth;
        r[i+6] = ridge; r[i+7] = comp; r[i+8] = side; r[i+9] = scale;
        r[i+10] = +body; r[i+11] = fracture;
        // Positive birth age is resident, negative has left. Offset by one
        // so a stroke made at time zero also has an unambiguous sign.
        r[i+12] = this.age + 1;
    }

    update(field, dt, rate) {
        this.age += dt * rate;
        if (!this.count || !(dt > 0)) return;
        const { x, y: z } = field.center;
        if (Math.abs(x-this.x) < 1 && Math.abs(z-this.z) < 1) return;
        this.x = x; this.z = z;
        let drawn = 0;
        const r = this.rows;
        const outer = field.size * 0.5 - 3, inner = outer - 3;
        const first = this.start;
        for (let j = 0; j < this.count; j++) {
            const slot = (first+j) % this.count;
            const i = slot * STRIDE;
            const d = Math.max(Math.abs(r[i+2]-x),Math.abs(r[i+3]-z),Math.abs(r[i]-x),Math.abs(r[i+1]-z));
            if (r[i+12] >= 0) {
                if (d > outer) r[i+12] *= -1;
                continue;
            }
            if (d > inner) continue;
            if (drawn >= BUDGET) {
                this.x = Infinity;
                this.start = slot;
                break;
            }
            const age = Math.max(0, this.age + 1 + r[i+12]);
            const depth = r[i+5]*Math.exp(-age/400);
            const ridge = r[i+6]*Math.exp(-age/250);
            const comp = r[i+7]*Math.exp(-age/300);
            const wrote = field.stroke(r[i],r[i+1],r[i+2],r[i+3],r[i+4],depth,ridge,comp,r[i+8],r[i+9],!!r[i+10]);
            if (wrote === false) {
                this.x = Infinity;
                this.start = slot;
                break;
            }
            if (field.snowpack.enabled && r[i+11] >= 0) {
                field.snowpack.sweep(r[i],r[i+1],r[i+2],r[i+3],r[i+4],ridge,r[i+8],comp,r[i+11],true);
            }
            r[i+12] *= -1;
            drawn++;
        }
    }
}

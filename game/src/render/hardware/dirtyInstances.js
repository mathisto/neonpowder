/** Compare only live instances against the last successful GPU upload. */
export class DirtyInstances {
    constructor(data, stride) {
        this.previous = data.slice();
        this.stride = stride;
        this.first = this.count = 0;
    }

    scan(data, instances) {
        const last = instances * this.stride, old = this.previous;
        let first = 0, end = last;
        while (first < last && data[first] === old[first]) first++;
        if (first === last) { this.count = 0; return false; }
        while (end > first && data[end - 1] === old[end - 1]) end--;
        this.first = Math.floor(first / this.stride);
        this.count = Math.ceil(end / this.stride) - this.first;
        return true;
    }

    acknowledge(data) {
        const first = this.first * this.stride, end = first + this.count * this.stride;
        for (let i = first; i < end; i++) this.previous[i] = data[i];
    }
}

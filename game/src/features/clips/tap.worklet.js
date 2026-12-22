/** Copies what it hears to the page, 2048 samples at a time, stamped with the audio clock. */
/* global AudioWorkletProcessor, currentFrame, registerProcessor */
class ClipTap extends AudioWorkletProcessor {
    constructor() {
        super();
        this.buf = new Float32Array(4096);
        this.n = 0;
        this.at = 0;
    }

    process(inputs) {
        const l = inputs[0][0], r = inputs[0][1] || l;
        if (this.n === 0) this.at = currentFrame;
        for (let i = 0; i < 128; i++) {
            this.buf[this.n * 2] = l ? l[i] : 0;
            this.buf[this.n * 2 + 1] = r ? r[i] : 0;
            this.n++;
        }
        if (this.n >= 2048) {
            const out = this.buf.slice();
            this.port.postMessage({ at: this.at, pcm: out }, [out.buffer]);
            this.n = 0;
        }
        return true;
    }
}
registerProcessor("clip-tap", ClipTap);

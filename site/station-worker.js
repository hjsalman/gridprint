// Gridprint live station: AudioWorklet tap. Runs on the audio thread and only batches raw
// microphone samples (128-frame render quanta) into 2048-sample blocks for the main thread,
// where the lightweight estimator in station.js does the maths.
class GridprintTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(2048);
    this.n = 0;
  }
  process(inputs, outputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      let i = 0;
      while (i < ch.length) {
        const k = Math.min(ch.length - i, this.buf.length - this.n);
        this.buf.set(ch.subarray(i, i + k), this.n);
        this.n += k; i += k;
        if (this.n === this.buf.length) {
          this.port.postMessage({ x: this.buf, frame: currentFrame + i }, [this.buf.buffer]);
          this.buf = new Float32Array(2048);
          this.n = 0;
        }
      }
    }
    const out = outputs[0] && outputs[0][0];
    if (out) out.fill(0);
    return true;
  }
}
registerProcessor('gridprint-tap', GridprintTap);

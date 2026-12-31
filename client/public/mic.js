// Converts microphone audio to 16 kHz, 16-bit mono in 40 ms chunks.
class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.step = sampleRate / 16000; this.pos = 0; this.sum = 0; this.n = 0; this.out = new Int16Array(640); this.len = 0; }
  process(inputs) {
    const ch = inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.sum += ch[i]; this.n++; this.pos++;
      if (this.pos >= this.step) {
        this.pos -= this.step;
        const v = Math.max(-1, Math.min(1, this.sum / this.n));
        this.sum = 0; this.n = 0;
        this.out[this.len++] = v * 32767;
        if (this.len === 640) { const b = this.out.slice().buffer; this.port.postMessage(b, [b]); this.len = 0; }
      }
    }
    return true;
  }
}
registerProcessor('mic', Mic);

import type { Lang } from '../../shared/types.js';
import { LANG_NAME } from '../../shared/scenarios.js';

export class Mic {
  private ctx?: AudioContext;
  private stream?: MediaStream;
  open = false;
  async start(onChunk: (b: ArrayBuffer) => void): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    this.ctx = new AudioContext();
    await this.ctx.audioWorklet.addModule('/mic.js');
    const node = new AudioWorkletNode(this.ctx, 'mic', { numberOfOutputs: 0 });
    node.port.onmessage = (e) => { if (this.open) onChunk(e.data as ArrayBuffer); };
    this.ctx.createMediaStreamSource(this.stream).connect(node);
  }
  stop() { this.open = false; this.stream?.getTracks().forEach((t) => t.stop()); void this.ctx?.close(); this.ctx = undefined; }
}

/** Plays the caller through a phone-line filter with a soft training beep, so a recording can always be told from a real call. */
export class Speaker {
  private ctx = new AudioContext();
  private input: AudioNode;
  private at = 0;
  private live = new Set<AudioBufferSourceNode>();
  private beeps?: ReturnType<typeof setInterval>;
  constructor() {
    const hp = new BiquadFilterNode(this.ctx, { type: 'highpass', frequency: 300 });
    const lp = new BiquadFilterNode(this.ctx, { type: 'lowpass', frequency: 3600 });
    const gain = new GainNode(this.ctx, { gain: 1.3 });
    hp.connect(lp).connect(gain).connect(this.ctx.destination);
    this.input = hp;
  }
  resume() { return this.ctx.resume(); }
  startBeeps() { this.beep(); this.beeps = setInterval(() => this.beep(), 12_000); }
  private tone(freq: number, from: number, secs: number, level: number) {
    const o = new OscillatorNode(this.ctx, { frequency: freq }), g = new GainNode(this.ctx, { gain: 0 }), t = this.ctx.currentTime + from;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.02); g.gain.setValueAtTime(level, t + secs - 0.02); g.gain.linearRampToValueAtTime(0, t + secs);
    o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + secs);
  }
  private beep() { this.tone(1400, 0, 0.09, 0.035); this.tone(1400, 0.16, 0.09, 0.035); }
  ring() { for (const at of [0, 0.6]) { this.tone(400, at, 0.4, 0.08); this.tone(450, at, 0.4, 0.08); } }
  push(pcm: ArrayBuffer) {
    const s = new Int16Array(pcm, 0, pcm.byteLength >> 1);
    if (!s.length) return;
    const buf = this.ctx.createBuffer(1, s.length, 24000), ch = buf.getChannelData(0);
    for (let i = 0; i < s.length; i++) ch[i] = s[i] / 32768;
    const src = new AudioBufferSourceNode(this.ctx, { buffer: buf });
    src.connect(this.input);
    this.at = Math.max(this.at, this.ctx.currentTime + 0.06);
    src.start(this.at);
    this.at += buf.duration;
    this.live.add(src);
    src.onended = () => this.live.delete(src);
  }
  get talking() { return this.ctx.currentTime < this.at; }
  flush() { for (const s of this.live) try { s.stop(); } catch { /* finished */ } this.live.clear(); this.at = 0; }
  close() { this.flush(); clearInterval(this.beeps); void this.ctx.close(); }
}

const deviceVoice = (lang: Lang) => window.speechSynthesis?.getVoices().find((v) => v.lang.replace('_', '-').toLowerCase().startsWith(lang));
export const deviceSpeaks = (lang: Lang) => !!deviceVoice(lang);
/** Backup mode borrows the device's own voice when it has one for the language. */
export function sayWithDevice(text: string, lang: Lang, done: () => void): boolean {
  const synth = window.speechSynthesis;
  const voice = deviceVoice(lang);
  if (!voice) return false;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice; u.lang = LANG_NAME[lang].code; u.onend = done; u.onerror = done;
  synth.speak(u);
  return true;
}
export const hushDevice = () => window.speechSynthesis?.cancel();

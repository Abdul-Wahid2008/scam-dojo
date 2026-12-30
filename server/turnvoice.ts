import { z } from 'zod';
import type { OpenVoice, VoiceLink } from './ai.js';
import type { Config } from './config.js';
import { LANG_NAME } from '../shared/scenarios.js';
import type { Lang } from '../shared/types.js';
import { breaksRules, redact } from '../shared/safety.js';
import { VoiceRefused } from './openrouter.js';

/**
 * The second voice route. Each turn is two ordinary HTTPS requests: a model listens to the recording and writes the
 * caller's next line, then a speech model says it. Slower than a live link, but it works on networks that block
 * WebSockets, and the line is checked before anyone hears it.
 */
export const TURN_ROUTE = 'turn-by-turn';

const SCRIPT_NAME: Record<Lang, string> = { en: 'Latin', hi: 'Devanagari', te: 'Telugu' };
export const TurnReplySchema = z.object({
  heard: z.string().describe('exactly what the listener said in the recording, in the script of the language they spoke; empty if there is no speech'),
  say: z.string().describe('the caller\'s next line, spoken words only, one or two short sentences'),
});
const format = (lang: Lang) => `

ANSWER FORMAT
Reply with JSON. "heard" is a faithful transcript of the listener's recording, or empty if there is none. "say" is your next line in character: only words to be spoken, no stage directions. Write both in ${LANG_NAME[lang].english}, using ${SCRIPT_NAME[lang]} script.`;

/** Wraps 16 kHz mono 16-bit sound in a WAV header. */
export function wav(pcm: Buffer, rate = 16000): Buffer {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
/** Brings any speech model's sound to the 24 kHz the browser plays, smooth across chunk edges. */
export function resampler(rate: number): (pcm: Buffer) => Buffer {
  if (rate === 24000) return (pcm) => pcm;
  const step = rate / 24000;
  let waiting: number[] = [], base = 0, k = 0; // `waiting` starts at input sample `base`; `k` is the next output sample
  return (pcm) => {
    for (let i = 0; i + 1 < pcm.length; i += 2) waiting.push(pcm.readInt16LE(i));
    const out: number[] = [];
    // Averaging over one step keeps the high tones that 24 kHz cannot hold from turning into hiss.
    for (; Math.floor((k + 1) * step) - base < waiting.length; k++) {
      const from = Math.floor(k * step) - base, to = Math.floor((k + 1) * step) - base;
      let sum = 0;
      for (let i = from; i <= to; i++) sum += waiting[i];
      out.push(Math.round(sum / (to - from + 1)));
    }
    const used = Math.min(waiting.length, Math.floor(k * step) - base);
    waiting = waiting.slice(used); base += used;
    const buf = Buffer.alloc(out.length * 2);
    out.forEach((v, i) => buf.writeInt16LE(v, i * 2));
    return buf;
  };
}
export function loudness(pcm: Buffer): number {
  let sum = 0;
  const n = pcm.length >> 1;
  for (let i = 0; i < n; i++) sum += pcm.readInt16LE(i * 2) ** 2;
  return n ? Math.sqrt(sum / n) : 0;
}

const BYTES_PER_MS = 32; // 16 kHz, 16-bit
const MAX_RECORDING = 30_000 * BYTES_PER_MS;
const SPEECH_LEVEL = 500, SILENCE_MS = 800, LEAD_MS = 240, MIN_SPEECH_MS = 250;

export type TurnReply = z.infer<typeof TurnReplySchema>;
export interface TurnMessage { role: 'visitor' | 'caller'; text?: string; wav?: Buffer }
/** What an AI service has to offer to carry a call turn by turn. */
export interface TurnService {
  write(model: string, system: string, messages: TurnMessage[], schema: typeof TurnReplySchema, signal: AbortSignal): Promise<TurnReply>;
  /** 16-bit mono sound, in pieces as it is made. */
  speak(model: string, text: string, voice: string, signal: AbortSignal): AsyncIterable<{ pcm: Uint8Array; rate: number }>;
}

export function turnVoice(cfg: Config, service: TurnService): OpenVoice {
  return async (o, on) => {
    let system = o.system, closed = false, recording = o.mode === 'open', talkingUntil = 0, speechModel = 0;
    let chunks: Buffer[] = [], size = 0, loudMs = 0, quietMs = 0;
    let job: AbortController | undefined;
    const past: TurnMessage[] = o.history.map((t) => ({ role: t.speaker === 'scammer' ? 'caller' : 'visitor', text: t.text }));
    const clear = () => { chunks = []; size = 0; loudMs = 0; quietMs = 0; };

    const write = async (said: Omit<TurnMessage, 'role'>, signal: AbortSignal) => {
      let last: unknown;
      for (const model of cfg.TURN_MODELS) {
        try { return await service.write(model, system + format(o.lang), [...past.slice(-16), { role: 'visitor', ...said }], TurnReplySchema, AbortSignal.any([signal, AbortSignal.timeout(12_000)])); }
        catch (e) { if (signal.aborted) throw e; last = e; }
      }
      throw last;
    };
    const speak = async (text: string, signal: AbortSignal) => {
      let last: unknown, sent = false;
      for (let i = 0; i < cfg.SPEECH_MODELS.length; i++) {
        const at = (speechModel + i) % cfg.SPEECH_MODELS.length, model = cfg.SPEECH_MODELS[at];
        try {
          let odd: Buffer = Buffer.alloc(0), to24k: ReturnType<typeof resampler> | undefined;
          for await (const part of service.speak(model, text, o.voice, AbortSignal.any([signal, AbortSignal.timeout(30_000)]))) {
            if (signal.aborted) return;
            to24k ??= resampler(part.rate);
            const all = Buffer.concat([odd, part.pcm]), whole = all.length - (all.length % 2);
            odd = all.subarray(whole);
            const pcm = to24k(all.subarray(0, whole));
            if (!pcm.length) continue;
            sent = true;
            talkingUntil = Math.max(Date.now(), talkingUntil) + pcm.length / 48;
            on.audio(pcm);
          }
          if (!sent) throw new Error('no sound came back');
          speechModel = at; // keep one voice for the rest of the call
          return;
        } catch (e) { if (signal.aborted || sent) throw e; last = e; }
      }
      throw last;
    };
    const turn = async (said: Omit<TurnMessage, 'role'>) => {
      job?.abort();
      const mine = job = new AbortController();
      try {
        const r = await write(said, mine.signal);
        if (mine.signal.aborted || closed) return;
        const heard = said.text ?? redact(r.heard).text.trim();
        if (said.text === undefined) {
          if (!heard) { on.turnEnd(false); return; }
          on.heard(heard);
          if (closed) return; // the listener asked to stop
        }
        past.push({ role: 'visitor', text: heard });
        // A line that breaks a rule is reported but never spoken. The call then asks for another.
        on.spoke(r.say);
        if (!breaksRules(r.say)) { past.push({ role: 'caller', text: r.say }); await speak(r.say, mine.signal); }
        if (!mine.signal.aborted && !closed) on.turnEnd(false);
      } catch (e) {
        if (mine.signal.aborted || closed) return;
        closed = true;
        on.closed(e instanceof VoiceRefused ? e.code : undefined);
      }
    };
    const finishRecording = () => {
      const pcm = Buffer.concat(chunks), enough = size >= MIN_SPEECH_MS * BYTES_PER_MS;
      clear();
      if (!enough) { on.turnEnd(false); return; }
      void turn({ wav: wav(pcm) });
    };

    const link: VoiceLink = {
      audio: (pcm) => {
        if (closed || !recording) return;
        if (o.mode === 'open') {
          // Without headphones the microphone also hears the caller, so it only listens once the caller has finished.
          if (Date.now() < talkingUntil + 200) { clear(); return; }
          const ms = pcm.length / BYTES_PER_MS, loud = loudness(pcm) > SPEECH_LEVEL;
          if (loud) { loudMs += ms; quietMs = 0; } else quietMs += ms;
          chunks.push(pcm); size += pcm.length;
          if (loudMs < MIN_SPEECH_MS) {
            if (quietMs > SILENCE_MS) loudMs = 0;
            while (size > (LEAD_MS + SILENCE_MS + MIN_SPEECH_MS) * BYTES_PER_MS) size -= chunks.shift()!.length;
          } else if (quietMs >= SILENCE_MS || size >= MAX_RECORDING) finishRecording();
          return;
        }
        if (size < MAX_RECORDING) { chunks.push(pcm); size += pcm.length; }
      },
      talk: (start) => {
        if (closed) return;
        if (start) { job?.abort(); talkingUntil = 0; clear(); recording = true; } else { recording = false; finishRecording(); }
      },
      text: (text) => { if (!closed) { talkingUntil = 0; clear(); void turn({ text }); } },
      steer: (next) => { system = next; },
      close: () => { closed = true; job?.abort(); clear(); },
      resumeHandle: () => undefined,
    };
    return link;
  };
}

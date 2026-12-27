import { ActivityHandling, GoogleGenAI, Modality, type LiveServerMessage, type Session } from '@google/genai';
import { z } from 'zod';
import { providerOf, type Config } from './config.js';
import { openRouterGenerator, openRouterVoice } from './openrouter.js';
import { TURN_ROUTE, turnVoice } from './turnvoice.js';
import type { Lang, Turn } from '../shared/types.js';
import { LANG_NAME } from '../shared/scenarios.js';

export function makeClient(cfg: Config): GoogleGenAI {
  return new GoogleGenAI({ apiKey: cfg.GEMINI_API_KEY, httpOptions: { apiVersion: 'v1beta', ...(cfg.GEMINI_BASE_URL ? { baseUrl: cfg.GEMINI_BASE_URL } : {}) } });
}

export type Generate = <T>(schema: z.ZodType<T>, system: string, prompt: string, timeoutMs: number) => Promise<T>;

/** Structured generation that walks down the model list and never returns unvalidated output. */
export function generator(ai: GoogleGenAI, models: string[]): Generate {
  return async (schema, system, prompt, timeoutMs) => {
    const deadline = Date.now() + timeoutMs;
    let last: unknown = new Error('no model configured');
    for (const model of models) {
      const left = deadline - Date.now();
      if (left < 300) break;
      try {
        const res = await ai.models.generateContent({
          model, contents: prompt,
          config: { systemInstruction: system, temperature: 0.2, responseMimeType: 'application/json', responseJsonSchema: z.toJSONSchema(schema), abortSignal: AbortSignal.timeout(left) },
        });
        return schema.parse(JSON.parse(res.text ?? ''));
      } catch (e) { last = e; }
    }
    throw last;
  };
}

export interface Services { provider: 'openrouter' | 'google'; generate(models: string[]): Generate; voices: string[]; openVoice: OpenVoice }
export function services(cfg: Config): Services | null {
  const provider = providerOf(cfg);
  if (!provider) return null;
  if (provider === 'openrouter') return { provider, voices: cfg.LIVE_MODELS, generate: (m) => openRouterGenerator(cfg, m), openVoice: openRouterVoice(cfg, turnVoice(cfg), TURN_ROUTE) };
  const ai = makeClient(cfg);
  return { provider, voices: cfg.LIVE_MODELS.filter((m) => m !== TURN_ROUTE), generate: (m) => generator(ai, m), openVoice: voiceOpener(ai) };
}

export interface VoiceEvents {
  audio(pcm: Buffer): void;
  heard(text: string): void;
  spoke(text: string): void;
  turnEnd(interrupted: boolean): void;
  /** The reason is given when trying again cannot help. */
  closed(reason?: string): void;
  goAway(): void;
}
export interface VoiceLink {
  audio(pcm: Buffer): void;
  talk(on: boolean): void;
  text(text: string): void;
  steer(system: string): void;
  close(): void;
  /** Token that lets a new connection carry on this one. */
  resumeHandle(): string | undefined;
}
export interface VoiceOptions {
  model: string; system: string; voice: string; lang: Lang; mode: 'hold' | 'open'; history: Turn[]; resume?: string;
}
export type OpenVoice = (o: VoiceOptions, on: VoiceEvents) => Promise<VoiceLink>;

export function voiceOpener(ai: GoogleGenAI, timeoutMs = 8000): OpenVoice {
  return async (o, on) => {
    let handle = o.resume;
    let closed = false;
    const seed = o.history.length > 0 && !o.resume;
    let markReady!: () => void, markFailed!: (e: Error) => void;
    const ready = new Promise<void>((res, rej) => { markReady = res; markFailed = rej; });
    ready.catch(() => {});
    const onmessage = (m: LiveServerMessage) => {
      if (m.setupComplete) markReady();
      if (m.sessionResumptionUpdate?.resumable && m.sessionResumptionUpdate.newHandle) handle = m.sessionResumptionUpdate.newHandle;
      if (m.goAway) on.goAway();
      const c = m.serverContent;
      if (!c) return;
      if (c.inputTranscription?.text) on.heard(c.inputTranscription.text);
      if (c.outputTranscription?.text) on.spoke(c.outputTranscription.text);
      for (const p of c.modelTurn?.parts ?? [])
        if (p.inlineData?.data && !p.thought) on.audio(Buffer.from(p.inlineData.data, 'base64'));
      if (c.interrupted) on.turnEnd(true);
      else if (c.turnComplete) on.turnEnd(false);
    };
    const connecting = ai.live.connect({
      model: o.model,
      config: {
        responseModalities: [Modality.AUDIO],
        systemInstruction: o.system,
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: o.voice } } },
        inputAudioTranscription: { languageCodes: [LANG_NAME[o.lang].code] },
        outputAudioTranscription: {},
        realtimeInputConfig: o.mode === 'hold'
          ? { automaticActivityDetection: { disabled: true }, activityHandling: ActivityHandling.START_OF_ACTIVITY_INTERRUPTS }
          : { automaticActivityDetection: { silenceDurationMs: 700, prefixPaddingMs: 200 } },
        sessionResumption: o.resume ? { handle: o.resume } : {},
        contextWindowCompression: { slidingWindow: {} },
        ...(seed ? { historyConfig: { initialHistoryInClientContent: true } } : {}),
      },
      callbacks: {
        onmessage,
        onerror: () => markFailed(new Error('voice link error')),
        onclose: () => { markFailed(new Error('voice link closed')); if (!closed) { closed = true; on.closed(); } },
      },
    });
    let session: Session;
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error('voice link timed out')), timeoutMs); });
    try {
      session = await Promise.race([connecting, timeout, ready.then(() => connecting)]);
      await Promise.race([ready, timeout]);
    } catch (e) {
      closed = true;
      connecting.then((s) => s.close()).catch(() => {});
      throw e;
    } finally { clearTimeout(timer); }

    if (seed)
      session.sendClientContent({ turns: o.history.map((t) => ({ role: t.speaker === 'scammer' ? 'model' : 'user', parts: [{ text: t.text }] })), turnComplete: true });

    const safely = (fn: () => void) => { if (!closed) try { fn(); } catch { /* the close event handles recovery */ } };
    return {
      audio: (pcm) => safely(() => session.sendRealtimeInput({ audio: { data: pcm.toString('base64'), mimeType: 'audio/pcm;rate=16000' } })),
      talk: (start) => safely(() => session.sendRealtimeInput(start ? { activityStart: {} } : { activityEnd: {} })),
      text: (text) => safely(() => {
        if (o.mode === 'hold') session.sendRealtimeInput({ activityStart: {} });
        session.sendRealtimeInput({ text });
        if (o.mode === 'hold') session.sendRealtimeInput({ activityEnd: {} });
      }),
      steer: (system) => safely(() => session.sendContextUpdate({ systemInstruction: system })),
      close: () => { closed = true; try { session.close(); } catch { /* already closed */ } },
      resumeHandle: () => handle,
    };
  };
}

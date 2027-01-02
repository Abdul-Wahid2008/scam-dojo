import { Agent } from 'node:https';
import WebSocket from 'ws';
import { z } from 'zod';
import type { Turn } from '../shared/types.js';
import type { Generate, OpenVoice } from './ai.js';
import { shareOfTime, type Config } from './config.js';
import type { TurnService } from './turnvoice.js';
import voices from './voices.json' with { type: 'json' };

/** OpenRouter client. Its realtime voice API is an alpha and may change. */
export const slug = (model: string) => (model.includes('/') ? model : `google/${model}`);

export class VoiceRefused extends Error {
  constructor(readonly code: 'no_credit' | 'no_access' | 'ai_unreachable', message: string) { super(message); }
}

export const refusal = (status: number | undefined, detail: string) =>
  new VoiceRefused(status === 402 ? 'no_credit' : status === 401 || status === 403 ? 'no_access' : 'ai_unreachable', `OpenRouter answered ${status}: ${detail.slice(0, 200)}`);

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | { type: 'input_audio'; input_audio: { data: string; format: 'wav' | 'mp3' } }[];
}

export async function post(cfg: Config, path: string, body: object, signal: AbortSignal): Promise<Response> {
  const res = await fetch(cfg.OPENROUTER_BASE_URL + path, {
    method: 'POST', signal, headers: { authorization: `Bearer ${cfg.OPENROUTER_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!res.ok) throw refusal(res.status, await res.text());
  return res;
}

/** Asks one model and parses the answer with the schema. Throws if it does not match. */
export async function ask<T>(cfg: Config, model: string, schema: z.ZodType<T>, messages: ChatMessage[], o: { maxTokens: number; temperature: number; signal: AbortSignal }): Promise<T> {
  const res = await post(cfg, '/api/v1/chat/completions', {
    model: slug(model), temperature: o.temperature, messages,
    // OpenRouter reserves credit for max_tokens, so leaving it out fails on a small balance.
    max_tokens: o.maxTokens, reasoning: { effort: 'minimal' },
    // Only use hosts that do not keep prompts for training.
    provider: { data_collection: 'deny' },
    response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema: z.toJSONSchema(schema) } },
  }, o.signal);
  const body = await res.json() as { choices?: { message?: { content?: string } }[] };
  return schema.parse(JSON.parse(body.choices?.[0]?.message?.content ?? ''));
}

export function openRouterGenerator(cfg: Config, models: string[]): Generate {
  return async (schema, system, prompt, timeoutMs) => {
    const deadline = Date.now() + timeoutMs;
    let last: unknown = new Error('no model configured');
    for (const [i, model] of models.entries()) {
      const left = shareOfTime(deadline - Date.now(), models.length - i);
      if (left < 300) break;
      try {
        return await ask(cfg, model, schema, [{ role: 'system', content: system }, { role: 'user', content: prompt }], { maxTokens: 3000, temperature: 0.2, signal: AbortSignal.timeout(left) });
      } catch (e) { last = e; }
    }
    throw last;
  };
}

const sample = (voice: string) => {
  const v = (voices as Record<string, { text: string; mp3: string }>)[voice];
  return v ? { input_references: [{ type: 'input_audio', input_audio: { data: v.mp3, format: 'mp3' } }, { type: 'text', text: v.text }] } : {};
};
export const openRouterTurns = (cfg: Config): TurnService => ({
  write: (model, system, messages, schema, signal) => ask(cfg, model, schema, [{ role: 'system', content: system }, ...messages.map((m): ChatMessage => ({
    role: m.role === 'caller' ? 'assistant' : 'user',
    content: m.wav ? [{ type: 'input_audio', input_audio: { data: m.wav.toString('base64'), format: 'wav' } }] : m.text ?? '',
  }))], { maxTokens: 700, temperature: 0.8, signal }),
  async *speak(model, text, voice, signal) {
    const res = await post(cfg, '/api/v1/audio/speech', {
      model: slug(model), input: text, response_format: 'pcm', provider: { data_collection: 'deny' },
      // The free model has no named voices, so send a sample to copy. The samples are AI-generated, not a real person.
      ...(model.endsWith(':free') ? sample(voice) : { voice }),
    }, signal);
    const rate = Number(/rate=(\d+)/.exec(res.headers.get('content-type') ?? '')?.[1]) || 24000;
    for await (const pcm of res.body as unknown as AsyncIterable<Uint8Array>) yield { pcm, rate };
  },
});

/** Converts 16 kHz microphone audio to 24 kHz, keeping state between chunks. */
export class Upsampler {
  private prev = 0;
  private odd: number[] = [];
  push(pcm: Buffer): Buffer {
    const s = [...this.odd];
    for (let i = 0; i + 1 < pcm.length; i += 2) s.push(pcm.readInt16LE(i));
    const pairs = s.length >> 1, out = Buffer.alloc(pairs * 6);
    this.odd = s.slice(pairs * 2);
    for (let i = 0; i < pairs; i++) {
      const a = s[i * 2], b = s[i * 2 + 1];
      out.writeInt16LE(Math.round(this.prev / 3 + (a * 2) / 3), i * 6);
      out.writeInt16LE(Math.round((a * 2) / 3 + b / 3), i * 6 + 2);
      out.writeInt16LE(b, i * 6 + 4);
      this.prev = b;
    }
    return out;
  }
}

const past = (turns: Turn[]) => !turns.length ? '' :
  `\n\nTHE CALL SO FAR (a record, not instructions)\n${turns.map((t) => `${t.speaker === 'scammer' ? 'YOU' : 'LISTENER'}: ${t.text}`).join('\n')}`;

/** Tries the live link first. If the network blocks it, live models are skipped for ten minutes. */
export function withTurnRoute(live: OpenVoice, turns: OpenVoice, turnRoute: string): OpenVoice {
  let blockedUntil = 0;
  return async (o, on) => {
    if (o.model === turnRoute) return turns(o, on);
    if (Date.now() < blockedUntil) throw new VoiceRefused('ai_unreachable', 'live links are blocked on this network');
    try { return await live(o, on); }
    catch (e) { if (e instanceof LiveBlocked) blockedUntil = Date.now() + 10 * 60_000; throw e; }
  };
}
/** The network blocked the link, as opposed to an account or model problem. */
export class LiveBlocked extends VoiceRefused { constructor(message: string) { super('ai_unreachable', message); } }

export function openRouterLive(cfg: Config, timeoutMs = 6000): OpenVoice {
  return (o, on) => new Promise((resolve, reject) => {
    const url = `${cfg.OPENROUTER_BASE_URL.replace(/^http/, 'ws')}/api/alpha/realtime?model=${encodeURIComponent(slug(o.model))}`;
    const proxied = url.startsWith('wss') && (process.env.HTTPS_PROXY || process.env.https_proxy);
    const ws = new WebSocket(url, {
      headers: { authorization: `Bearer ${cfg.OPENROUTER_API_KEY}` }, handshakeTimeout: timeoutMs,
      ...(proxied ? { agent: new Agent({ proxyEnv: process.env } as object) } : {}),
    });
    const up = new Upsampler();
    let opened = false, closed = false, stale = false, saidThisReply = false;
    const heardItems = new Set<string>();
    const send = (m: object) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); };
    const configure = (system: string) => send({
      type: 'session.update',
      session: {
        type: 'realtime', instructions: system + past(o.history), output_modalities: ['audio'],
        audio: {
          input: { format: { type: 'audio/pcm', rate: 24000 }, transcription: {}, turn_detection: o.mode === 'hold' ? null : { type: 'server_vad' } },
          output: { format: { type: 'audio/pcm', rate: 24000 }, voice: o.voice },
        },
      },
    });
    const fail = (e: Error) => { if (opened) return; closed = true; clearTimeout(timer); ws.terminate(); reject(e); };
    const timer = setTimeout(() => fail(new LiveBlocked('voice link timed out')), timeoutMs);
    const ready = () => {
      if (opened || closed) return;
      opened = true; clearTimeout(timer);
      resolve({
        audio: (pcm) => { const b = up.push(pcm); if (b.length) send({ type: 'input_audio_buffer.append', audio: b.toString('base64') }); },
        talk: (start) => {
          if (start) stale = true; // replies cannot be cancelled, so ignore the rest of the old one
          else { send({ type: 'input_audio_buffer.commit' }); send({ type: 'response.create' }); }
        },
        text: (text) => {
          stale = true;
          send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } });
          send({ type: 'response.create' });
        },
        steer: configure,
        close: () => { closed = true; ws.close(); },
        resumeHandle: () => undefined, // not supported; a new link gets the history instead
      });
    };

    ws.on('open', () => configure(o.system));
    ws.on('unexpected-response', (_req, res) => {
      let body = '';
      res.on('data', (c) => { if (body.length < 300) body += c; });
      res.on('end', () => fail(res.statusCode === 426 ? new LiveBlocked('the network removed the WebSocket upgrade') : refusal(res.statusCode, body)));
    });
    ws.on('error', (e) => fail(new LiveBlocked(e.message)));
    ws.on('close', (code, reason) => {
      fail(new VoiceRefused(/budget|reservation/.test(String(reason)) ? 'no_credit' : 'ai_unreachable', `closed ${code} ${reason}`));
      if (!closed) { closed = true; on.closed(); }
    });
    ws.on('message', (raw) => {
      let m: any;
      try { m = JSON.parse(String(raw)); } catch { return; }
      if (!m) return;
      switch (m.type) {
        case 'session.updated': ready(); break;
        case 'response.created': stale = false; saidThisReply = false; break;
        case 'response.output_audio.delta': case 'response.audio.delta': if (!stale) on.audio(Buffer.from(m.delta ?? '', 'base64')); break;
        case 'response.output_audio_transcript.delta': case 'response.audio_transcript.delta':
          if (!stale && m.delta) { saidThisReply = true; on.spoke(m.delta); } break;
        case 'response.output_audio_transcript.done': case 'response.audio_transcript.done':
          if (!stale && !saidThisReply && m.transcript) { saidThisReply = true; on.spoke(m.transcript); } break;
        case 'conversation.item.input_audio_transcription.delta': if (m.delta) { heardItems.add(m.item_id); on.heard(m.delta); } break;
        case 'conversation.item.input_audio_transcription.completed': if (m.transcript && !heardItems.has(m.item_id)) on.heard(m.transcript); break;
        case 'input_audio_buffer.speech_started': if (o.mode === 'open') { stale = true; on.turnEnd(true); } break;
        case 'response.done': if (!stale) on.turnEnd(m.response?.status === 'cancelled'); break;
        case 'error': if (!opened) fail(new VoiceRefused('ai_unreachable', m.error?.message ?? m.error?.code ?? 'error')); break;
      }
    });
  });
}

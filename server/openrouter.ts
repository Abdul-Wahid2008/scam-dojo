import { Agent } from 'node:https';
import WebSocket from 'ws';
import { z } from 'zod';
import type { Turn } from '../shared/types.js';
import type { Generate, OpenVoice } from './ai.js';
import type { Config } from './config.js';

/** Runs every model through one OpenRouter key. Its realtime voice route is an alpha and may change. */
const slug = (model: string) => (model.includes('/') ? model : `google/${model}`);

export class VoiceRefused extends Error {
  constructor(readonly code: 'no_credit' | 'no_access' | 'ai_unreachable', message: string) { super(message); }
}

export function openRouterGenerator(cfg: Config, models: string[]): Generate {
  return async (schema, system, prompt, timeoutMs) => {
    const deadline = Date.now() + timeoutMs;
    let last: unknown = new Error('no model configured');
    for (const model of models) {
      const left = deadline - Date.now();
      if (left < 300) break;
      try {
        const res = await fetch(`${cfg.OPENROUTER_BASE_URL}/api/v1/chat/completions`, {
          method: 'POST', signal: AbortSignal.timeout(left),
          headers: { authorization: `Bearer ${cfg.OPENROUTER_API_KEY}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            model: slug(model), temperature: 0.2, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
            // Only use hosts that do not keep prompts for training.
            provider: { data_collection: 'deny' },
            response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema: z.toJSONSchema(schema) } },
          }),
        });
        if (!res.ok) throw new Error(`OpenRouter answered ${res.status}: ${(await res.text()).slice(0, 160)}`);
        const body = await res.json() as { choices?: { message?: { content?: string } }[] };
        return schema.parse(JSON.parse(body.choices?.[0]?.message?.content ?? ''));
      } catch (e) { last = e; }
    }
    throw last;
  };
}

/** 16 kHz microphone sound to the 24 kHz this protocol expects, smooth across chunk edges. */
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

export function openRouterVoice(cfg: Config, timeoutMs = 10_000): OpenVoice {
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
    const timer = setTimeout(() => fail(new VoiceRefused('ai_unreachable', 'voice link timed out')), timeoutMs);
    const ready = () => {
      if (opened || closed) return;
      opened = true; clearTimeout(timer);
      resolve({
        audio: (pcm) => { const b = up.push(pcm); if (b.length) send({ type: 'input_audio_buffer.append', audio: b.toString('base64') }); },
        talk: (start) => {
          if (start) stale = true; // this service cannot cancel a reply, so the rest of the old one is ignored
          else { send({ type: 'input_audio_buffer.commit' }); send({ type: 'response.create' }); }
        },
        text: (text) => {
          stale = true;
          send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } });
          send({ type: 'response.create' });
        },
        steer: configure,
        close: () => { closed = true; ws.close(); },
        resumeHandle: () => undefined, // no resumption here: a new link is given the call so far instead
      });
    };

    ws.on('open', () => configure(o.system));
    ws.on('unexpected-response', (_req, res) => {
      let body = '';
      res.on('data', (c) => { if (body.length < 300) body += c; });
      res.on('end', () => fail(new VoiceRefused(res.statusCode === 402 ? 'no_credit' : res.statusCode === 401 || res.statusCode === 403 ? 'no_access' : 'ai_unreachable', `OpenRouter answered ${res.statusCode}: ${body.slice(0, 200)}`)));
    });
    ws.on('error', (e) => fail(new VoiceRefused('ai_unreachable', e.message)));
    ws.on('close', (code, reason) => {
      fail(new VoiceRefused(/budget|reservation/.test(String(reason)) ? 'no_credit' : 'ai_unreachable', `closed ${code} ${reason}`));
      if (!closed) { closed = true; on.closed(); }
    });
    ws.on('message', (raw) => {
      let m: any;
      try { m = JSON.parse(String(raw)); } catch { return; }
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

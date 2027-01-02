import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import { z } from 'zod';
import type { ErrorCode, ServerMsg } from '../shared/types.js';
import { services } from './ai.js';
import { VoiceRefused } from './openrouter.js';
import { Call, PastCalls, type CallDeps } from './call.js';
import { geminiCoach, localCoach } from './coach.js';
import type { Config } from './config.js';
import { Director } from './director.js';

const Start = z.object({
  t: z.literal('start'), pin: z.string().max(64).optional(), lang: z.enum(['en', 'hi', 'te']), scenario: z.enum(['arrest', 'bank', 'family']),
  mode: z.enum(['hold', 'open']), adult: z.literal(true), consent: z.literal(true),
  retry: z.object({ callId: z.uuid(), turnId: z.number() }).optional(),
});
const Msg = z.discriminatedUnion('t', [
  Start, z.object({ t: z.literal('talk'), on: z.boolean() }), z.object({ t: z.literal('text'), text: z.string().trim().min(1).max(300) }),
  z.object({ t: z.literal('spot') }), z.object({ t: z.literal('hangup') }),
]);

export function log(event: string, data: Record<string, unknown> = {}) {
  // Never log transcripts, audio or addresses.
  console.log(JSON.stringify({ at: new Date().toISOString(), event, ...data }));
}
const digest = (s: string) => createHash('sha256').update(s).digest();
const samePin = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));
const OWN_NAMES = ['localhost', '127.0.0.1', '[::1]'];
const TYPING_GAP_MS = 500;

export function createApp(cfg: Config) {
  const ai = services(cfg);
  const past = new PastCalls();
  setInterval(() => past.sweep(), 60_000).unref();
  let day = '', callsToday = 0, active = 0, badPins = 0, badPinsUntil = 0;

  // Without a PIN, only answer to this computer's own names. A website can point its own domain at
  // 127.0.0.1, and its requests would then look same-origin.
  const names = new Set([...OWN_NAMES, cfg.HOST, ...cfg.ALLOWED_ORIGINS.map((o) => new URL(o).hostname)]);
  const hostOk = (req: IncomingMessage) => {
    if (cfg.ACCESS_PIN) return true;
    try { return names.has(new URL(`http://${req.headers.host}`).hostname); } catch { return false; }
  };

  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    if (!hostOk(req)) { res.sendStatus(403); return; }
    res.set({
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; font-src 'self' data:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
    });
    next();
  });
  app.get('/healthz', (_q, r) => { r.json({ ok: true }); });
  app.get('/api/status', (_q, r) => { r.set('Cache-Control', 'no-store').json({ live: !!ai, provider: ai?.provider ?? null, pin: !!cfg.ACCESS_PIN, maxSeconds: cfg.MAX_CALL_SECONDS }); });
  const here = path.dirname(fileURLToPath(import.meta.url));
  const web = [path.resolve(here, '../dist/web'), path.resolve(here, '../web')].find((p) => existsSync(p));
  if (web) app.use(express.static(web));

  const server = createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  const originOk = (req: IncomingMessage) => {
    try {
      const o = new URL(req.headers.origin ?? '');
      return o.host === req.headers.host || cfg.ALLOWED_ORIGINS.includes(o.origin);
    } catch { return false; }
  };
  server.on('upgrade', (req, socket, head) => {
    // An unhandled error on this socket would stop the server.
    socket.on('error', () => socket.destroy());
    if (req.url !== '/call' || !hostOk(req) || !originOk(req)) { socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => serve(ws));
  });

  function serve(ws: WebSocket) {
    let call: Call | null = null, holding = false, alive = true, audioBytes = 0, windowAt = Date.now(), typedAt = 0;
    const send = (m: ServerMsg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); };
    const fail = (code: ErrorCode) => { send({ t: 'error', code }); ws.close(); };
    const release = () => { if (holding) { holding = false; active--; } };
    const beat = setInterval(() => { if (!alive) return ws.terminate(); alive = false; ws.ping(); }, 15_000);
    const lazy = setTimeout(() => { if (!call) ws.close(); }, 10_000);
    ws.on('pong', () => { alive = true; });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => { clearInterval(beat); clearTimeout(lazy); call?.abandon(); release(); });
    ws.on('message', (data, binary) => {
      if (binary) {
        if (Date.now() - windowAt > 1000) { windowAt = Date.now(); audioBytes = 0; }
        audioBytes += (data as Buffer).length;
        if (audioBytes < 96_000) call?.audio(data as Buffer); // three times real-time speech
        return;
      }
      let raw: unknown;
      try { raw = JSON.parse(String(data)); } catch { return fail('bad_request'); }
      const parsed = Msg.safeParse(raw);
      if (!parsed.success) return fail('bad_request');
      const m = parsed.data;
      if (m.t !== 'start') {
        if (m.t === 'talk') call?.talk(m.on);
        else if (m.t === 'text') {
          // Each reply costs model requests.
          if (Date.now() - typedAt >= TYPING_GAP_MS) { typedAt = Date.now(); call?.text(m.text); }
        }
        else if (m.t === 'spot') call?.spot();
        else void call?.end('hung_up');
        return;
      }
      if (call) return fail('bad_request');
      if (cfg.ACCESS_PIN) {
        if (Date.now() < badPinsUntil) return fail('bad_pin');
        if (!samePin(m.pin ?? '', cfg.ACCESS_PIN)) {
          if (++badPins >= 5) { badPins = 0; badPinsUntil = Date.now() + 60_000; }
          return fail('bad_pin');
        }
        badPins = 0;
      }
      if (!ai) return fail('no_key');
      const today = new Date().toISOString().slice(0, 10);
      if (today !== day) { day = today; callsToday = 0; }
      if (callsToday >= cfg.MAX_CALLS_PER_DAY) return fail('daily_cap');
      if (active >= cfg.MAX_CONCURRENT) return fail('busy');
      const from = m.retry ? past.get(m.retry.callId) : undefined;
      if (m.retry && !from) return fail('retry_expired');
      const lang = from?.lang ?? m.lang, scenario = from?.scenario ?? m.scenario;
      active++; holding = true; callsToday++;

      const coachGen = ai.generate(cfg.COACH_MODELS);
      const deps: CallDeps = {
        openVoice: ai.openVoice, director: new Director(ai.generate(cfg.DIRECTOR_MODELS), scenario),
        coach: [...(cfg.LOCAL_COACH_URL ? [localCoach.bind(null, cfg)] : []), geminiCoach.bind(null, coachGen)],
        models: ai.voices, steering: cfg.STEERING === 'on', maxSeconds: cfg.MAX_CALL_SECONDS, past, log,
        send: (msg) => { send(msg); if (msg.t === 'ended') release(); },
        fail: (code) => { release(); fail(code); },
        sendAudio: (pcm) => { if (ws.readyState === ws.OPEN && ws.bufferedAmount < 2_000_000) ws.send(pcm); },
      };
      call = new Call({ lang, scenario, mode: m.mode, from: from && m.retry ? { past: from, turnId: m.retry.turnId } : undefined }, deps);
      call.start().catch((e) => { call?.abandon(); release(); fail(e instanceof VoiceRefused ? e.code : 'ai_unreachable'); });
    });
  }
  return { server, wss };
}

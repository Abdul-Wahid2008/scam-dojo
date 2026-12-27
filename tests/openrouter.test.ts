import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket, { WebSocketServer } from 'ws';
import { loadConfig, providerOf } from '../server/config.js';
import { createApp } from '../server/index.js';
import { Upsampler } from '../server/openrouter.js';
import type { ServerMsg, Turn } from '../shared/types.js';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(ok: () => unknown, ms = 9000) { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) throw new Error('timed out waiting'); await wait(10); } }
const listen = (s: Server) => new Promise<number>((r) => s.listen(0, '127.0.0.1', () => r((s.address() as AddressInfo).port)));
const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach((f) => f()); });

/** Speaks the documented event format. It cannot show that the real service behaves the same. */
async function setup(o: { status?: number; lines?: string[]; heard?: string[] } = {}) {
  const got: any[] = [], urls: string[] = [], auth: (string | undefined)[] = [], asks: any[] = [];
  const http = createServer((q, s) => { let b = ''; q.on('data', (c) => (b += c)).on('end', () => {
    const body = JSON.parse(b); asks.push(body); const p: string = body.messages[1].content;
    const out = body.messages[0].content.startsWith('You coach') ? { moments: [] } : p.includes('Which tactics') ? { tactics: ['fear'] } : { move: 'complied', distress: false, next: /from: ([a-z_]+)/.exec(p)![1] };
    s.setHeader('content-type', 'application/json'); s.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) } }] })); }); });
  const wss = new WebSocketServer({ noServer: true }); const socks: WebSocket[] = [];
  http.on('upgrade', (q, sock, head) => {
    urls.push(q.url!); auth.push(q.headers.authorization);
    if (o.status) { sock.end(`HTTP/1.1 ${o.status} No\r\ncontent-length: 2\r\nconnection: close\r\n\r\nno`); return; }
    wss.handleUpgrade(q, sock, head, (ws) => { socks.push(ws); let n = 0; const send = (m: object) => ws.send(JSON.stringify(m));
      ws.on('message', (raw) => { const m = JSON.parse(String(raw)); got.push(m);
        if (m.type === 'session.update') send({ type: 'session.updated' });
        if (m.type === 'input_audio_buffer.commit') { const h = o.heard?.shift(); if (h) send({ type: 'conversation.item.input_audio_transcription.completed', item_id: `i${n}`, transcript: h }); }
        if (m.type === 'response.create') { const line = o.lines?.shift(); if (!line) return; n++; send({ type: 'response.created' }); send({ type: 'response.output_audio.delta', delta: Buffer.alloc(4800).toString('base64') }); send({ type: 'response.output_audio_transcript.delta', delta: line }); send({ type: 'response.done', response: { status: 'completed' } }); }
      }); });
  });
  const port = await listen(http);
  const { server, wss: own } = createApp(loadConfig({ OPENROUTER_API_KEY: 'k', OPENROUTER_BASE_URL: `http://127.0.0.1:${port}` }));
  const host = `127.0.0.1:${await listen(server)}`;
  cleanups.push(() => { wss.clients.forEach((c) => c.terminate()); own.clients.forEach((c) => c.terminate()); http.close(); server.close(); });
  const call = async (extra: object = {}) => {
    const msgs: ServerMsg[] = []; let audio = 0; const ws = new WebSocket(`ws://${host}/call`, { origin: `http://${host}` });
    ws.on('message', (d, bin) => { if (bin) audio += (d as Buffer).length; else msgs.push(JSON.parse(String(d))); });
    await until(() => ws.readyState === 1); const send = (m: object) => ws.send(JSON.stringify(m));
    send({ t: 'start', lang: 'te', scenario: 'bank', mode: 'hold', adult: true, consent: true, ...extra });
    const lines = () => { const by = new Map<number, Turn>(); for (const m of msgs) if (m.t === 'turn' && m.final) by.set(m.turn.id, m.turn); return [...by.values()].sort((a, b) => a.id - b.id).map((t) => t.text); };
    return { msgs, ws, send, lines, audio: () => audio };
  };
  return { got, urls, auth, asks, socks, call, host };
}

describe('OpenRouter', () => {
  it('runs a whole call, voice and text, with one key', async () => {
    const r = await setup({ lines: ['నమస్తే', 'కోడ్ చెప్పండి'], heard: ['చెప్పండి'] });
    const c = await r.call(); await until(() => c.lines().length === 1);
    c.send({ t: 'talk', on: true }); c.ws.send(Buffer.alloc(1280)); await wait(20); c.send({ t: 'talk', on: false });
    await until(() => c.lines().length === 3); expect(c.lines()).toEqual(['నమస్తే', 'చెప్పండి', 'కోడ్ చెప్పండి']);
    await until(() => r.got.filter((m) => m.type === 'session.update').length >= 2);
    expect(r.urls[0]).toBe('/api/alpha/realtime?model=google%2Fgemini-4-live'); expect(r.auth[0]).toBe('Bearer k');
    expect(r.got[0].session.audio.input).toMatchObject({ turn_detection: null, transcription: {} });
    expect(Buffer.from(r.got.find((m) => m.type === 'input_audio_buffer.append').audio, 'base64')).toHaveLength(1920);
    expect(c.audio()).toBe(9600);
    c.send({ t: 'hangup' }); await until(() => c.msgs.some((m) => m.t === 'debrief'));
    expect(r.asks.every((a) => a.model.startsWith('google/') && a.provider.data_collection === 'deny')).toBe(true);
  });
  it('gives a new link the call so far after a drop', async () => {
    const r = await setup({ lines: ['నమస్తే', 'మళ్లీ చెబుతున్నాను'] }); const c = await r.call(); await until(() => c.lines().length === 1);
    r.socks[0].terminate(); await until(() => c.lines().length === 2);
    expect(r.got.filter((m) => m.type === 'session.update').at(-1).session.instructions).toContain('YOU: నమస్తే');
  });
  it.each([[402, 'no_credit'], [403, 'no_access'], [500, 'ai_unreachable']])('explains a %i refusal as %s', async (status, code) => {
    const r = await setup({ status }); const c = await r.call(); await until(() => c.msgs.some((m) => m.t === 'error'));
    expect(c.msgs.find((m) => m.t === 'error')).toMatchObject({ code });
  });
  it('picks the provider from the keys', () => {
    expect(providerOf(loadConfig({ OPENROUTER_API_KEY: 'a', GEMINI_API_KEY: 'b' }))).toBe('openrouter');
    expect(providerOf(loadConfig({ OPENROUTER_API_KEY: 'a', GEMINI_API_KEY: 'b', PROVIDER: 'google' }))).toBe('google');
    expect(providerOf(loadConfig({}))).toBeNull();
  });
  it('resamples without gaps between chunks', () => {
    const whole = Buffer.alloc(1200); for (let i = 0; i < 600; i++) whole.writeInt16LE(Math.round(Math.sin(i / 9) * 9000), i * 2);
    const a = new Upsampler().push(whole), u = new Upsampler(), b = Buffer.concat([u.push(whole.subarray(0, 346)), u.push(whole.subarray(346))]);
    expect(a).toHaveLength(1800); expect(b.equals(a)).toBe(true);
  });
});

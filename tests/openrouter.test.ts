import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket, { WebSocketServer } from 'ws';
import { loadConfig, providerOf } from '../server/config.js';
import { createApp } from '../server/index.js';
import { Upsampler } from '../server/openrouter.js';
import { resampler } from '../server/turnvoice.js';
import type { ServerMsg, Turn } from '../shared/types.js';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(ok: () => unknown, ms = 9000) { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) throw new Error('timed out waiting'); await wait(10); } }
const listen = (s: Server) => new Promise<number>((r) => s.listen(0, '127.0.0.1', () => r((s.address() as AddressInfo).port)));
const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach((f) => f()); });

/** Speaks the documented event format. It cannot show that the real service behaves the same. */
async function setup(o: { status?: number; lines?: string[]; heard?: string[]; refuse?: number; say?: string[]; speech?: number[] } = {}) {
  const got: any[] = [], urls: string[] = [], auth: (string | undefined)[] = [], asks: any[] = [], wrote: any[] = [], spoken: any[] = [];
  const http = createServer((q, s) => { let b = ''; q.on('data', (c) => (b += c)).on('end', () => {
    if (q.url === '/api/v1/audio/speech') { spoken.push(JSON.parse(b)); const st = o.speech?.shift() ?? 200; s.statusCode = st; s.write(Buffer.alloc(2401)); s.end(Buffer.alloc(2399)); return; }
    const body = JSON.parse(b);
    if (o.refuse) { s.statusCode = o.refuse; s.end('{}'); return; }
    if (body.messages[0].content.startsWith('You are a voice actor')) { wrote.push(body); s.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ heard: o.heard?.shift() ?? '', say: o.say?.shift() ?? 'సరే' }) } }] })); return; }
    asks.push(body); const p: string = body.messages[1].content;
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
  return { wrote, spoken, got, urls, auth, asks, socks, call, host };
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
  it.each([[402, 'no_credit'], [401, 'no_access']])('explains a %i refusal', async (status, code) => {
    const r = await setup({ status, refuse: status }); const c = await r.call(); await until(() => c.msgs.some((m) => m.t === 'error'));
    expect(c.msgs.find((m) => m.t === 'error')).toMatchObject({ code });
  });
  it('carries on turn by turn when the network blocks live links', async () => {
    const r = await setup({ status: 426, say: ['నమస్తే', 'కోడ్ చెప్పండి'], heard: ['', 'నా నంబర్ 9876543210'] });
    const c = await r.call(); await until(() => c.lines().length === 1);
    c.send({ t: 'talk', on: true }); c.ws.send(Buffer.alloc(16000, 9)); await wait(20); c.send({ t: 'talk', on: false });
    await until(() => c.lines().length === 3); expect(c.lines()).toEqual(['నమస్తే', 'నా నంబర్ ••••', 'కోడ్ చెప్పండి']);
    await until(() => c.audio() === 9600);
    expect(r.urls).toHaveLength(1); // the block is remembered, so the other live models are not tried
    const sound = Buffer.from(r.wrote[1].messages.at(-1).content[0].input_audio.data, 'base64');
    expect(sound.toString('latin1', 0, 4)).toBe('RIFF'); expect(sound).toHaveLength(16044);
    expect(r.wrote[1].messages[2]).toEqual({ role: 'assistant', content: 'నమస్తే' });
    expect(r.spoken[0]).toMatchObject({ model: 'google/gemini-3.8-flash-lite-tts', response_format: 'pcm', provider: { data_collection: 'deny' } });
  });
  it('never speaks a line that breaks a rule, and asks for another', async () => {
    const r = await setup({ status: 426, say: ['I am from SBI', 'Your code is 7315', 'Hello from Suvarna Lotus Bank'] });
    const c = await r.call({ lang: 'en' }); await until(() => c.lines().includes('Hello from Suvarna Lotus Bank'));
    expect(r.spoken.map((x) => x.input)).toEqual(['Hello from Suvarna Lotus Bank']);
  });
  it('tries the second speech model, and ignores a press with no speech in it', async () => {
    const r = await setup({ status: 426, say: ['నమస్తే'], speech: [500] }); const c = await r.call(); await until(() => c.audio() > 0);
    expect(r.spoken.map((x) => x.model)).toEqual(['google/gemini-3.8-flash-lite-tts', 'google/gemini-3.8-flash-tts']);
    c.send({ t: 'talk', on: true }); c.ws.send(Buffer.alloc(640)); c.send({ t: 'talk', on: false }); await wait(80);
    expect(r.wrote).toHaveLength(1);
  });
  it('brings other sample rates to 24 kHz without gaps between chunks', () => {
    const whole = Buffer.alloc(8820); for (let i = 0; i < 4410; i++) whole.writeInt16LE(Math.round(Math.sin(i / 20) * 9000), i * 2);
    const one = resampler(44100)(whole), r = resampler(44100), two = Buffer.concat([r(whole.subarray(0, 1002)), r(whole.subarray(1002, 1004)), r(whole.subarray(1004))]);
    expect(Math.abs(one.length / 2 - 2400)).toBeLessThan(3); expect(two.equals(one)).toBe(true);
  });
  it('hears the end of a sentence by itself in hands-free mode', async () => {
    const r = await setup({ status: 426, say: ['నమస్తే', 'సరే'], heard: ['', 'హలో'] }); const c = await r.call({ mode: 'open' }); await until(() => c.audio() > 0);
    c.ws.send(Buffer.alloc(6400, 9)); await wait(500); // while the caller is still talking the microphone is ignored
    for (let i = 0; i < 12; i++) c.ws.send(Buffer.alloc(1280, 9)); for (let i = 0; i < 22; i++) c.ws.send(Buffer.alloc(1280));
    await until(() => c.lines().length === 3); expect(c.lines()[1]).toBe('హలో'); expect(r.wrote).toHaveLength(2);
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

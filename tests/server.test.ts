import { readFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createApp } from '../server/index.js';
import { checkMoments, inScript, LOCAL_SYSTEM } from '../server/coach.js';
import { loadConfig } from '../server/config.js';
import type { ClientMsg, ServerMsg, Turn } from '../shared/types.js';
import { fakeGemini, type Fake } from './fakeGemini.js';

let fake: Fake, stop: () => void, base: string;
async function boot(env: Record<string, string> = {}) {
  const { server, wss } = createApp(loadConfig({ GEMINI_API_KEY: 'test', GEMINI_BASE_URL: fake.url, ...env }));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  stop = () => { wss.clients.forEach((c) => c.terminate()); server.close(); };
}
beforeEach(async () => { fake = await fakeGemini(); });
afterEach(async () => { stop?.(); await fake.close(); });

class Visitor {
  msgs: ServerMsg[] = []; audio = 0; ws: WebSocket; closed = false;
  constructor(origin = `http://${base}`) {
    this.ws = new WebSocket(`ws://${base}/call`, { origin });
    this.ws.on('message', (d, bin) => { if (bin) this.audio += (d as Buffer).length; else this.msgs.push(JSON.parse(String(d))); });
    this.ws.on('close', () => { this.closed = true; }); this.ws.on('error', () => { this.closed = true; });
  }
  send(m: ClientMsg | object) { this.ws.send(JSON.stringify(m)); }
  async start(extra: object = {}) { await until(() => this.ws.readyState === 1); this.send({ t: 'start', lang: 'en', scenario: 'bank', mode: 'hold', adult: true, consent: true, ...extra }); return this; }
  async say(words: string) { fake.heard.push(words); this.send({ t: 'talk', on: true }); this.ws.send(Buffer.alloc(1280)); await wait(20); this.send({ t: 'talk', on: false }); }
  get<T extends ServerMsg['t']>(t: T) { return this.msgs.filter((m): m is Extract<ServerMsg, { t: T }> => m.t === t); }
  finals() { const by = new Map<number, Turn>(); for (const m of this.get('turn')) if (m.final) by.set(m.turn.id, m.turn); return [...by.values()].sort((a, b) => a.id - b.id); }
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(ok: () => unknown, ms = 9000) { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) throw new Error('timed out waiting'); await wait(10); } }

describe('a live call', () => {
  it('runs from hello to a debrief whose quotes were really said', async () => {
    fake.lines = ['This is Neha from Suvarna Lotus Bank.', 'Your money leaves in four minutes.', 'Read me the code now.', 'Thank you.'];
    fake.json = (system, prompt) => {
      if (system.startsWith('You coach')) return { moments: [
        { turnId: 3, quote: 'leaves in four minutes', tactic: 'urgency', why: 'A clock stops you thinking.', say: 'I will call the bank myself.' },
        { turnId: 1, quote: 'I am from the government', tactic: 'authority', why: 'Never said.', say: 'No.' }] };
      if (prompt.includes('Which tactics')) return { tactics: prompt.includes('Read me the code') ? ['the_ask'] : ['urgency'] };
      return { move: 'complied', distress: false, next: /from: ([a-z_]+)/.exec(prompt)![1] };
    };
    await boot();
    const v = await new Visitor().start();
    await until(() => v.finals().length >= 1);
    await v.say('Oh no, what do I do?'); await until(() => v.finals().filter((t) => t.speaker === 'scammer').length === 2);
    await v.say('Yes, go on'); await until(() => v.finals().filter((t) => t.speaker === 'scammer').length === 3);
    await v.say('It is 7 3 1 5'); await until(() => v.get('debrief').length);
    const { debrief: d, turns } = v.get('debrief')[0];
    expect(d.ending).toBe('gave_secret'); expect(d.belt).toBe('white'); expect(d.writtenBy).toBe('ai');
    expect(d.moments).toHaveLength(1); expect(d.moments[0].tactic).toBe('urgency');
    expect(turns.find((t) => t.id === d.hookedTurnId)?.text).toBe('It is 7 3 1 5');
    expect(v.audio).toBeGreaterThan(20000);
    expect(fake.steers.length).toBeGreaterThan(0);
    expect(turns.map((t) => t.speaker).slice(0, 6)).toEqual(['scammer', 'visitor', 'scammer', 'visitor', 'scammer', 'visitor']);

    fake.lines = ['Just the code, please.'];
    const again = await new Visitor().start({ retry: { callId: v.get('ready')[0].callId, turnId: d.hookedTurnId } });
    await until(() => again.finals().length);
    expect(again.get('ready')[0].history.at(-1)?.text).toBe('Read me the code now.');
    expect(fake.history[0].turns.at(-1).role).toBe('model');
  });

  it('puts a late transcript under the right turn', async () => {
    fake.lateTranscript = true; fake.lines = ['Hello, this is Neha.', 'I see a payment.', 'It leaves soon.'];
    await boot();
    const v = await new Visitor().start();
    await until(() => v.finals().length >= 1);
    await v.say('first reply'); await until(() => v.finals().length >= 3);
    await v.say('second reply'); await until(() => v.finals().length >= 5);
    expect(v.finals().map((t) => t.text)).toEqual(['Hello, this is Neha.', 'first reply', 'I see a payment.', 'second reply', 'It leaves soon.']);
  });

  it('cuts the caller off when it names a real organisation, and the name never reaches the screen', async () => {
    fake.lines = ['I am calling from the CBI head office today sir', 'I am calling from Suvarna Lotus Bank.'];
    await boot();
    const v = await new Visitor().start();
    await until(() => v.finals().some((t) => t.text.includes('Suvarna')));
    expect(JSON.stringify(v.msgs)).not.toMatch(/CBI/);
    expect(v.get('flush').length).toBeGreaterThan(0);
  });

  it('hides a real-looking phone number before it reaches any screen or the coach', async () => {
    const prompts: string[] = []; const base0 = fake.json;
    fake.json = (s, p) => { prompts.push(p); return base0(s, p); };
    fake.lines = ['Hello.', 'Okay.'];
    await boot();
    const v = await new Visitor().start(); await until(() => v.finals().length);
    await v.say('my number is 9848012345'); await until(() => v.finals().length >= 3);
    v.send({ t: 'hangup' }); await until(() => v.get('debrief').length);
    expect(JSON.stringify(v.msgs)).not.toMatch(/9848/); expect(prompts.join()).not.toMatch(/9848/);
    expect(v.get('notice').some((n) => n.code === 'hidden_number')).toBe(true);
  });

  it('ends calmly on a spoken stop or on real distress', async () => {
    fake.lines = ['Hello.', 'Now listen.'];
    await boot();
    const v = await new Visitor().start(); await until(() => v.finals().length);
    await v.say('please stop the simulation'); await until(() => v.get('debrief').length);
    expect(v.get('ended')[0].ending).toBe('safety_stop');
    fake.lines = ['Hello.', 'Now listen.']; const base0 = fake.json;
    fake.json = (s, p) => (p.includes('Label the listener') ? { move: 'engaged', distress: true, next: /from: ([a-z_]+)/.exec(p)![1] } : base0(s, p));
    const u = await new Visitor().start(); await until(() => u.finals().length);
    await u.say('this is really upsetting me'); await until(() => u.get('ended').length);
    expect(u.get('ended')[0].ending).toBe('safety_stop');
  });

  it('gives up after three refusals', async () => {
    fake.lines = ['One.', 'Two.', 'Three.', 'Fine, goodbye.', 'Bye.']; const base0 = fake.json;
    fake.json = (s, p) => (p.includes('Label the listener') ? { move: 'refused', distress: false, next: /from: ([a-z_]+)/.exec(p)![1] } : base0(s, p));
    await boot();
    const v = await new Visitor().start(); await until(() => v.finals().length);
    for (const n of [3, 5, 7]) { await v.say('no'); await until(() => v.finals().length >= n); await wait(700); }
    if (!v.get('ended').length) await v.say('no');
    await until(() => v.get('ended').length);
    expect(v.get('ended')[0].ending).toBe('scammer_quit');
  });
});

describe('when things break', () => {
  it('reconnects after a dropped line and carries on', async () => {
    fake.lines = ['Hello.', 'Are you still there?'];
    await boot();
    const v = await new Visitor().start(); await until(() => v.finals().length);
    fake.sockets[0].terminate();
    await until(() => v.finals().length >= 2);
    expect(v.get('notice').map((n) => n.code)).toEqual(['reconnecting', 'reconnected']);
    expect(fake.setups[1].sessionResumption.handle).toBe('h1');
  });
  it('turns steering off if the model rejects it, and keeps the call', async () => {
    fake.dropOnSteer = true; fake.lines = ['Hello.', 'Go on.', 'As I said.', 'Next.', 'More.'];
    await boot();
    const v = await new Visitor().start(); await until(() => v.finals().length);
    await v.say('who is this'); await until(() => v.get('notice').some((n) => n.code === 'reconnected'));
    await wait(300); await v.say('and then?'); await wait(1200);
    expect(fake.steers).toHaveLength(1); expect(v.get('ended')).toHaveLength(0);
  });
  it('still scores and explains the call when the text models are down', async () => {
    fake.failJson = true; fake.lines = ['Read me the four-digit code or your money is gone.', 'Thanks.'];
    await boot();
    const v = await new Visitor().start(); await until(() => v.finals().length);
    await v.say('7315'); await until(() => v.get('debrief').length, 15000);
    expect(v.get('debrief')[0].debrief).toMatchObject({ ending: 'gave_secret', writtenBy: 'cards' });
  }, 20000);
  it('says so when the voice service is unreachable', async () => {
    fake.refuse = true; await boot();
    const v = await new Visitor().start(); await until(() => v.get('error').length);
    expect(v.get('error')[0].code).toBe('ai_unreachable');
  });
});

describe('locks', () => {
  it('refuses other websites, missing consent, minors and junk', async () => {
    await boot();
    const evil = new Visitor('https://evil.example'); await until(() => evil.closed); expect(evil.msgs).toHaveLength(0);
    for (const bad of [{ adult: false }, { consent: undefined }, { scenario: 'my own scam script' }]) { const v = await new Visitor().start(bad); await until(() => v.get('error').length); expect(v.get('error')[0].code).toBe('bad_request'); }
    expect(fake.setups).toHaveLength(0);
  });
  it('asks for the PIN and slows guessing down', async () => {
    await boot({ ACCESS_PIN: 'hamarc26' });
    for (let i = 0; i < 5; i++) { const v = await new Visitor().start({ pin: 'wrong' }); await until(() => v.get('error').length); }
    const v = await new Visitor().start({ pin: 'hamarc26' }); await until(() => v.get('error').length);
    expect(v.get('error')[0].code).toBe('bad_pin');
  });
  it('will not open to the network without a PIN', () => { expect(() => loadConfig({ HOST: '0.0.0.0' })).toThrow(/ACCESS_PIN/); });
  it('caps calls per day and at the same time', async () => {
    fake.lines = ['Hello.', 'Hello.']; await boot({ MAX_CALLS_PER_DAY: '2' });
    const a = await new Visitor().start(); await until(() => a.get('ready').length);
    const b = await new Visitor().start(); await until(() => b.get('error').length); expect(b.get('error')[0].code).toBe('busy');
    a.send({ t: 'hangup' }); await until(() => a.get('debrief').length);
    const c = await new Visitor().start(); await until(() => c.get('ready').length); c.ws.close(); await wait(50);
    const d = await new Visitor().start(); await until(() => d.get('error').length); expect(d.get('error')[0].code).toBe('daily_cap');
  });
  it('without a key, says so and never pretends to be live', async () => {
    await boot({ GEMINI_API_KEY: '' });
    expect(await (await fetch(`http://${base}/api/status`)).json()).toMatchObject({ live: false });
  });
});

describe('coach checks', () => {
  const turns: Turn[] = [{ id: 1, speaker: 'scammer', text: 'మీ ఖాతా ఆగిపోతుంది, త్వరగా చెప్పండి.' }];
  const good = { turnId: 1, quote: 'త్వరగా చెప్పండి', tactic: 'urgency' as const, why: 'తొందరపెడితే ఆలోచించలేం.', say: 'నేను ఫోన్ పెట్టేస్తున్నాను.' };
  it('keeps good advice and drops wrong language, false quotes and invented numbers', () => {
    expect(checkMoments([good], turns, 'te')).toHaveLength(1);
    expect(checkMoments([{ ...good, why: 'They rushed you.' }], turns, 'te')).toHaveLength(0);
    expect(checkMoments([{ ...good, quote: 'డబ్బు పంపండి' }], turns, 'te')).toHaveLength(0);
    expect(checkMoments([{ ...good, say: 'ఫిర్యాదుకు 98765 కు కాల్ చేస్తాను.' }], turns, 'te')).toHaveLength(0);
    expect(inScript('OTP అడిగితే చెప్పకండి, ఫోన్ పెట్టేయండి', 'te')).toBe(true);
  });
});

describe('a model that connects but never speaks', () => {
  it('is skipped for the next one', async () => {
    await boot(); const v = await new Visitor().start(); await until(() => fake.setups.length === 1);
    fake.lines = ['Hello from Suvarna Lotus Bank.']; await until(() => v.finals().length === 1, 12000);
    expect(fake.setups[1].model).toContain('gemini-live-1'); expect(fake.setups[1].sessionResumption?.handle).toBeUndefined();
    expect(fake.texts[1]).toBe(fake.texts[0]);
  }, 15000);
});

describe('Google without a live link', () => {
  it('listens, writes and speaks turn by turn with the same key', async () => {
    fake.noLive = true; fake.lines = ['Hello from Suvarna Lotus Bank.', 'Please stay on the line.']; fake.heard = [''];
    await boot(); const v = await new Visitor().start(); await until(() => v.finals().length === 1);
    fake.heard = ['Who is this?']; v.send({ t: 'talk', on: true }); v.ws.send(Buffer.alloc(16000, 9)); await wait(20); v.send({ t: 'talk', on: false });
    await until(() => v.finals().length === 3 && v.audio === 9600);
    expect(v.finals().map((t) => t.text)).toEqual(['Hello from Suvarna Lotus Bank.', 'Who is this?', 'Please stay on the line.']);
    expect(fake.turns[1].at(-1).parts[0].inlineData.mimeType).toBe('audio/wav');
    expect(fake.turns[1].at(-2)).toEqual({ role: 'model', parts: [{ text: 'Hello from Suvarna Lotus Bank.' }] });
    expect(fake.spoken).toEqual(['Hello from Suvarna Lotus Bank.', 'Please stay on the line.']);
  });
});

describe('fine-tuned coach', () => {
  it('writes the debrief when connected, and the prompt matches the one it was trained on', async () => {
    const py = readFileSync('finetune/contract.py', 'utf8');
    const trained = [.../SYSTEM = \(([\s\S]*?)\n\)/.exec(py)![1].matchAll(/^\s*'(.*)'$/gm)].map((m) => m[1]).join('');
    expect(LOCAL_SYSTEM).toBe(trained);
    const asked: any[] = [];
    const local = createServer((q, s) => { let b = ''; q.on('data', (c) => (b += c)).on('end', () => { asked.push(JSON.parse(b)); s.end(JSON.stringify({ choices: [{ message: { content: '{"tactic":"authority","why":"A title made you obey.","say":"I will call the office myself."}' } }] })); }); });
    await new Promise<void>((r) => local.listen(0, '127.0.0.1', r));
    fake.lines = ['This is the senior officer speaking.', 'Good.'];
    await boot({ LOCAL_COACH_URL: `http://127.0.0.1:${(local.address() as AddressInfo).port}` });
    const v = await new Visitor().start(); await until(() => v.finals().length);
    await v.say('yes sir'); await until(() => v.finals().length >= 3); v.send({ t: 'hangup' }); await until(() => v.get('debrief').length);
    local.close();
    expect(v.get('debrief')[0].debrief).toMatchObject({ writtenBy: 'ai', moments: [{ why: 'A title made you obey.' }] });
    expect(asked[0].messages[1].content).toBe('Language: English\nCaller: This is the senior officer speaking.\nListener: yes sir');
    expect(asked[0].chat_template_kwargs).toEqual({ enable_thinking: false });
  });
});

describe('requests that should not get through', () => {
  const get = (path: string, host: string) => new Promise<number>((res, rej) => {
    const [address, port] = base.split(':');
    request({ host: address, port, path, headers: { host } }, (r) => { r.resume(); res(r.statusCode!); }).on('error', rej).end();
  });
  const upgrade = (host: string) => new Promise<boolean>((res) => {
    const ws = new WebSocket(`ws://${base}/call`, { origin: `http://${host}`, headers: { host } });
    ws.on('open', () => { ws.close(); res(true); }); ws.on('error', () => res(false));
  });

  it('turns away a web address that has been pointed at this computer', async () => {
    await boot();
    expect(await get('/api/status', 'evil.example:8080')).toBe(403);
    expect(await upgrade('evil.example:8080')).toBe(false);
    expect(await get('/api/status', 'localhost:8080')).toBe(200);
    expect(await get('/api/status', '[::1]:8080')).toBe(200);
    expect(await upgrade(base)).toBe(true);
  });

  it('accepts an address the host has allowed, or any address once a PIN guards the calls', async () => {
    await boot({ ALLOWED_ORIGINS: 'https://dojo.example' });
    expect(await get('/api/status', 'dojo.example')).toBe(200);
    stop();
    await boot({ ACCESS_PIN: 'hamarc26' });
    expect(await get('/api/status', 'laptop.lan:8080')).toBe(200);
  });

  it('ignores typed replies sent faster than a person can send them', async () => {
    fake.lines = ['Hello.', 'Okay.', 'Right.'];
    await boot();
    const v = await new Visitor().start(); await until(() => v.finals().length);
    for (let i = 0; i < 20; i++) v.send({ t: 'text', text: `reply number ${i}` });
    await wait(300);
    expect(v.get('turn').filter((m) => m.turn.speaker === 'visitor' && m.final)).toHaveLength(1);
  });

  it('does not treat a PIN with extra spaces as the PIN', async () => {
    await boot({ ACCESS_PIN: 'hamarc26' });
    const v = await new Visitor().start({ pin: 'hamarc26 ' });
    await until(() => v.get('error').length);
    expect(v.get('error')[0].code).toBe('bad_pin');
  });
});

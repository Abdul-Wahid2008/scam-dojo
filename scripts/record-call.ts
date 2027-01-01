/**
 * Saves one real AI call for the first screen and the online demo. Start the app with a key, then run:
 *   npm run record -- "Yes sir, this is Kiran Rao." "Oh no! What should I do?" "It is 7315."
 * Each argument is a typed reply. Use only the made-up character's details. Needs ffmpeg.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import WebSocket from 'ws';
import type { ServerMsg } from '../shared/types.js';

export type Got = { msg: ServerMsg } | { pcm: Buffer };

/** Writes call.json and one mp3 per caller line, through the same phone-line filter as the app. */
export function saveCall(got: Got[], out: string, date = new Date().toISOString().slice(0, 10)) {
  const end = got.flatMap((g) => ('msg' in g && g.msg.t === 'debrief' ? [g.msg] : []))[0];
  if (!end) throw new Error('the call did not finish');
  const clips = new Map<number, Buffer[]>();
  let now: number | null = null, loose: Buffer[] = [];
  for (const g of got) {
    if ('pcm' in g) { (now === null ? loose : clips.get(now)!).push(g.pcm); continue; }
    if (g.msg.t !== 'turn' || g.msg.turn.speaker !== 'scammer') continue;
    const { turn, final } = g.msg;
    if (!final && now !== turn.id) { now = turn.id; clips.set(now, [...(clips.get(now) ?? []), ...loose]); loose = []; }
    if (final && now === turn.id) now = null;
  }
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const t of end.turns.filter((x) => x.speaker === 'scammer')) {
    const pcm = Buffer.concat(clips.get(t.id) ?? []);
    if (!pcm.length) throw new Error(`no sound for line ${t.id}`);
    const r = spawnSync('ffmpeg', ['-v', 'error', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', '-', '-af', 'highpass=f=300,lowpass=f=3600,volume=1.3', '-b:a', '48k', `${out}/${t.id}.mp3`], { input: pcm });
    if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr}`);
  }
  const start = got.find((g) => 'msg' in g && g.msg.t === 'ready');
  if (!start) throw new Error('the call did not start');
  writeFileSync(`${out}/call.json`, JSON.stringify({ date, lang: LANG, scenario: SCENARIO, turns: end.turns, points: end.grip, debrief: end.debrief }, null, 1));
}
const LANG = 'en', SCENARIO = 'arrest';

async function main(says: string[]) {
  const origin = `http://127.0.0.1:${process.env.PORT ?? 8080}`, got: Got[] = [];
  const ws = new WebSocket(`${origin.replace('http', 'ws')}/call`, { origin });
  let next = 0, heardUntil = 0, waiting = false;
  ws.on('open', () => ws.send(JSON.stringify({ t: 'start', lang: LANG, scenario: SCENARIO, mode: 'hold', adult: true, consent: true })));
  // Reply once the line would have finished playing.
  const timer = setInterval(() => {
    if (!waiting || Date.now() < heardUntil + 600 || next >= says.length) return;
    waiting = false;
    ws.send(JSON.stringify({ t: 'text', text: says[next++] }));
  }, 100);
  await new Promise<void>((done, fail) => {
    ws.on('error', fail);
    ws.on('close', () => fail(new Error('the call closed early')));
    ws.on('message', (data, binary) => {
      if (binary) { const pcm = Buffer.from(data as Buffer); got.push({ pcm }); heardUntil = Math.max(Date.now(), heardUntil) + pcm.length / 48; return; }
      const msg = JSON.parse(String(data)) as ServerMsg;
      got.push({ msg });
      if (msg.t === 'turn' && msg.final && msg.turn.speaker === 'scammer' && !msg.turn.tactics) waiting = true;
      if (msg.t === 'error') fail(new Error(msg.code));
      if (msg.t === 'debrief') done();
    });
  }).finally(() => clearInterval(timer));
  saveCall(got, 'client/public/real-call');
  for (const g of got) if ('msg' in g && g.msg.t === 'debrief') { for (const t of g.msg.turns) console.log(`${t.speaker}: ${t.text}`); console.log(`ending: ${g.msg.debrief.ending}, coach: ${g.msg.debrief.writtenBy}`); }
  process.exit(0);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });

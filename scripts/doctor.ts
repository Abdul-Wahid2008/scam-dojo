/** Checks the key, every configured model and one real spoken line, before visitors arrive. */
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { generator, makeClient, voiceOpener } from '../server/ai.js';
import { loadConfig } from '../server/config.js';
import { actorPrompt, directionFor, OPEN_CUE } from '../server/prompts.js';
import { LANGS } from '../shared/types.js';

const cfg = loadConfig();
if (!cfg.GEMINI_API_KEY) { console.log('No GEMINI_API_KEY in .env. Backup calls work; the live caller does not.'); process.exit(1); }
const ai: GoogleGenAI = makeClient(cfg);
let bad = 0;
const row = (ok: boolean, what: string, extra = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${extra ? `  ${extra}` : ''}`); };
const why = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 200);

for (const model of [...new Set([...cfg.DIRECTOR_MODELS, ...cfg.COACH_MODELS])]) {
  const t = Date.now();
  try { await generator(ai, [model])(z.object({ ready: z.boolean() }), 'Reply with JSON.', 'Set ready to true.', 20000); row(true, model, `${Date.now() - t} ms`); } catch (e) { row(false, model, why(e)); }
}
for (const model of cfg.LIVE_MODELS) for (const lang of LANGS) {
  let said = '', bytes = 0, first = 0, t = 0;
  try {
    let done!: () => void; const finished = new Promise<void>((r) => { done = r; });
    const link = await voiceOpener(ai)({ model, system: actorPrompt('bank', lang, directionFor('small_yes')), voice: 'Kore', lang, mode: 'hold', history: [] },
      { audio: (b) => { first ||= Date.now() - t; bytes += b.length; }, spoke: (s) => { said += s; }, heard: () => {}, turnEnd: () => done(), closed: () => done(), goAway: () => {} });
    t = Date.now(); link.text(OPEN_CUE);
    await Promise.race([finished, new Promise((r) => setTimeout(r, 20000))]);
    link.close();
    row(bytes > 0, `${model} speaks ${lang}`, `first sound ${first} ms, ${(bytes / 48000).toFixed(1)} s: ${said}`);
  } catch (e) { row(false, `${model} speaks ${lang}`, why(e)); }
}
console.log(bad ? `\n${bad} check(s) failed. Remove failing models from .env, or use tap replies.` : '\nReady for visitors.');
process.exit(bad ? 1 : 0);

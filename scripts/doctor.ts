/** Checks the key, every configured model and one real spoken line, before visitors arrive. */
import { z } from 'zod';
import { services } from '../server/ai.js';
import { TurnReplySchema, wav } from '../server/turnvoice.js';
import { loadConfig } from '../server/config.js';
import { actorPrompt, directionFor, OPEN_CUE } from '../server/prompts.js';
import { LANGS } from '../shared/types.js';

const cfg = loadConfig();
const ai = services(cfg);
if (!ai) { console.log('No OPENROUTER_API_KEY or GEMINI_API_KEY in .env. Backup calls work; the live caller does not.'); process.exit(1); }
console.log(`Using ${ai.provider}`);
let bad = 0;
const row = (ok: boolean, what: string, extra = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${extra ? `  ${extra}` : ''}`); };
const why = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 200);

for (const model of [...new Set([...cfg.DIRECTOR_MODELS, ...cfg.COACH_MODELS])]) {
  const t = Date.now();
  try { await ai.generate([model])(z.object({ ready: z.boolean() }), 'Reply with JSON.', 'Set ready to true.', 20000); row(true, model, `${Date.now() - t} ms`); } catch (e) { row(false, model, why(e)); }
}
for (const model of ai.voices) for (const lang of LANGS) {
  let said = '', bytes = 0, first = 0, t = 0;
  try {
    let done!: () => void; const finished = new Promise<void>((r) => { done = r; });
    const link = await ai.openVoice({ model, system: actorPrompt('bank', lang, directionFor('small_yes')), voice: 'Kore', lang, mode: 'hold', history: [] },
      { audio: (b) => { first ||= Date.now() - t; bytes += b.length; }, spoke: (s) => { said += s; }, heard: () => {}, turnEnd: () => done(), closed: () => done(), goAway: () => {} });
    t = Date.now(); link.text(OPEN_CUE);
    await Promise.race([finished, new Promise((r) => setTimeout(r, 20000))]);
    link.close();
    row(bytes > 0, `${model} speaks ${lang}`, `first sound ${first} ms, ${(bytes / 48000).toFixed(1)} s: ${said}`);
  } catch (e) { row(false, `${model} speaks ${lang}`, why(e)); }
}
// The microphone path: a spoken line made here goes to the model that listens, as a visitor's recording would.
const LINES = { en: 'No, I will call my family first.', hi: 'नहीं, मैं पहले अपने परिवार से बात करूँगा।', te: 'వద్దు, ముందు మా ఇంట్లో వాళ్లతో మాట్లాడతాను.' };
for (const lang of LANGS) {
  try {
    const pieces: Uint8Array[] = []; let rate = 24000;
    for (const model of cfg.SPEECH_MODELS) {
      try { for await (const p of ai.turns.speak(model, LINES[lang], 'Kore', AbortSignal.timeout(20000))) { pieces.push(p.pcm); rate = p.rate; } } catch { continue; }
      if (pieces.length) break;
    }
    if (!pieces.length) throw new Error('no speech model could make the test recording');
    const t = Date.now();
    const r = await ai.turns.write(cfg.TURN_MODELS[0], 'Transcribe the recording. Put the transcript in "heard" and the word ok in "say".', [{ role: 'visitor', wav: wav(Buffer.concat(pieces), rate) }], TurnReplySchema, AbortSignal.timeout(20000));
    row(r.heard.length > 8, `${cfg.TURN_MODELS[0]} hears ${lang}`, `${Date.now() - t} ms, said "${LINES[lang]}", heard "${r.heard}"`);
  } catch (e) { row(false, `${cfg.TURN_MODELS[0]} hears ${lang}`, why(e)); }
}
console.log(bad ? `\n${bad} check(s) failed. Remove failing models from .env, or use tap replies.` : '\nReady for visitors.');
process.exit(bad ? 1 : 0);

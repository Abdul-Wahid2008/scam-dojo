import { z } from 'zod';
import { cardMoments, firstSentence, hookedTurn, lineBefore } from '../shared/grip.js';
import { quoteIsReal } from '../shared/safety.js';
import { searchTactics } from '../shared/retrieval.js';
import { TACTIC_IDS, type GripPoint, type Lang, type Moment, type TacticId, type Turn } from '../shared/types.js';
import { LANG_NAME } from '../shared/scenarios.js';
import type { Config } from './config.js';
import type { Generate } from './ai.js';
import { cardsBlock, COACH_SYSTEM } from './prompts.js';

const Out = z.object({
  moments: z.array(z.object({ turnId: z.number(), quote: z.string(), tactic: z.enum(TACTIC_IDS), why: z.string(), say: z.string() })).max(3),
});
const SCRIPT: Record<Lang, RegExp> = { en: /[A-Za-z]/g, hi: /[\u0900-\u097f]/g, te: /[\u0c00-\u0c7f]/g };
/** Guards against an answer in the wrong language. */
export function inScript(text: string, lang: Lang): boolean {
  const letters = text.match(/[\p{L}\p{M}]/gu)?.length ?? 0;
  return letters > 0 && (text.match(SCRIPT[lang])?.length ?? 0) / letters >= 0.7;
}
/** Numbers and links are where a made-up fact does most harm, so coaching text may contain neither. */
const looksInvented = (s: string) => /https?:|www\.|\d{3,}/i.test(s);

export function checkMoments(raw: z.infer<typeof Out>['moments'], turns: Turn[], lang: Lang): Moment[] {
  const seen = new Set<number>();
  return raw.filter((m) => {
    const line = turns.find((t) => t.id === m.turnId && t.speaker === 'scammer');
    const ok = line && !seen.has(m.turnId) && quoteIsReal(m.quote, line.text)
      && inScript(m.why, lang) && inScript(m.say, lang) && !looksInvented(m.why + m.say) && m.why.length <= 500 && m.say.length <= 240;
    if (ok) seen.add(m.turnId);
    return ok;
  }).sort((a, b) => a.turnId - b.turnId);
}

export function cardsForCall(turns: Turn[]): TacticId[] {
  const labelled = turns.flatMap((t) => t.tactics ?? []);
  const found = searchTactics(turns.filter((t) => t.speaker === 'scammer').map((t) => t.text).join(' '), 4).map((h) => h.id);
  return [...new Set([...labelled, ...found])].slice(0, 7);
}

export async function geminiCoach(gen: Generate, turns: Turn[], points: GripPoint[], lang: Lang): Promise<Moment[]> {
  const hooked = hookedTurn(turns, points);
  const line = hooked === null ? undefined : lineBefore(turns, hooked);
  const script = turns.map((t) => `#${t.id} ${t.speaker === 'scammer' ? 'CALLER' : 'LISTENER'}: ${t.text}`).join('\n');
  const out = await gen(Out, COACH_SYSTEM,
    `LANGUAGE: ${LANG_NAME[lang].english}\n\nTACTIC CARDS\n${cardsBlock(cardsForCall(turns), lang)}\n\nTRANSCRIPT\n${script}\n\n${line ? `The grip meter rose most right after caller line #${line.id}. Include it.` : 'The listener was never clearly hooked. Praise what worked.'}`, 15000);
  return checkMoments(out.moments, turns, lang);
}

/** Same contract as finetune/contract.py. Change both together. */
export const LOCAL_SYSTEM = 'You are a scam-awareness coach. Read one exchange from a practice call. Reply with JSON only: {"tactic": one of authority|fear|urgency|isolation|fake_proof|helper|small_yes|block_checks|emotion|the_ask|none, "why": one or two plain sentences, "say": one short line the listener can say aloud}. Write "why" and "say" in the requested language.';
export const localPrompt = (lang: Lang, caller: string, listener: string) => `Language: ${LANG_NAME[lang].english}\nCaller: ${caller}\nListener: ${listener || '(silent)'}`;
const LocalOut = z.object({ tactic: z.enum([...TACTIC_IDS, 'none']), why: z.string(), say: z.string() });

/** The fine-tuned coach. Code picks the moments; the model explains each exchange. */
export async function localCoach(cfg: Config, turns: Turn[], points: GripPoint[], lang: Lang): Promise<Moment[]> {
  const picks = cardMoments(turns, points, lang);
  const raw = await Promise.all(picks.map(async (p) => {
    const line = turns.find((t) => t.id === p.turnId)!;
    const reply = turns.slice(turns.indexOf(line) + 1).find((t) => t.speaker === 'visitor');
    const res = await fetch(`${cfg.LOCAL_COACH_URL!.replace(/\/$/, '')}/v1/chat/completions`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(60000),
      body: JSON.stringify({ model: cfg.LOCAL_COACH_MODEL, temperature: 0.2, max_tokens: 300, response_format: { type: 'json_object' },
        // llama-server lets Gemma 4 think out loud by default, which uses up the whole answer. The coach was trained to answer directly.
        chat_template_kwargs: { enable_thinking: false },
        messages: [{ role: 'system', content: LOCAL_SYSTEM }, { role: 'user', content: localPrompt(lang, line.text, reply?.text ?? '') }] }),
    });
    if (!res.ok) throw new Error(`local coach answered ${res.status}`);
    const body = await res.json() as { choices: { message: { content: string } }[] };
    const o = LocalOut.parse(JSON.parse(body.choices[0].message.content));
    return { turnId: p.turnId, quote: firstSentence(line.text), tactic: o.tactic === 'none' ? p.tactic : o.tactic, why: o.why, say: o.say };
  }));
  return checkMoments(raw, turns, lang);
}

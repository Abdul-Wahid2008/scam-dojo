import { TACTICS } from './tactics.js';
import { TACTIC_IDS, type TacticId } from './types.js';

/**
 * BM25 over words and 3-character pieces. The pieces matter: Telugu and Hindi add endings to words,
 * so "కోడ్‌ని" still has to find the card that says "కోడ్".
 */
export function terms(text: string): string[] {
  const words = text.normalize('NFC').toLowerCase().replace(/[\u200c\u200d]/g, '').match(/[\p{L}\p{M}\d]+/gu) ?? [];
  const out: string[] = [];
  for (const w of words) {
    out.push(w);
    const chars = [...w];
    if (chars.length > 4) for (let i = 0; i + 3 <= chars.length; i++) out.push(`#${chars.slice(i, i + 3).join('')}`);
  }
  return out;
}

const docs = TACTIC_IDS.map((id) => {
  const c = TACTICS[id];
  const list = terms([c.name.en, c.name.hi, c.name.te, c.why.en, c.why.hi, c.why.te, c.cues, c.cues].join(' '));
  const tf = new Map<string, number>();
  for (const t of list) tf.set(t, (tf.get(t) ?? 0) + 1);
  return { id, tf, len: list.length };
});
const avgLen = docs.reduce((a, d) => a + d.len, 0) / docs.length;
const df = new Map<string, number>();
for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);

export interface Hit { id: TacticId; score: number }
export function searchTactics(query: string, k = 3): Hit[] {
  const q = new Set(terms(query));
  const K1 = 1.4, B = 0.6;
  return docs
    .map((d) => {
      let score = 0;
      for (const t of q) {
        const f = d.tf.get(t);
        if (!f) continue;
        const n = df.get(t)!;
        const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
        const weight = t.startsWith('#') ? 0.35 : 1;
        score += weight * idf * ((f * (K1 + 1)) / (f + K1 * (1 - B + (B * d.len) / avgLen)));
      }
      return { id: d.id, score };
    })
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

/** Candidates for the scammer's next move: what the visitor just said, then the scenario's arc, skipping recent repeats. */
export function nextTactics(visitorLine: string, arc: TacticId[], used: TacticId[], k = 3): TacticId[] {
  const recent = new Set(used.slice(-2));
  const hits = searchTactics(visitorLine, 5).map((h) => h.id);
  const fresh = arc.filter((t) => !used.includes(t));
  const asked = used.filter((t) => t === 'the_ask').length;
  const pool = [...new Set([...hits.slice(0, 2), ...fresh, ...hits, ...arc])].filter((t) => !recent.has(t));
  // Never jump to the ask before the listener has been worked on; afterwards let it return.
  const ready = new Set(used).size >= 3;
  const out = pool.filter((t) => t !== 'the_ask' || (ready && asked < 3)).slice(0, k);
  if (ready && asked === 0 && fresh.length <= 2 && !out.includes('the_ask')) out[out.length - 1] = 'the_ask';
  return out.length ? out : ['urgency'];
}

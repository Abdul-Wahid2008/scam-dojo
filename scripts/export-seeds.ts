/** Writes the hand-written, already labelled exchanges out as training seeds. */
import { writeFileSync } from 'node:fs';
import { HESITATE, SCENARIOS } from '../shared/scenarios.js';
import { TACTICS } from '../shared/tactics.js';
import { LANGS } from '../shared/types.js';
const rows = Object.values(SCENARIOS).flatMap((s) => s.stages.flatMap((st, i) => LANGS.flatMap((lang) =>
  [st.comply, HESITATE[i % 2], st.resist].map((r) => ({ lang, caller: st.line[lang], listener: r[lang], tactic: st.tactics[0], why: TACTICS[st.tactics[0]].why[lang], say: TACTICS[st.tactics[0]].say[lang] })))));
writeFileSync('finetune/seeds.jsonl', rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
writeFileSync('finetune/cards.json', JSON.stringify(Object.fromEntries(Object.values(TACTICS).map((c) => [c.id, { name: c.name, why: c.why, say: c.say }])), null, 1));
console.log(`${rows.length} seeds`);

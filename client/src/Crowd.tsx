import { useEffect, useState } from 'react';
import { SCENARIOS } from '../../shared/scenarios.js';
import { TACTICS } from '../../shared/tactics.js';
import { BeltPicture, Cord } from './Cord.js';
import { IDLE, watchCrowd, type CrowdState } from './crowd.js';
import { BELT, ENDING, WORDS } from './words.js';

/** The projector view: one huge number, one cord, and the trick being used right now. */
export function Crowd() {
  const [s, set] = useState<CrowdState>(IDLE);
  useEffect(() => watchCrowd(set), []);
  const w = WORDS[s.lang], line = [...s.turns].reverse().find((t) => t.speaker === 'scammer'), mine = [...s.turns].reverse().find((t) => t.speaker === 'visitor');
  if (s.phase === 'idle' || s.phase === 'ringing') return (
    <main className="crowd idle" lang={s.lang}><h1>Scam Dojo</h1><Cord grip={20} busy={s.phase === 'ringing'} /><p>{s.phase === 'ringing' ? w.incoming : w.crowdWait}</p><small>{w.crowdHint}</small></main>);
  const heat = Math.round(Math.max(0, Math.min(1, (s.grip - 20) / 50)) * 100);
  const names = [...new Set(s.turns.filter((t) => t.speaker === 'scammer').flatMap((t) => t.tactics ?? []))], now = new Set(line?.tactics ?? []);
  return (
    <main className={`crowd ${heat > 78 ? 'hot' : ''}`} lang={s.lang} style={{ background: `color-mix(in oklab, #C8201A ${heat}%, #F7C600)` }}>
      <header><b>{SCENARIOS[s.scenario].caller.shown.name[s.lang]}</b><span>{w.practice}</span></header>
      <div className="meter"><Cord grip={s.grip} busy={s.talking} tight="#1B1A17" /><p><span>{w.grip}</span><output>{Math.round(s.grip)}</output></p></div>
      {s.phase === 'debrief' && s.debrief
        ? <section className="end"><p>{ENDING[s.debrief.ending][s.lang]}</p><figure><BeltPicture kind={s.debrief.belt} /><figcaption>{BELT[s.debrief.belt][s.lang]}</figcaption></figure></section>
        : <section className="now"><p className="theirs">{line?.text}</p>{mine && line && mine.id > line.id - 1 && <p className="mine">{w.you}: {mine.text}</p>}</section>}
      <ul>{names.map((t) => <li key={t} className={now.has(t) && s.phase === 'call' ? 'live' : ''}>{TACTICS[t].name[s.lang]}</li>)}</ul>
    </main>
  );
}

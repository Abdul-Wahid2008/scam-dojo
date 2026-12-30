import { useEffect, useMemo, useState } from 'react';
import { buildFrames } from '../../shared/replay.js';
import { SCENARIOS } from '../../shared/scenarios.js';
import { TACTICS } from '../../shared/tactics.js';
import { BeltPicture, Cord } from './Cord.js';
import { IDLE, watchCrowd, type CrowdState } from './crowd.js';
import { CallCord, Exchange, heatStyle, isHot } from './Replay.js';
import { BELT, ENDING, WORDS } from './words.js';

/** The projector view: one huge number, one cord, and the trick being used right now. */
export function Crowd() {
  const [s, set] = useState<CrowdState>(IDLE);
  useEffect(() => watchCrowd(set), []);
  const w = WORDS[s.lang], line = [...s.turns].reverse().find((t) => t.speaker === 'scammer'), mine = [...s.turns].reverse().find((t) => t.speaker === 'visitor');
  const frames = useMemo(() => s.replay ? buildFrames(s.turns, s.replay.points) : [], [s.turns, s.replay?.points]);
  const first = useMemo(() => s.replay?.first ? buildFrames(s.replay.first.turns, s.replay.first.points) : undefined, [s.replay?.first]);
  if (s.phase === 'idle' || s.phase === 'ringing') return (
    <main className="crowd idle" lang={s.lang}><h1 className="painted">Scam Dojo</h1><Cord grip={20} busy={s.phase === 'ringing'} /><p>{s.phase === 'ringing' ? w.incoming : w.crowdWait}</p><small>{w.crowdHint}</small></main>);
  const step = s.replay && frames[s.replay.at];
  if (s.phase === 'debrief' && s.debrief && s.replay && step) {
    const hooked = frames.findIndex((f) => f.turn.id === s.debrief!.hookedTurnId), at = s.replay.at;
    return (
      <main className={`crowd replaying ${isHot(step.grip) ? 'hot' : ''}`} lang={s.lang} style={heatStyle(step.grip)}>
        <header><b>{ENDING[s.debrief.ending][s.lang]}</b><figure><BeltPicture kind={s.debrief.belt} /><figcaption>{BELT[s.debrief.belt][s.lang]}</figcaption></figure></header>
        <Exchange lang={s.lang} frames={frames} at={at} moments={s.debrief.moments} title={s.replay.title} />
        <CallCord lang={s.lang} frames={frames} at={at} hooked={hooked} first={first} done={s.replay.done} />
      </main>);
  }
  const names = [...new Set(s.turns.filter((t) => t.speaker === 'scammer').flatMap((t) => t.tactics ?? []))], now = new Set(line?.tactics ?? []);
  return (
    <main className={`crowd ${isHot(s.grip) ? 'hot' : ''}`} lang={s.lang} style={heatStyle(s.grip)}>
      <header><b>{SCENARIOS[s.scenario].caller.shown.name[s.lang]}</b><span>{w.practice}</span></header>
      <div className="meter"><Cord grip={s.grip} busy={s.talking} tight="#1B1A17" /><p><span>{w.grip}</span><output>{Math.round(s.grip)}</output></p></div>
      {s.phase === 'debrief' && s.debrief
        ? <section className="end"><p>{ENDING[s.debrief.ending][s.lang]}</p><figure><BeltPicture kind={s.debrief.belt} /><figcaption>{BELT[s.debrief.belt][s.lang]}</figcaption></figure></section>
        : <section className="now"><p className="theirs">{line?.text}</p>{mine && line && mine.id > line.id - 1 && <p className="mine">{w.you}: {mine.text}</p>}</section>}
      <ul>{names.map((t) => <li key={t} className={now.has(t) && s.phase === 'call' ? 'live' : ''}>{TACTICS[t].name[s.lang]}</li>)}</ul>
    </main>
  );
}

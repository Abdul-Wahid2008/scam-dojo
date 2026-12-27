import { useEffect, useRef, useState, type FormEvent } from 'react';
import { lineBefore } from '../../shared/grip.js';
import { LANG_NAME, PERSONA_NAME, SCENARIOS } from '../../shared/scenarios.js';
import { TACTICS } from '../../shared/tactics.js';
import type { Lang, ScenarioId } from '../../shared/types.js';
import { BeltPicture, Cord, Handset } from './Cord.js';
import { answerCrowd, IDLE, shareWithCrowd } from './crowd.js';
import { useCall, type CallView, type ReplyMode, type Setup } from './useCall.js';
import { BELT, ENDING, WORDS } from './words.js';

const PREVIEW = import.meta.env.MODE === 'preview';
interface Status { live: boolean; pin: boolean; provider?: 'openrouter' | 'google' | null }
const LANG_ORDER: Lang[] = ['te', 'hi', 'en'];
const CALLS = Object.keys(SCENARIOS) as ScenarioId[];

export function App() {
  const [status, setStatus] = useState<Status>({ live: false, pin: false });
  const [setup, setSetup] = useState<Setup>({ lang: 'en', scenario: 'arrest', mode: 'tap', pin: '' });
  const [step, setStep] = useState<'home' | 'consent'>('home');
  const call = useCall();
  const v = call.view;

  useEffect(() => {
    answerCrowd();
    if (PREVIEW) return;
    fetch('/api/status').then((r) => r.json()).then((s: Status) => { setStatus(s); if (s.live) setSetup((x) => ({ ...x, mode: 'hold' })); }).catch(() => {});
  }, []);
  useEffect(() => { document.documentElement.lang = setup.lang; }, [setup.lang]);
  useEffect(() => { window.scrollTo(0, 0); }, [v.phase, step]);
  useEffect(() => {
    const phase = v.phase === 'idle' || v.phase === 'error' ? (step === 'consent' ? 'ringing' : 'idle') : v.phase === 'connecting' ? 'ringing' : v.phase === 'debrief' ? 'debrief' : 'call';
    shareWithCrowd({ ...IDLE, phase, lang: setup.lang, scenario: setup.scenario, grip: v.grip, turns: v.turns, talking: v.talking, debrief: v.debrief });
  }, [v, setup.lang, setup.scenario, step]);

  const again = () => { call.reset(); setStep('home'); setSetup((s) => ({ ...s, mode: status.live ? (s.mode === 'tap' ? 'hold' : s.mode) : 'tap' })); };
  if (v.phase === 'connecting' || v.phase === 'call' || v.phase === 'writing') return <CallScreen setup={call.setup.current ?? setup} call={call} />;
  if (v.phase === 'debrief' && v.debrief) return <DebriefScreen lang={setup.lang} view={v} onRetry={call.retry} onAgain={again} />;
  if (v.phase === 'error') return <ErrorScreen lang={setup.lang} code={v.error ?? 'ai_unreachable'} onBackup={call.fallBack} onBack={again} />;
  if (step === 'consent') return <Consent setup={setup} router={status.provider === 'openrouter'} onBack={() => setStep('home')} onAnswer={() => call.start(setup)} />;
  return <Home status={status} setup={setup} onChange={(p) => setSetup((s) => ({ ...s, ...p }))} onNext={() => setStep('consent')} />;
}

function Home({ status, setup, onChange, onNext }: { status: Status; setup: Setup; onChange(p: Partial<Setup>): void; onNext(): void }) {
  const w = WORDS[setup.lang];
  const modes: { id: ReplyMode; name: string; hint: string }[] = [
    { id: 'hold', name: w.hold, hint: w.holdHint }, { id: 'open', name: w.open, hint: w.openHint }, { id: 'tap', name: w.tap, hint: w.tapHint },
  ];
  const needPin = status.pin && setup.mode !== 'tap';
  return (
    <main className="home">
      <header>
        <div className="top"><h1>Scam Dojo</h1>{!PREVIEW && <button className="quiet" onClick={() => window.open('#crowd', 'scam-dojo-crowd', 'popup,width=1280,height=720')}>{w.crowd}</button>}</div>
        <div className="line"><Handset /><Cord grip={18} busy /></div>
        <p className="pitch">{w.pitch}</p><p className="how">{w.how}</p>
      </header>
      <form className="setup" onSubmit={(e) => { e.preventDefault(); onNext(); }}>
        <fieldset><legend>{w.pickLang}</legend><div className="langs">
          {LANG_ORDER.map((l) => <label key={l} className="pill" lang={l}><input type="radio" name="lang" id={`lang-${l}`} checked={setup.lang === l} onChange={() => onChange({ lang: l })} /><span>{LANG_NAME[l].native}</span></label>)}
        </div></fieldset>
        <fieldset><legend>{w.pickCall}</legend><div className="calls">
          {CALLS.map((id) => <label key={id} className="slip"><input type="radio" name="call" id={`call-${id}`} checked={setup.scenario === id} onChange={() => onChange({ scenario: id })} />
            <span><b>{SCENARIOS[id].title[setup.lang]}</b><small>{SCENARIOS[id].blurb[setup.lang]}</small></span></label>)}
        </div></fieldset>
        {status.live
          ? <fieldset><legend>{w.pickVoice}</legend><div className="modes">
              {modes.map((m) => <label key={m.id} className="slip"><input type="radio" name="mode" id={`mode-${m.id}`} checked={setup.mode === m.id} onChange={() => onChange({ mode: m.id })} /><span><b>{m.name}</b><small>{m.hint}</small></span></label>)}
            </div></fieldset>
          : <p className="note">{PREVIEW ? w.tapHint : w.liveOff}</p>}
        {needPin && <label className="pin">{w.pin}<input id="pin" type="password" autoComplete="off" value={setup.pin} onChange={(e) => onChange({ pin: e.target.value })} required /></label>}
        <button className="big">{w.next}</button>
      </form>
    </main>
  );
}

function Consent({ setup, router, onBack, onAnswer }: { setup: Setup; router: boolean; onBack(): void; onAnswer(): void }) {
  const w = WORDS[setup.lang], live = setup.mode !== 'tap', s = SCENARIOS[setup.scenario];
  const [ok, setOk] = useState(false);
  return (
    <main className="consent">
      <section className="rules"><h1>{w.consentTitle}</h1>
        <ul><li>{w.c1}</li><li>{w.c2}</li>{live && <li>{router ? w.c3r : w.c3}</li>}<li>{w.c4}</li></ul>
        <label className="tick"><input id="agree" type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /><span>{live ? w.adult : w.agree}</span></label>
        {live && <p className="small">{w.under}</p>}
        <div className="row"><button className="quiet" onClick={onBack}>{w.back}</button><button className="big green" disabled={!ok} onClick={onAnswer}>{w.answer}</button></div>
      </section>
      <CharacterCard lang={setup.lang} text={s.card[setup.lang]} />
    </main>
  );
}
function CharacterCard({ lang, text }: { lang: Lang; text: string }) {
  return <aside className="card"><span>{WORDS[lang].card}</span><b>{PERSONA_NAME[lang]}</b><p>{text}</p><strong aria-label="7 3 1 5">7315</strong></aside>;
}

function CallScreen({ setup, call }: { setup: Setup; call: ReturnType<typeof useCall> }) {
  const v = call.view, w = WORDS[setup.lang], s = SCENARIOS[setup.scenario];
  const [text, setText] = useState(''), [left, setLeft] = useState<number | null>(null);
  const line = [...v.turns].reverse().find((t) => t.speaker === 'scammer'), mine = [...v.turns].reverse().find((t) => t.speaker === 'visitor');
  const hold = call.hold, liveHold = v.live && setup.mode === 'hold' && v.phase === 'call';
  useEffect(() => {
    if (!liveHold) return;
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || (e.target instanceof HTMLButtonElement && !e.target.classList.contains('talk'));
    const down = (e: KeyboardEvent) => { if (e.code === 'Space' && !typing(e)) { e.preventDefault(); if (!e.repeat) hold(true); } };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space' && !typing(e)) { e.preventDefault(); hold(false); } };
    const off = () => hold(false);
    addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', off);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', off); };
  }, [liveHold, hold]);
  useEffect(() => {
    if (!v.endsAt || v.phase !== 'call') { setLeft(null); return; }
    const i = setInterval(() => setLeft(Math.max(0, Math.ceil((v.endsAt - Date.now()) / 1000))), 500);
    return () => clearInterval(i);
  }, [v.endsAt, v.phase]);
  const state = v.phase === 'connecting' ? w.connecting : v.phase === 'writing' ? w.writing : v.talking ? w.theirTurn : w.listening;
  const submit = (e: FormEvent) => { e.preventDefault(); if (text.trim()) { call.type(text.trim()); setText(''); } };
  const noticeText = v.notice === 'hidden' ? w.hidden : v.notice === 'reconnecting' ? w.reconnecting : v.notice === 'reconnected' ? w.reconnected : null;
  return (
    <main className="call">
      <header><span className="tag">{w.practice}</span>{left !== null && <span className="clock">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>}</header>
      <section className="who"><h1>{s.caller.shown.name[setup.lang]}</h1><p>{s.caller.shown.org[setup.lang]}</p><Cord grip={v.talking ? 45 : 12} busy={v.talking} ink="#ffffff" tight="#F7C600" weight={8} /><p className="state" role="status">{state}</p></section>
      <section className="said" aria-live="polite">
        {v.phase === 'writing' && v.ending ? <p className="theirs">{ENDING[v.ending][setup.lang]}</p> : line && <p className="theirs" key={line.id}>{line.text}</p>}
        {mine && v.phase === 'call' && line && mine.id > line.id && <p className="mine">{w.you}: {mine.text}</p>}
      </section>
      {noticeText && <p className="toast" role="alert">{noticeText}</p>}
      {v.phase === 'call' && <section className="reply">
        {!v.live && <><h2>{w.yourReply}</h2><div className="choices">{v.choices.map((c) => <button key={c.kind} data-kind={c.kind} onClick={() => call.choose(c.kind)}>{c.text}</button>)}</div></>}
        {liveHold && <button className={`talk ${v.holding ? 'on' : ''}`} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); hold(true); }} onPointerUp={() => hold(false)} onPointerCancel={() => hold(false)} onContextMenu={(e) => e.preventDefault()}>{v.holding ? w.listening : w.hold}</button>}
        {v.live && <form className="typed" onSubmit={submit}><input id="typed" aria-label={w.typeReply} placeholder={w.typeReply} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" /><button>{w.send}</button></form>}
      </section>}
      {(v.phase === 'call' || v.phase === 'connecting') && <footer>
        {v.phase === 'call' && <button className="spot" disabled={!line || line.spotted} onClick={(e) => { e.currentTarget.blur(); call.spot(); }}>{line?.spotted ? w.spotted : w.spot}</button>}
        <button className="hang" onClick={call.hangup}>{w.hangup}</button>
      </footer>}
      {v.phase === 'call' && <p className="reminder">{s.card[setup.lang]}</p>}
    </main>
  );
}

function DebriefScreen({ lang, view, onRetry, onAgain }: { lang: Lang; view: CallView; onRetry(id: number): void; onAgain(): void }) {
  const w = WORDS[lang], d = view.debrief!;
  const hooked = d.hookedTurnId === null ? undefined : view.turns.find((t) => t.id === d.hookedTurnId);
  const line = hooked && lineBefore(view.turns, hooked.id);
  const retryId = hooked?.id ?? view.turns.find((t) => t.speaker === 'visitor')?.id;
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => { top.current?.focus(); }, []);
  const gripAt = (id: number) => view.points.filter((p) => p.turnId === id).at(-1)?.value;
  return (
    <main className="debrief">
      <header className="result"><div><h1 ref={top} tabIndex={-1}>{ENDING[d.ending][lang]}</h1>
        <dl><div><dt>{w.peak}</dt><dd>{d.peak}</dd></div><div><dt>{w.spots}</dt><dd>{d.spotted}</dd></div></dl></div>
        <figure><BeltPicture kind={d.belt} /><figcaption>{BELT[d.belt][lang]}</figcaption></figure></header>
      <div className="wind"><Cord grip={d.peak} /></div>
      <section className="moment"><h2>{hooked ? w.hooked : w.notHooked}</h2>
        {hooked && line && <div className="exchange"><p className="theirs">{line.text}</p><p className="mine">{hooked.text}</p></div>}
        <div className="row">{retryId !== undefined && d.ending !== 'safety_stop' && <button className="big red" onClick={() => onRetry(retryId)}>{w.retry}</button>}<button className="quiet" onClick={onAgain}>{w.again}</button></div>
      </section>
      <section className="lessons">{d.moments.map((m) => { const c = TACTICS[m.tactic]; return (
        <article key={m.turnId}><h3>{c.name[lang]}</h3><blockquote>{m.quote}</blockquote><p>{m.why}</p><p className="sayit"><span>{w.sayNext}</span>{m.say}</p>
          <a href={c.source.url} target="_blank" rel="noreferrer">{w.source}: {c.source.title}</a></article>); })}
      </section>
      <details><summary>{w.full}</summary><ol>{view.turns.map((t) => <li key={t.id} className={t.speaker}><p>{t.text}</p>{gripAt(t.id) !== undefined && <span>{w.grip} {gripAt(t.id)}</span>}</li>)}</ol></details>
      <footer><p className="real">{w.real}</p><p className="small">{d.writtenBy === 'ai' ? w.byAi : w.byCards} {w.gripNote}</p></footer>
    </main>
  );
}

function ErrorScreen({ lang, code, onBackup, onBack }: { lang: Lang; code: string; onBackup(): void; onBack(): void }) {
  const w = WORDS[lang];
  return <main className="consent"><section className="rules"><h1>{w.errTitle}</h1><p>{w.err[code] ?? w.err.ai_unreachable}</p><div className="row"><button className="quiet" onClick={onBack}>{w.back}</button><button className="big" onClick={onBackup}>{w.goBackup}</button></div></section></main>;
}

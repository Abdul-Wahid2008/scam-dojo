import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { TACTICS } from '../../shared/tactics.js';
import { buildFrames, exchangeAt, ifRefused } from '../../shared/replay.js';
import { LANG_NAME, PERSONA_NAME, SCENARIOS } from '../../shared/scenarios.js';
import type { Lang, ScenarioId, Turn } from '../../shared/types.js';
import { BeltPicture, Cord, HangingPhone } from './Cord.js';
import { answerCrowd, IDLE, shareWithCrowd, type Tried } from './crowdLink.js';
import { CallCord, Exchange, heatStyle, isHot, useReplay } from './Replay.js';
import { hushRecorded, loadRecorded, playRecorded, type RecordedCall } from './recorded.js';
import { useCall, type CallView, type ReplyMode, type Setup } from './useCall.js';
import { BELT, ENDING, WORDS } from './words.js';

const SINGLE_FILE = import.meta.env.MODE === 'preview', ONLINE = import.meta.env.MODE === 'online';
/** Builds with no server behind them. */
const PREVIEW = SINGLE_FILE || ONLINE;
const REPO = 'https://github.com/Abdul-Wahid2008/scam-dojo';
interface Status { live: boolean; pin: boolean; provider?: 'openrouter' | 'google' | null }
const LANG_ORDER: Lang[] = ['te', 'hi', 'en'];
const CALLS = Object.keys(SCENARIOS) as ScenarioId[];

export function App() {
  const [status, setStatus] = useState<Status>({ live: false, pin: false });
  const [setup, setSetup] = useState<Setup>({ lang: 'en', scenario: 'arrest', mode: 'tap', pin: '' });
  const [step, setStep] = useState<'home' | 'consent'>('home');
  const call = useCall();
  const v = call.view;
  const [first, setFirst] = useState<Tried | null>(null), [sampled, setSampled] = useState<'no' | 'written' | 'real'>('no');
  const [real, setReal] = useState<RecordedCall | null>(null);
  const [seen, setReplayStep] = useState<Step>({ at: 0, done: false });

  useEffect(() => {
    answerCrowd();
    if (!SINGLE_FILE) void loadRecorded().then(setReal);
    if (PREVIEW) return;
    fetch('/api/status').then((r) => r.json()).then((s: Status) => { setStatus(s); if (s.live) setSetup((x) => ({ ...x, mode: 'hold' })); }).catch(() => {});
  }, []);
  useEffect(() => { document.documentElement.lang = setup.lang; }, [setup.lang]);
  useEffect(() => { window.scrollTo(0, 0); }, [v.phase, step]);
  useEffect(() => {
    const phase = v.phase === 'idle' || v.phase === 'error' ? (step === 'consent' ? 'ringing' : 'idle') : v.phase === 'connecting' ? 'ringing' : v.phase === 'debrief' ? 'debrief' : 'call';
    shareWithCrowd({ ...IDLE, phase, lang: setup.lang, scenario: setup.scenario, grip: v.grip, turns: v.turns, talking: v.talking, debrief: v.debrief, replay: phase === 'debrief' ? { points: v.points, first, ...seen } : null });
  }, [v, setup.lang, setup.scenario, step, seen, first]);

  const again = () => { call.reset(); setFirst(null); setSampled('no'); setStep('home'); setSetup((s) => ({ ...s, mode: status.live ? (s.mode === 'tap' ? 'hold' : s.mode) : 'tap' })); };
  if (v.phase === 'connecting' || v.phase === 'call' || v.phase === 'writing') return <CallScreen setup={call.setup.current ?? setup} call={call} />;
  if (v.phase === 'debrief' && v.debrief) return <DebriefScreen key={first ? 'again' : 'first'} lang={setup.lang} view={v} first={first} sample={sampled} call={call} onStep={setReplayStep} onAgain={again}
    onRetry={(id) => { setFirst((f) => f ?? { turns: v.turns, points: v.points }); setSampled('no'); call.retry(id); }} />;
  if (v.phase === 'error') return <ErrorScreen lang={setup.lang} code={v.error ?? 'ai_unreachable'} onBackup={call.fallBack} onBack={again} />;
  if (step === 'consent') return <Consent setup={setup} router={status.provider === 'openrouter'} onBack={() => setStep('home')} onAnswer={() => call.start(setup)} />;
  return <Home status={status} setup={setup} onChange={(p) => setSetup((s) => ({ ...s, ...p }))} onNext={() => setStep('consent')} real={!!real} onReal={() => { if (!real) return; setSampled('real'); setSetup((x) => ({ ...x, mode: 'tap', lang: real.lang, scenario: real.scenario })); call.recorded(real); }} onSample={() => { setSampled('written'); setSetup((x) => ({ ...x, mode: 'tap' })); call.sample(setup); }} />;
}

function Home({ status, setup, real, onChange, onNext, onSample, onReal }: { real: boolean; onReal(): void; status: Status; setup: Setup; onChange(p: Partial<Setup>): void; onNext(): void; onSample(): void }) {
  const w = WORDS[setup.lang];
  const modes: { id: ReplyMode; name: string; hint: string }[] = [
    { id: 'hold', name: w.hold, hint: w.holdHint }, { id: 'open', name: w.open, hint: w.openHint }, { id: 'tap', name: w.tap, hint: w.tapHint },
  ];
  const needPin = status.pin && setup.mode !== 'tap';
  return (
    <main className="home">
      <header>
        <HangingPhone />
        <h1 className="painted">Scam<br />Dojo</h1>
        <p className="pitch">{w.pitch}</p><p className="how">{w.how}</p>
        <div className="row">{real && <button className="quiet real-call" onClick={onReal}>{w.realCall}</button>}<button className="quiet" onClick={onSample}>{w.sample}</button>{!PREVIEW && <button className="quiet" onClick={() => window.open('#crowd', 'scam-dojo-crowd', 'popup,width=1280,height=720')}>{w.crowd}</button>}</div>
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
          : <p className="note">{ONLINE ? <>{w.online} <a href={REPO}>GitHub</a></> : PREVIEW ? w.tapHint : w.liveOff}</p>}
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

interface Step { at: number; done: boolean; title?: string }
interface DebriefProps { lang: Lang; view: CallView; first: Tried | null; sample: 'no' | 'written' | 'real'; call: ReturnType<typeof useCall>; onStep(s: Step): void; onRetry(id: number): void; onAgain(): void }
const speakSaved = (t: Turn) => playRecorded(t.id);
function DebriefScreen({ lang, view, first, sample, call, onStep, onRetry, onAgain }: DebriefProps) {
  const w = WORDS[lang], d = view.debrief!;
  const frames = useMemo(() => buildFrames(view.turns, view.points), [view.turns, view.points]);
  const old = useMemo(() => first ? buildFrames(first.turns, first.points) : undefined, [first]);
  const better = !!old && !!frames.length && d.ending !== 'gave_secret' && frames.at(-1)!.grip < old.at(-1)!.grip;
  // After a better second try, ignore the hooked turn: it is in the part both tries share.
  const hooked = better ? -1 : frames.findIndex((f) => f.turn.id === d.hookedTurnId);
  const r = useReplay(frames, hooked, sample === 'real' ? speakSaved : undefined), top = useRef<HTMLHeadingElement>(null);
  // Retry from the step on screen: that reply, or the next one if a caller line is shown.
  const retryId = (r.done ? frames.slice(r.at).find((f) => f.turn.speaker === 'visitor')?.turn.id : undefined) ?? d.hookedTurnId ?? view.turns.find((t) => t.speaker === 'visitor')?.id;
  useEffect(() => { top.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => hushRecorded, [r.at]);
  const now = frames[r.at], grip = now?.grip ?? 10, atHook = hooked >= 0 && r.at === hooked, atEnd = r.at === frames.length - 1;
  const line = exchangeAt(frames, r.at).line;
  const title = atHook ? w.hooked : atEnd && better ? w.better : atEnd && hooked < 0 ? w.notHooked : undefined;
  useEffect(() => onStep({ at: r.at, done: r.done, title }), [r.at, r.done, title]);
  const lesson = atHook ? d.moments.find((m) => m.turnId === line?.id) : undefined;
  const sayNext = lesson?.say ?? (atHook && line?.tactics?.length ? TACTICS[line.tactics[0]].say[lang] : undefined);
  return (
    <main className="debrief">
      <section className={`replay ${isHot(grip) ? 'hot' : ''}`} style={heatStyle(grip)}>
        <header className="result"><div>{sample !== 'no' && <span className="tag">{sample === 'real' ? w.realTag : w.sampleTag}</span>}<h1 ref={top} tabIndex={-1}>{ENDING[d.ending][lang]}</h1></div>
          <figure><BeltPicture kind={d.belt} /><figcaption>{BELT[d.belt][lang]}</figcaption></figure></header>
        {now && <>
          <Exchange lang={lang} frames={frames} at={r.at} moments={d.moments} title={title}>
            {line && r.done && call.canHear(line, lang) && <button className="hear" aria-label={w.hear} title={w.hear} onClick={() => call.hear(line, lang)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M16 9c1.5 1.7 1.5 4.3 0 6M18.5 6.5c3 3.200 3 7.800 0 11" /></svg></button>}
          </Exchange>
          <CallCord lang={lang} frames={frames} at={r.at} hooked={hooked} first={old} done={r.done} onPick={r.go} />
          {atHook && !old && sayNext && <p className="instead"><span>{w.ifSaid}</span> <b>“{sayNext}”</b> {w.ifNote} <b>{Math.round(ifRefused(frames, hooked))}</b></p>}
          <div className="controls">
            <button className="play" onClick={() => { hushRecorded(); r.toggle(); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={r.playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M6 3l15 9-15 9z'} /></svg>{r.playing ? w.pause : w.replay}</button>
            <input type="range" id="scrub" aria-label={w.step} aria-valuetext={`${w.grip} ${Math.round(grip)}`} min={0} max={frames.length - 1} step={1} value={r.at} onChange={(e) => r.go(+e.target.value)} />
            {hooked >= 0 && !atHook && r.done && <button className="quiet tohook" onClick={() => r.go(hooked)}>{w.toHook}</button>}
          </div>
        </>}
        <div className="row next">{retryId !== undefined && d.ending !== 'safety_stop' && <button className="big retry" onClick={() => onRetry(retryId)}>{w.retry}</button>}<button className="quiet again" onClick={onAgain}>{w.again}</button>
          <dl><div><dt>{w.peak}</dt><dd>{d.peak}</dd></div><div><dt>{w.spots}</dt><dd>{d.spotted}</dd></div></dl></div>
      </section>
      <section className="lessons">{d.moments.map((m) => { const c = TACTICS[m.tactic]; return (
        <article key={m.turnId}><h3>{c.name[lang]}</h3><blockquote>{m.quote}</blockquote><p>{m.why}</p><p className="sayit"><span>{w.sayNext}</span>{m.say}</p>
          <a href={c.source.url} target="_blank" rel="noreferrer">{w.source}: {c.source.title}</a></article>); })}
      </section>
      <details><summary>{w.full}</summary><ol>{frames.map(({ turn: t, grip: g }) => <li key={t.id} className={t.speaker}><p>{t.text}</p><span>{w.grip} {Math.round(g)}</span></li>)}</ol></details>
      <footer><p className="real">{w.real}</p><p className="small">{d.writtenBy === 'ai' ? w.byAi : w.byCards} {w.gripNote}</p></footer>
    </main>
  );
}

function ErrorScreen({ lang, code, onBackup, onBack }: { lang: Lang; code: string; onBackup(): void; onBack(): void }) {
  const w = WORDS[lang];
  return <main className="consent"><section className="rules"><h1>{w.errTitle}</h1><p>{w.err[code] ?? w.err.ai_unreachable}</p><div className="row"><button className="quiet" onClick={onBack}>{w.back}</button><button className="big" onClick={onBackup}>{w.goBackup}</button></div></section></main>;
}

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { TACTICS } from '../../shared/tactics.js';
import { exchangeAt, forkAt, ifRefused, type Frame } from '../../shared/replay.js';
import type { Lang, Moment, Turn } from '../../shared/types.js';
import { HandsetShape, Strands } from './Cord.js';
import { smooth, wind } from './coil.js';
import { MOVE, WORDS } from './words.js';

export const heatOf = (grip: number) => Math.round(Math.max(0, Math.min(1, (grip - 20) / 50)) * 100);
export const heatStyle = (grip: number) => ({ background: `color-mix(in oklab, #C8201A ${heatOf(grip)}%, #F7C600)` });
export const isHot = (grip: number) => heatOf(grip) > 78;

function useSize() {
  const ref = useRef<HTMLDivElement>(null), [size, set] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current!, see = () => set({ w: el.clientWidth, h: el.clientHeight }), o = new ResizeObserver(see);
    see(); o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, size] as const;
}

export interface ChartProps { lang: Lang; frames: Frame[]; at: number; hooked: number; first?: Frame[]; done: boolean; onPick?(i: number): void }

/** Draws the call as a cord. Height and winding show the grip after each turn. */
export function CallCord({ lang, frames, at, hooked, first, done, onPick }: ChartProps) {
  const w = WORDS[lang], clip = useId(), [ref, { w: W, h: H }] = useSize();
  const wide = W > 700, radius = Math.max(9, Math.min(26, H * 0.062)), strand = radius * 0.46;
  const steps = Math.max(frames.length, first?.length ?? 0, 2);
  const left = radius + 4, right = W - (wide ? Math.max(200, W * 0.19) : 96), top = radius + 22, bottom = H - radius - 14;
  const x = (i: number) => left + ((i + 1) / steps) * (right - left), y = (g: number) => bottom - (g / 100) * (bottom - top);
  const cord = useMemo(() => {
    if (!W) return null;
    const spots = [{ x: -260, y: y(10), grip: 10 }, ...frames.map((f, i) => ({ x: x(i), y: y(f.grip), grip: f.grip }))];
    return wind(smooth(spots), radius, strand, 26);
  }, [frames, steps, W, H]);
  const fork = first ? forkAt(first, frames) : 0;
  const old = first && W ? smooth(first.slice(Math.max(0, fork - 1)).map((f, i) => ({ x: x(i + Math.max(0, fork - 1)), y: y(f.grip), grip: 0 }))).map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('') : '';
  const f = frames[at], X = x(at), Y = y(f?.grip ?? 10);
  const showIf = !first && at === hooked && hooked > 0, ifGrip = showIf ? ifRefused(frames, hooked) : 0;
  const pick = (clientX: number) => { const px = clientX - ref.current!.getBoundingClientRect().left; onPick?.(Math.max(0, Math.min(frames.length - 1, Math.round(((px - left) / (right - left)) * steps - 1)))); };
  const size = wide ? 0.34 : 0.13;
  return (
    <div ref={ref} className="callcord" onClick={onPick && ((e) => pick(e.clientX))}>
      {cord && <svg width={W} height={H} aria-hidden="true">
        <defs><clipPath id={clip}><rect className="reach" x={-300} y={-60} height={H + 120} width={W + 300} style={{ transform: `translateX(${X - W}px)` }} /></clipPath></defs>
        <g className="rules"><path d={`M0 ${y(100)}H${right}M0 ${y(50)}H${right}M0 ${y(0)}H${right}`} /></g>
        {old && <path className="old" d={old} />}
        {done && !showIf && at < frames.length - 1 && <g opacity=".2"><Strands {...cord} strand={strand} /></g>}
        <g clipPath={`url(#${clip})`}><Strands {...cord} strand={strand} /></g>
        {showIf && <path className="if" pathLength={1} d={smooth([{ x: x(hooked - 1), y: y(frames[hooked - 1].grip), grip: 0 }, { x: X, y: y(ifGrip), grip: 0 }]).map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('')} />}
        {frames.map((fr, i) => fr.turn.spotted && (i <= at || done) && <g key={fr.turn.id} className="flag" transform={`translate(${x(i)} ${y(fr.grip) - radius - 12})`}><circle r="11" /><path d="M-5 0l3.5 4L5-4" /></g>)}
        <g className="ride-x" style={{ transform: `translateX(${X}px)` }}><g className="ride-y" style={{ transform: `translateY(${Y}px)` }}><g transform={`scale(${size}) translate(-6 -78)`}><HandsetShape /></g></g></g>
        {showIf && <circle className="if-end" cx={X} cy={y(ifGrip)} r="9" />}
      </svg>}
      {W > 0 && <>
        <span className="axis" style={{ top: y(100) }}>{w.axisHigh}</span><span className="axis low" style={{ top: y(0) }}>{w.axisLow}</span>
        <output className="tip" style={{ left: X + 300 * size + 6, top: Y }}>{Math.round(f.grip)}</output>
        {showIf && <span className="tip ghost" style={{ left: X + 18, top: y(ifGrip) }}>{Math.round(ifGrip)}</span>}
        {first && at === frames.length - 1 && <span className="tip ghost" style={{ left: x(first.length - 1) + (Math.abs(first.length - frames.length) < 2 && Math.abs(first.at(-1)!.grip - f.grip) < 25 ? 300 * size + 70 : 12), top: y(first.at(-1)!.grip) }}><small>{w.firstTry}</small>{Math.round(first.at(-1)!.grip)}</span>}
      </>}
    </div>
  );
}

function Quoted({ text, quote }: { text: string; quote?: string }) {
  const i = quote ? text.indexOf(quote) : -1;
  return i < 0 || !quote ? <>{text}</> : <>{text.slice(0, i)}<mark>{quote}</mark>{text.slice(i + quote.length)}</>;
}

/** The line and reply at this step, the tricks used and the change in grip. */
export function Exchange({ lang, frames, at, moments, title, children }: { lang: Lang; frames: Frame[]; at: number; moments: Moment[]; title?: string; children?: ReactNode }) {
  const { line, reply } = exchangeAt(frames, at), f = frames[at], before = reply && line ? frames.findIndex((x) => x.turn.id === line.id) : at;
  const by = (d: number) => `${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(Math.round(d))}`;
  return (
    <div className="exchange">
      {title && <h2>{title}</h2>}
      {line && <p className="theirs"><Quoted text={line.text} quote={title ? moments.find((m) => m.turnId === line.id)?.quote : undefined} /> {children}</p>}
      {reply && <p className="mine"><span>{WORDS[lang].you}</span> {reply.text}</p>}
      <ul className="causes">
        {!!line?.tactics?.length && <li>{line.tactics.map((t) => TACTICS[t].name[lang]).join(' + ')} <b>{by(frames[before].delta)}</b></li>}
        {reply?.move && <li className="you">{MOVE[reply.move][lang]} <b>{by(f.delta)}</b></li>}
      </ul>
    </div>
  );
}

/** Plays through the call and stops at the hooked moment. */
export function useReplay(frames: Frame[], hooked: number, speak?: (turn: Turn) => Promise<void>) {
  const stop = hooked >= 0 ? hooked : frames.length - 1;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [at, setAt] = useState(calm ? stop : 0), [playing, setPlaying] = useState(!calm && frames.length > 1), [done, setDone] = useState(calm || frames.length < 2);
  const pace = Math.max(800, Math.min(2200, 20000 / frames.length));
  useEffect(() => {
    if (!playing) return;
    let left = false, t: ReturnType<typeof setTimeout>;
    const step = () => {
      const next = Math.min(frames.length - 1, at + 1);
      setAt(next);
      if (next === stop || next === frames.length - 1) { setPlaying(false); setDone(true); }
    };
    // With sound, a caller line stays up until it has been heard.
    const turn = frames[at].turn;
    if (speak && turn.speaker === 'scammer') void speak(turn).then(() => { if (!left) t = setTimeout(step, 350); });
    else t = setTimeout(step, pace);
    return () => { left = true; clearTimeout(t); };
  }, [playing, at, frames.length, stop, pace]);
  return {
    at, playing, done,
    go(i: number) { setPlaying(false); setDone(true); setAt(i); },
    toggle() { if (!playing && at >= frames.length - 1) setAt(0); setPlaying((p) => !p); },
  };
}

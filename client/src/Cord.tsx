import { useEffect, useMemo, useRef } from 'react';
import { wind, type Spot } from './coil.js';

/** The strands of one cord, back to front. */
export function Strands({ back, front, strand, color = '#1B1A17' }: { back: string; front: string; strand: number; color?: string }) {
  const edge = `color-mix(in oklab, ${color} 45%, #000)`;
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={back} style={{ stroke: edge }} strokeWidth={strand * 0.8} />
      <path d={front} style={{ stroke: edge }} strokeWidth={strand} />
      <path d={front} style={{ stroke: color }} strokeWidth={strand * 0.76} />
      <path d={front} stroke="#fff" strokeOpacity=".34" strokeWidth={strand * 0.18} transform={`translate(${-strand * 0.16} ${-strand * 0.06})`} />
    </g>
  );
}

/** A telephone cord that winds tighter and redder as the caller's grip rises. */
export function Cord({ grip, ink = '#1B1A17', tight = '#C8201A', weight = 13, busy = false }: { grip: number; ink?: string; tight?: string; weight?: number; busy?: boolean }) {
  const box = useRef<SVGSVGElement>(null);
  const target = useRef({ grip, busy });
  target.current = { grip, busy };
  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, now = target.current.grip, phase = 0, lastKey = '';
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const svg = box.current;
      if (!svg) return;
      now += (target.current.grip - now) * (still ? 1 : 0.06);
      if (target.current.busy && !still) phase += 0.07;
      const W = svg.clientWidth || 800, H = svg.clientHeight || 160;
      const key = `${now.toFixed(1)}|${phase.toFixed(2)}|${W}|${H}`;
      if (key === lastKey) return;
      lastKey = key;
      const slack = 1 - now / 100, line: Spot[] = [];
      for (let i = 0; i <= 60; i++) { const t = i / 60; line.push({ x: t * (W + 80) - 40, y: H / 2 + Math.sin(t * 7 + phase) * H * 0.1 * slack + Math.sin(t * 23 - phase * 2) * (phase ? H * 0.018 : 0), grip: now }); }
      const { back, front } = wind(line, H * 0.33, weight);
      const heat = Math.round(Math.min(1, Math.max(0, (now - 25) / 50)) * 100);
      const color = `color-mix(in oklab, ${tight} ${heat}%, ${ink})`, edge = `color-mix(in oklab, ${color} 45%, #000)`;
      const [a, b, c, d] = svg.querySelectorAll('path');
      a.setAttribute('d', back); for (const p of [b, c, d]) p.setAttribute('d', front);
      a.style.stroke = edge; b.style.stroke = edge; c.style.stroke = color;
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [ink, tight, weight]);
  return <svg ref={box} className="cord" aria-hidden="true"><Strands back="" front="" strand={weight} /></svg>;
}

export function HandsetShape() {
  return (
    <g>
      <path d="M14 70C10 18 290 18 286 70l-4 30c-1 8-8 12-16 12h-42c-9 0-15-6-16-14l-2-18c-20-7-92-7-112 0l-2 18c-1 8-7 14-16 14H34c-8 0-15-4-16-12z" fill="#1B1A17" />
      <path d="M40 50C80 30 220 30 260 50" fill="none" stroke="#fff" strokeOpacity=".3" strokeWidth="6" strokeLinecap="round" />
      <g fill="#F7C600">{[44, 56, 68, 232, 244, 256].map((x) => <circle key={x} cx={x} cy="96" r="3.2" />)}</g>
    </g>
  );
}

/** Off the hook, still swinging: somebody has just walked away from this call. */
export function HangingPhone() {
  const cord = useMemo(() => {
    const line: Spot[] = [];
    for (let i = 0; i <= 60; i++) { const t = i / 60; line.push({ x: 110 + Math.sin(t * 7) * 8 * (1 - t), y: -330 + t * 630, grip: 78 - t * 60 }); }
    return wind(line, 25, 11, 26);
  }, []);
  return (
    <svg className="hanging" viewBox="0 0 220 610" aria-hidden="true">
      <g className="swing"><Strands {...cord} strand={11} color="#C8201A" /><g transform="translate(172 290) rotate(90)"><HandsetShape /></g></g>
    </svg>
  );
}

const BELTS = { white: '#FFFFFF', yellow: '#F7C600', green: '#1E8A4C', black: '#1B1A17' };
export function BeltPicture({ kind }: { kind: keyof typeof BELTS }) {
  const c = BELTS[kind];
  return (
    <svg className="belt" viewBox="0 0 320 130" aria-hidden="true" stroke="#1B1A17" strokeWidth="3" strokeLinejoin="round">
      <path d="M2 26h316v32H2z" fill={c} /><path d="M150 52l-58 62 28 12 52-62z" fill={c} /><path d="M168 52l52 66 28-12-50-60z" fill={c} />
      <path d="M134 18l54 6-4 44-52-6z" fill={c} /><path d="M206 108l24-11M99 105l27 12" stroke={kind === 'black' ? '#F7C600' : '#1B1A17'} strokeWidth="5" />
    </svg>
  );
}

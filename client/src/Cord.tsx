import { useEffect, useRef } from 'react';

/** The signature: a telephone cord that winds tighter and redder as the caller's grip rises. */
export function Cord({ grip, ink = '#1B1A17', tight = '#C8201A', weight = 13, busy = false }: { grip: number; ink?: string; tight?: string; weight?: number; busy?: boolean }) {
  const path = useRef<SVGPathElement>(null), shade = useRef<SVGPathElement>(null), box = useRef<SVGSVGElement>(null);
  const target = useRef({ grip, busy });
  target.current = { grip, busy };
  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, now = target.current.grip, phase = 0, lastKey = '';
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const svg = box.current;
      if (!svg || !path.current || !shade.current) return;
      now += (target.current.grip - now) * (still ? 1 : 0.06);
      if (target.current.busy && !still) phase += 0.05;
      const W = svg.clientWidth || 800, H = svg.clientHeight || 160;
      const key = `${now.toFixed(1)}|${phase.toFixed(2)}|${W}|${H}`;
      if (key === lastKey) return;
      lastKey = key;
      const g = now / 100, loops = Math.max(3, Math.round((W / 95) * (0.7 + g * 1.7))), steps = loops * 26;
      const amp = H * (0.2 + 0.19 * g), back = (W / loops) * 0.95;
      let d = '';
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, a = t * loops * Math.PI * 2;
        const ease = Math.min(1, Math.min(t, 1 - t) * 9);
        const x = t * (W + 80) - 40 + Math.sin(a) * back * ease;
        const y = H / 2 - Math.cos(a) * amp * ease + Math.sin(t * 7 + phase) * 7 * (1 - g) + (target.current.busy && !still ? Math.sin(a / 3 + phase * 5) * 2.5 : 0);
        d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      path.current.setAttribute('d', d); shade.current.setAttribute('d', d);
      path.current.style.stroke = `color-mix(in oklab, ${tight} ${Math.round(Math.min(1, Math.max(0, (now - 25) / 50)) * 100)}%, ${ink})`;
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [ink, tight]);
  return (
    <svg ref={box} className="cord" aria-hidden="true">
      <path ref={path} fill="none" strokeWidth={weight} strokeLinejoin="round" strokeLinecap="round" />
      <path ref={shade} fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth={weight / 4} transform="translate(-2 -3)" />
    </svg>
  );
}

export function Handset() {
  return (
    <svg className="handset" viewBox="0 0 300 120" aria-hidden="true">
      <path d="M14 70C10 18 290 18 286 70l-4 30c-1 8-8 12-16 12h-42c-9 0-15-6-16-14l-2-18c-20-7-92-7-112 0l-2 18c-1 8-7 14-16 14H34c-8 0-15-4-16-12z" fill="#1B1A17" />
      <path d="M40 50C80 30 220 30 260 50" fill="none" stroke="#fff" strokeOpacity=".3" strokeWidth="6" strokeLinecap="round" />
      <g fill="#F7C600">{[44, 56, 68, 232, 244, 256].map((x) => <circle key={x} cx={x} cy="96" r="3.2" />)}</g>
    </svg>
  );
}

const BELTS = { white: '#FFFFFF', yellow: '#F7C600', green: '#1E8A4C', black: '#1B1A17' };
export function BeltPicture({ kind }: { kind: keyof typeof BELTS }) {
  const c = BELTS[kind];
  return (
    <svg className="belt" viewBox="0 0 320 130" aria-hidden="true" stroke="#1B1A17" strokeWidth="3" strokeLinejoin="round">
      <path d="M0 26h320v32H0z" fill={c} /><path d="M150 52l-58 62 28 12 52-62z" fill={c} /><path d="M168 52l52 66 28-12-50-60z" fill={c} />
      <path d="M134 18l54 6-4 44-52-6z" fill={c} /><path d="M206 108l24-11M99 105l27 12" stroke={kind === 'black' ? '#F7C600' : '#1B1A17'} strokeWidth="5" />
    </svg>
  );
}

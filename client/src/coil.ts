export interface Spot { x: number; y: number; grip: number }

/**
 * Winds a telephone cord around a line. Grip sets the winding: loose and stretched at 0, packed tight at 100.
 * The strands behind and in front are returned apart so the front ones can cover the back ones.
 */
export function wind(line: Spot[], radius: number, strand: number, endTaper = 40): { back: string; front: string } {
  const out = { back: '', front: '' };
  if (line.length < 2) return out;
  let total = 0;
  const lengths = line.slice(1).map((p, i) => { const d = Math.hypot(p.x - line[i].x, p.y - line[i].y); total += d; return d; });
  let phase = 0, gone = 0, side: 'back' | 'front' | null = null, last = '';
  const step = Math.max(1, strand / 6);
  for (let i = 0; i < lengths.length; i++) {
    const a = line[i], b = line[i + 1], len = lengths[i];
    if (!len) continue;
    const tx = (b.x - a.x) / len, ty = (b.y - a.y) / len;
    for (let s = 0; s < len; s += step) {
      const k = s / len, g = Math.max(0, Math.min(1, (a.grip + (b.grip - a.grip) * k) / 100));
      const pitch = strand * (3.3 - 2.1 * g), at = gone + s;
      const ease = Math.sin(Math.min(1, Math.min(at, total - at) / endTaper) * Math.PI / 2);
      phase += (step / pitch) * Math.PI * 2;
      const n = -Math.cos(phase) * radius * (0.72 + 0.28 * g) * ease, along = Math.sin(phase) * pitch * 0.3 * ease;
      const here = `${(a.x + tx * (s + along) - ty * n).toFixed(1)} ${(a.y + ty * (s + along) + tx * n).toFixed(1)}`;
      const now = Math.sin(phase) >= 0 ? 'front' : 'back';
      if (now !== side) { out[now] += `M${last || here}`; side = now; }
      out[now] += `L${here}`;
      last = here;
    }
    gone += len;
  }
  return out;
}

/** Eases between steps so the cord bends instead of kinking. */
export function smooth(points: Spot[], per = 16): Spot[] {
  return points.flatMap((p, i) => {
    const q = points[i + 1];
    if (!q) return [p];
    return Array.from({ length: per }, (_, k) => { const t = k / per, e = t * t * (3 - 2 * t); return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * e, grip: p.grip + (q.grip - p.grip) * e }; });
  });
}

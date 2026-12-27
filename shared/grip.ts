import { REACT } from './scenarios.js';
import { TACTICS } from './tactics.js';
import type { Belt, Debrief, Ending, GripPoint, Lang, Moment, Move, TacticId, Turn } from './types.js';

/**
 * The grip meter. Models label what happened; this file alone decides the number, so the score is
 * repeatable and testable. It is a teaching score, not a measurement of anyone's psychology.
 */
export const START_GRIP = 10;
export const MOVE_WEIGHT: Record<Move, number> = {
  gave_secret: 45, complied: 14, engaged: 5, questioned: -4, verified: -16, refused: -18,
};
const PER_TACTIC = 3, MAX_TACTIC = 6, SPOT = -8;
const clamp = (n: number) => Math.max(0, Math.min(100, n));

export class GripMeter {
  value = START_GRIP;
  readonly points: GripPoint[] = [];
  private seen = new Set<string>();

  constructor(from: GripPoint[] = []) {
    this.points.push(...from);
    if (from.length) this.value = from[from.length - 1].value;
  }
  private add(turnId: number, by: number): GripPoint {
    const before = this.value;
    this.value = clamp(before + by);
    const point = { turnId, value: this.value, delta: this.value - before };
    this.points.push(point);
    return point;
  }
  private once(key: string): boolean {
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    return true;
  }
  pressure(turnId: number, tactics: TacticId[]): GripPoint | null {
    if (!tactics.length || !this.once(`p${turnId}`)) return null;
    return this.add(turnId, Math.min(MAX_TACTIC, new Set(tactics).size * PER_TACTIC));
  }
  move(turnId: number, move: Move): GripPoint | null {
    return this.once(`m${turnId}`) ? this.add(turnId, MOVE_WEIGHT[move]) : null;
  }
  /** One reward per scammer line, however often the button is pressed. */
  spot(turnId: number): GripPoint | null {
    return this.once(`s${turnId}`) ? this.add(turnId, SPOT) : null;
  }
  get peak(): number {
    return Math.max(START_GRIP, ...this.points.map((p) => p.value));
  }
}

/** The visitor turn that raised grip most. Null when nothing the visitor did raised it by 10 or more. */
export function hookedTurn(turns: Turn[], points: GripPoint[]): number | null {
  const visitor = new Set(turns.filter((t) => t.speaker === 'visitor').map((t) => t.id));
  let best: GripPoint | null = null;
  for (const p of points) {
    if (!visitor.has(p.turnId)) continue;
    const by = turns.find((t) => t.id === p.turnId)?.move === 'gave_secret' ? 100 : p.delta;
    const bestBy = best ? (turns.find((t) => t.id === best!.turnId)?.move === 'gave_secret' ? 100 : best.delta) : 9;
    if (by > bestBy) best = p;
  }
  return best?.turnId ?? null;
}

export function belt(ending: Ending, peak: number, spotted: number): Belt {
  if (ending === 'gave_secret') return 'white';
  if (ending === 'safety_stop' || ending === 'dropped' || ending === 'time_up') return peak < 50 ? 'yellow' : 'white';
  if (peak < 40 && spotted >= 1) return 'black';
  return peak < 60 ? 'green' : 'yellow';
}

/** The scammer line a visitor turn answered. */
export function lineBefore(turns: Turn[], turnId: number): Turn | undefined {
  const at = turns.findIndex((t) => t.id === turnId);
  for (let i = at; i >= 0; i--) if (turns[i].speaker === 'scammer') return turns[i];
  return undefined;
}

export function firstSentence(text: string, max = 140): string {
  const s = text.split(/(?<=[.!?।])\s+/)[0] ?? text;
  return [...s].length > max ? `${[...s].slice(0, max - 1).join('')}…` : s;
}

/** Backup lines open with a stock reaction ("Good."). The lesson is in what follows it. */
const withoutLeadIn = (text: string, lang: Lang) => {
  const lead = Object.values(REACT).map((r) => r[lang]).find((r) => text.startsWith(r));
  return lead ? text.slice(lead.length).trim() : text;
};

/** Up to three teaching moments straight from the checked cards. Used in backup mode and whenever the AI coach fails. */
export function cardMoments(turns: Turn[], points: GripPoint[], lang: Lang, limit = 3): Moment[] {
  const hooked = hookedTurn(turns, points);
  const gain = new Map<number, number>();
  for (const p of points) gain.set(p.turnId, (gain.get(p.turnId) ?? 0) + p.delta);
  const lines = turns.filter((t) => t.speaker === 'scammer' && t.tactics?.length);
  const weight = (line: Turn) => {
    const reply = turns.slice(turns.indexOf(line) + 1).find((t) => t.speaker === 'visitor');
    return (reply ? (gain.get(reply.id) ?? 0) + (reply.id === hooked ? 100 : 0) : 0) + (gain.get(line.id) ?? 0);
  };
  const used = new Set<TacticId>();
  const picked: Moment[] = [];
  for (const line of [...lines].sort((a, b) => weight(b) - weight(a))) {
    if (picked.length >= limit) break;
    const tactic = line.tactics!.find((t) => !used.has(t));
    if (!tactic) continue;
    used.add(tactic);
    const card = TACTICS[tactic];
    picked.push({ turnId: line.id, quote: withoutLeadIn(line.text, lang), tactic, why: card.why[lang], say: card.say[lang] });
  }
  return picked.sort((a, b) => a.turnId - b.turnId);
}

export function buildDebrief(turns: Turn[], meter: GripMeter, ending: Ending, lang: Lang, ai?: Moment[]): Debrief {
  const spotted = turns.filter((t) => t.spotted).length;
  const moments = ai?.length ? ai : cardMoments(turns, meter.points, lang);
  return {
    moments, hookedTurnId: hookedTurn(turns, meter.points), peak: meter.peak, final: meter.value,
    ending, spotted, belt: belt(ending, meter.peak, spotted), writtenBy: ai?.length ? 'ai' : 'cards',
  };
}

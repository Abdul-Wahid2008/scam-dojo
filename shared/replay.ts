import { lineBefore, MOVE_WEIGHT, START_GRIP } from './grip.js';
import type { GripPoint, Turn } from './types.js';

/** One step of the replay: a turn, and where the grip stood once it was over. */
export interface Frame { turn: Turn; grip: number; delta: number }
const clamp = (n: number) => Math.max(0, Math.min(100, n));

/**
 * Lines the score up with the conversation. Labels can arrive out of order in a live call, so changes
 * are added up in the order things were said, not the order they were scored.
 */
export function buildFrames(turns: Turn[], points: GripPoint[]): Frame[] {
  const change = new Map<number, number>();
  for (const p of points) change.set(p.turnId, (change.get(p.turnId) ?? 0) + p.delta);
  let grip = START_GRIP;
  return turns.map((turn) => {
    const before = grip;
    grip = clamp(before + (change.get(turn.id) ?? 0));
    return { turn, grip, delta: grip - before };
  });
}

/** The same fixed rules, one step only: where the grip would have gone had this reply been a refusal. */
export function ifRefused(frames: Frame[], at: number): number {
  return clamp((frames[at - 1]?.grip ?? START_GRIP) + MOVE_WEIGHT.refused);
}

/** The first step where two tries differ. Equal to the shorter length when one is the start of the other. */
export function forkAt(a: Frame[], b: Frame[]): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i].turn.speaker !== b[i].turn.speaker || a[i].turn.text !== b[i].turn.text) return i;
  return n;
}

/** What to show for a step: the caller's line, and the reply once it has been given. */
export function exchangeAt(frames: Frame[], at: number): { line?: Turn; reply?: Turn } {
  const turn = frames[at]?.turn;
  if (!turn) return {};
  return turn.speaker === 'scammer' ? { line: turn } : { line: lineBefore(frames.map((f) => f.turn), turn.id), reply: turn };
}

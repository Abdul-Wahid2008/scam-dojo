import type { Debrief, GripPoint, Lang, ScenarioId, Turn } from '../../shared/types.js';

/** What the crowd window shows. Sent between two windows of one browser, so it works with no network. */
export interface CrowdState {
  phase: 'idle' | 'ringing' | 'call' | 'debrief';
  lang: Lang; scenario: ScenarioId; grip: number; turns: Turn[]; talking: boolean; debrief: Debrief | null;
  /** The crowd follows the visitor's replay step by step. */
  replay: { points: GripPoint[]; at: number; done: boolean; title?: string; first: Tried | null } | null;
}
/** An earlier try at the same call. */
export interface Tried { turns: Turn[]; points: GripPoint[] }
export const IDLE: CrowdState = { phase: 'idle', lang: 'en', scenario: 'arrest', grip: 0, turns: [], talking: false, debrief: null, replay: null };
const NAME = 'scam-dojo-crowd';
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(NAME);
let latest: CrowdState = IDLE;
export function shareWithCrowd(s: CrowdState) { latest = s; channel?.postMessage(s); }
export function answerCrowd() { channel?.addEventListener('message', (e) => { if (e.data === 'hello') channel.postMessage(latest); }); }
export function watchCrowd(on: (s: CrowdState) => void): () => void {
  const f = (e: MessageEvent) => { if (e.data !== 'hello') on(e.data as CrowdState); };
  channel?.addEventListener('message', f);
  channel?.postMessage('hello');
  return () => channel?.removeEventListener('message', f);
}

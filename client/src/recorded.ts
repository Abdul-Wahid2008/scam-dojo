import type { Debrief, GripPoint, Lang, ScenarioId, Turn } from '../../shared/types.js';

/** A real AI call saved with scripts/record-call.ts. Each caller line has its own sound file. */
export interface RecordedCall { date: string; lang: Lang; scenario: ScenarioId; turns: Turn[]; points: GripPoint[]; debrief: Debrief }
const FOLDER = 'real-call';

export async function loadRecorded(): Promise<RecordedCall | null> {
  try {
    const r = await fetch(`${FOLDER}/call.json`);
    return r.ok ? await r.json() as RecordedCall : null;
  } catch { return null; }
}
let playing: HTMLAudioElement | null = null;
export function hushRecorded() { playing?.pause(); playing = null; }
/** Plays one caller line. Resolves when it ends or cannot be played. */
export function playRecorded(turnId: number): Promise<void> {
  hushRecorded();
  const a = new Audio(`${FOLDER}/${turnId}.mp3`);
  playing = a;
  return new Promise((done) => { a.onended = a.onerror = a.onpause = () => done(); a.play().catch(() => done()); });
}

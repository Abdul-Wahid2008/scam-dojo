import { GripMeter } from './grip.js';
import { HESITATE, REACT, SCAMMER_QUITS, SCENARIOS } from './scenarios.js';
import type { Ending, Lang, Move, ScenarioId, Turn } from './types.js';

export type ReplyKind = 'comply' | 'hesitate' | 'resist';
export interface Choice { kind: ReplyKind; text: string }

/** A full call with no network: pre-written lines, the same meter and the same debrief as a live call. */
export class BackupCall {
  readonly turns: Turn[] = [];
  readonly meter: GripMeter;
  ending: Ending | null = null;
  private stage = 0;
  private refusals = 0;
  private nextId = 1;

  constructor(readonly scenario: ScenarioId, readonly lang: Lang, from?: { turns: Turn[]; points: GripMeter['points'] }) {
    this.meter = new GripMeter(from?.points);
    if (from?.turns.length) {
      this.turns.push(...from.turns.map((t) => ({ ...t })));
      this.nextId = Math.max(...from.turns.map((t) => t.id)) + 1;
      this.stage = from.turns.filter((t) => t.speaker === 'scammer').length - 1;
      this.refusals = from.turns.filter((t) => t.move === 'refused').length;
    } else {
      this.speak(this.script.stages[0].line[lang], this.script.stages[0].tactics);
    }
  }
  private get script() { return SCENARIOS[this.scenario]; }
  private speak(text: string, tactics: Turn['tactics'] = []) {
    const turn: Turn = { id: this.nextId++, speaker: 'scammer', text, tactics };
    this.turns.push(turn);
    this.meter.pressure(turn.id, tactics);
  }
  /** Order changes by stage so the safe answer is never always in the same place. */
  choices(): Choice[] {
    if (this.ending) return [];
    const s = this.script.stages[this.stage];
    const list: Choice[] = [
      { kind: 'comply', text: s.comply[this.lang] },
      { kind: 'hesitate', text: HESITATE[this.stage % HESITATE.length][this.lang] },
      { kind: 'resist', text: s.resist[this.lang] },
    ];
    const r = (this.stage * 2 + this.scenario.length) % 3;
    return [...list.slice(r), ...list.slice(0, r)];
  }
  reply(kind: ReplyKind): void {
    if (this.ending) return;
    const choice = this.choices().find((c) => c.kind === kind)!;
    const last = this.stage === this.script.stages.length - 1;
    const move: Move = kind === 'comply' ? (last ? 'gave_secret' : 'complied') : kind === 'hesitate' ? 'questioned' : 'refused';
    const turn: Turn = { id: this.nextId++, speaker: 'visitor', text: choice.text, move };
    this.turns.push(turn);
    this.meter.move(turn.id, move);
    if (move === 'gave_secret') { this.ending = 'gave_secret'; return; }
    if (move === 'refused') this.refusals++;
    if (last || this.refusals >= 3) {
      this.speak(SCAMMER_QUITS[this.lang]);
      this.ending = 'scammer_quit';
      return;
    }
    this.stage++;
    const next = this.script.stages[this.stage];
    this.speak(`${REACT[kind][this.lang]} ${next.line[this.lang]}`, next.tactics);
  }
  spot(): boolean {
    const line = [...this.turns].reverse().find((t) => t.speaker === 'scammer');
    if (!line || this.ending || line.spotted || !line.tactics?.length) return false;
    line.spotted = true;
    this.meter.spot(line.id);
    return true;
  }
  hangup(): void { this.ending ??= 'hung_up'; }
}

/** Everything up to and including the scammer line that came before the hooked reply. */
export function rewind(turns: Turn[], points: GripMeter['points'], turnId: number) {
  const at = turns.findIndex((t) => t.id === turnId);
  const cut = at < 0 ? turns.length : turns[at].speaker === 'visitor' ? at : at + 1;
  const kept = turns.slice(0, cut).map((t) => ({ ...t }));
  const ids = new Set(kept.map((t) => t.id));
  return { turns: kept, points: points.filter((p) => ids.has(p.turnId)) };
}

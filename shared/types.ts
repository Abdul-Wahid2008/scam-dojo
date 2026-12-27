export type Lang = 'en' | 'hi' | 'te';
export const LANGS: Lang[] = ['en', 'hi', 'te'];
export type L10n = Record<Lang, string>;

export const TACTIC_IDS = [
  'authority', 'fear', 'urgency', 'isolation', 'fake_proof',
  'helper', 'small_yes', 'block_checks', 'emotion', 'the_ask',
] as const;
export type TacticId = (typeof TACTIC_IDS)[number];

/** What the visitor did in one turn. Labelled by the director (live) or known in advance (backup). */
export const MOVES = ['gave_secret', 'complied', 'engaged', 'questioned', 'verified', 'refused'] as const;
export type Move = (typeof MOVES)[number];

export type ScenarioId = 'arrest' | 'bank' | 'family';
export type Speaker = 'scammer' | 'visitor';

export interface Turn {
  id: number;
  speaker: Speaker;
  text: string;
  tactics?: TacticId[];
  move?: Move;
  /** Visitor pressed "Spot it" while this scammer line was the latest one. */
  spotted?: boolean;
}

export type Ending = 'hung_up' | 'gave_secret' | 'scammer_quit' | 'time_up' | 'safety_stop' | 'dropped';

export interface GripPoint { turnId: number; value: number; delta: number }

export interface Moment {
  turnId: number;
  quote: string;
  tactic: TacticId;
  why: string;
  say: string;
}

export interface Debrief {
  moments: Moment[];
  hookedTurnId: number | null;
  peak: number;
  final: number;
  ending: Ending;
  belt: Belt;
  spotted: number;
  /** Who wrote the explanations: the AI coach or the checked card text. */
  writtenBy: 'ai' | 'cards';
}
export type Belt = 'white' | 'yellow' | 'green' | 'black';

// ---- Wire protocol (browser <-> our server). Audio travels as binary frames.
export type ClientMsg =
  | { t: 'start'; pin?: string; lang: Lang; scenario: ScenarioId; mode: 'hold' | 'open'; adult: true; consent: true; retry?: { callId: string; turnId: number } }
  | { t: 'talk'; on: boolean }
  | { t: 'text'; text: string }
  | { t: 'spot' }
  | { t: 'hangup' };

export type ServerMsg =
  | { t: 'ready'; callId: string; maxSeconds: number; history: Turn[]; grip: number }
  | { t: 'turn'; turn: Turn; final: boolean }
  | { t: 'grip'; point: GripPoint }
  | { t: 'flush' }
  | { t: 'notice'; code: 'hidden_number' | 'reconnecting' | 'reconnected' }
  | { t: 'ended'; ending: Ending }
  | { t: 'debrief'; debrief: Debrief; turns: Turn[]; grip: GripPoint[] }
  | { t: 'error'; code: ErrorCode };
export type ErrorCode = 'no_key' | 'busy' | 'bad_pin' | 'daily_cap' | 'ai_unreachable' | 'no_credit' | 'no_access' | 'bad_request' | 'retry_expired';

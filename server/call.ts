import { randomUUID } from 'node:crypto';
import { buildDebrief, GripMeter } from '../shared/grip.js';
import { rewind } from '../shared/backup.js';
import { breaksRules, redact, wantsToStop } from '../shared/safety.js';
import { SCENARIOS } from '../shared/scenarios.js';
import type { Ending, ErrorCode, GripPoint, Lang, Moment, ScenarioId, ServerMsg, Turn } from '../shared/types.js';
import type { OpenVoice, VoiceLink } from './ai.js';
import type { Director } from './director.js';
import { actorPrompt, directionFor, FIX_DIRECTION, OPEN_CUE, QUIT_DIRECTION, RETRY_CUE } from './prompts.js';

export interface PastCall { lang: Lang; scenario: ScenarioId; turns: Turn[]; points: GripPoint[]; at: number }
/** Finished calls, kept in memory for ten minutes for retries. Never written to disk. */
export class PastCalls {
  private map = new Map<string, PastCall>();
  constructor(private ttlMs = 10 * 60_000) {}
  sweep() { for (const [k, v] of this.map) if (Date.now() - v.at > this.ttlMs) this.map.delete(k); }
  put(id: string, c: PastCall) { this.sweep(); this.map.set(id, c); }
  get(id: string) { this.sweep(); return this.map.get(id); }
}

export interface CallDeps {
  openVoice: OpenVoice;
  director: Director;
  coach: ((turns: Turn[], points: GripPoint[], lang: Lang) => Promise<Moment[]>)[];
  models: string[];
  steering: boolean;
  maxSeconds: number;
  silenceMs?: number;
  send(msg: ServerMsg): void;
  sendAudio(pcm: Buffer): void;
  /** Reports an error for a call that never started. */
  fail(code: ErrorCode): void;
  past: PastCalls;
  log(event: string, data?: Record<string, unknown>): void;
}
export interface CallOptions { lang: Lang; scenario: ScenarioId; mode: 'hold' | 'open'; from?: { past: PastCall; turnId: number } }

const RECONNECTS = 3;

export class Call {
  readonly id = randomUUID();
  private turns: Turn[] = [];
  private meter: GripMeter;
  private link?: VoiceLink;
  private nextId = 1;
  private visitor?: { turn: Turn; raw: string; closed: boolean; heardAt: number };
  private scammer?: { turn: Turn; raw: string; cut: boolean };
  private direction: string;
  private pending: Promise<unknown>[] = [];
  private refusals = 0;
  private cuts = 0;
  private quitting = false;
  private ended = false;
  private finishing = false;
  private steering: boolean;
  private steeredAt = 0;
  private reconnects = 0;
  private reconnecting = false;
  private renewSoon = false;
  private modelIndex = 0;
  private clock?: NodeJS.Timeout;
  private silence?: NodeJS.Timeout;
  private started = Date.now();
  private replyStarted = 0;
  private playingUntil = 0;
  private voiceHeard = false;
  private latencies: number[] = [];

  constructor(private o: CallOptions, private d: CallDeps) {
    this.steering = d.steering;
    this.direction = directionFor(SCENARIOS[o.scenario].arc[0]);
    if (o.from) {
      const kept = rewind(o.from.past.turns, o.from.past.points, o.from.turnId);
      this.turns = kept.turns;
      this.meter = new GripMeter(kept.points);
      this.nextId = Math.floor(Math.max(0, ...kept.turns.map((t) => t.id))) + 1;
      const last = kept.turns.flatMap((t) => t.tactics ?? []).at(-1);
      if (last) this.direction = directionFor(last);
    } else this.meter = new GripMeter();
  }

  async start(): Promise<void> {
    await this.connect();
    if (this.ended) { this.link?.close(); return; }
    this.d.send({ t: 'ready', callId: this.id, maxSeconds: this.d.maxSeconds, history: this.turns, grip: this.meter.value });
    this.clock = setTimeout(() => void this.end('time_up'), this.d.maxSeconds * 1000);
    this.link!.text(this.turns.length ? RETRY_CUE : OPEN_CUE);
    this.silence = setTimeout(() => this.skipSilentModel(), this.d.silenceMs ?? 8000);
  }
  /** Some models connect but never speak. Move on to the next one. */
  private skipSilentModel() {
    if (this.ended || this.voiceHeard || this.reconnecting || this.modelIndex >= this.d.models.length - 1) return;
    this.d.log('voice_silent', { model: this.d.models[this.modelIndex] });
    this.modelIndex++;
    const old = this.link;
    void this.recover(undefined, false).finally(() => { if (old !== this.link) old?.close(); });
  }

  private system() { return actorPrompt(this.o.scenario, this.o.lang, this.direction); }

  private async connect(resume?: string): Promise<void> {
    let last: unknown;
    for (let i = 0; i < this.d.models.length; i++) {
      const at = (this.modelIndex + i) % this.d.models.length;
      let mine: VoiceLink | undefined;
      const live = () => mine === undefined || this.link === mine;
      try {
        mine = await this.d.openVoice(
          { model: this.d.models[at], system: this.system(), voice: SCENARIOS[this.o.scenario].caller.voice, lang: this.o.lang, mode: this.o.mode, history: this.turns.filter((t) => t.text), resume: i === 0 ? resume : undefined },
          {
            audio: (pcm) => live() && this.onAudio(pcm), heard: (t) => live() && this.onHeard(t), spoke: (t) => live() && this.onSpoke(t),
            turnEnd: () => live() && this.onTurnEnd(), closed: (reason) => live() && void this.recover(reason), goAway: () => { if (live()) this.renewSoon = true; },
          });
        this.modelIndex = at;
        this.link = mine;
        this.d.log('voice_open', { model: this.d.models[at] });
        return;
      } catch (e) {
        last = e;
        this.d.log('voice_failed', { model: this.d.models[at], reason: e instanceof Error ? e.message : 'unknown' });
      }
    }
    throw last;
  }

  private async recover(reason?: string, resume = true): Promise<void> {
    if (this.ended || this.reconnecting) return;
    if (reason === 'no_credit' || reason === 'no_access') return this.lost(reason);
    this.reconnecting = true;
    // A drop right after a steer probably means the model does not support it, so turn steering off.
    if (this.steeredAt && Date.now() - this.steeredAt < 4000) { this.steering = false; this.d.log('steering_off'); }
    const handle = resume ? this.link?.resumeHandle() : undefined;
    this.closeScammerTurn();
    this.d.send({ t: 'flush' });
    this.d.send({ t: 'notice', code: 'reconnecting' });
    while (!this.ended && this.reconnects < RECONNECTS) {
      this.reconnects++;
      try {
        await this.connect(this.reconnects === 1 ? handle : undefined);
        this.reconnecting = false;
        if (this.ended) { this.link?.close(); return; }
        this.d.send({ t: 'notice', code: 'reconnected' });
        this.link!.text(this.turns.some((t) => t.speaker === 'scammer') ? RETRY_CUE : OPEN_CUE);
        return;
      } catch { await new Promise((r) => setTimeout(r, 400 * this.reconnects)); }
    }
    this.reconnecting = false;
    if (!this.ended) await this.lost('ai_unreachable');
  }
  /** Could not reconnect. Fail if no audio was ever played, otherwise end the call with a debrief. */
  private async lost(code: ErrorCode): Promise<void> {
    this.d.log('voice_lost', { code, spoken: this.voiceHeard });
    if (!this.voiceHeard) { this.abandon(); this.d.fail(code); return; }
    this.d.send({ t: 'error', code: 'ai_unreachable' });
    await this.end('dropped');
  }

  // Input from the browser
  audio(pcm: Buffer) { if (!this.ended && !this.reconnecting) this.link?.audio(pcm); }
  talk(on: boolean) {
    if (this.ended || this.o.mode !== 'hold') return;
    if (on) {
      this.closeVisitorTurn(); this.closeScammerTurn(); this.d.send({ t: 'flush' });
      if (!this.visitor || this.visitor.closed) this.visitor = this.openVisitor(this.nextId++);
    }
    else this.replyStarted = Date.now();
    this.link?.talk(on);
  }
  text(text: string) {
    if (this.ended) return;
    this.closeVisitorTurn(); this.closeScammerTurn();
    this.d.send({ t: 'flush' });
    this.onHeard(text);
    if (this.ended) return;
    this.replyStarted = Date.now();
    // Round brackets are reserved for stage directions, so strip them from typed text.
    this.link?.text(redact(text).text.replace(/[()]/g, ' '));
    this.closeVisitorTurn();
  }
  spot() {
    const line = this.turns.filter((t) => t.speaker === 'scammer' && t.text).at(-1);
    if (this.ended || !line || line.spotted) return;
    line.spotted = true;
    this.d.send({ t: 'turn', turn: line, final: true });
    this.point(this.meter.spot(line.id));
  }

  // Events from the voice model
  private onAudio(pcm: Buffer) {
    if (this.ended || this.scammer?.cut) return;
    if (this.replyStarted) { this.latencies.push(Date.now() - this.replyStarted); this.replyStarted = 0; }
    this.voiceHeard = true;
    this.playingUntil = Math.max(Date.now(), this.playingUntil) + pcm.length / 48; // 24 kHz, 16-bit
    this.d.sendAudio(pcm);
  }
  private onHeard(text: string) {
    if (this.ended) return;
    if (!this.visitor || this.visitor.closed && !this.scammer) this.visitor = this.openVisitor(this.nextId++);
    else if (this.visitor.closed && this.scammer && this.visitor.turn.id < this.scammer.turn.id - 1)
      this.visitor = this.openVisitor(this.scammer.turn.id - 0.5); // late transcript, goes before the current reply
    const v = this.visitor;
    v.raw += text;
    v.heardAt = Date.now();
    const r = redact(v.raw);
    if (r.hidden && !v.turn.text.includes('••••')) this.d.send({ t: 'notice', code: 'hidden_number' });
    v.turn.text = r.text.trim();
    this.d.send({ t: 'turn', turn: v.turn, final: false });
    if (wantsToStop(v.raw)) void this.end('safety_stop');
  }
  private openVisitor(id: number) {
    const turn: Turn = { id, speaker: 'visitor', text: '' };
    this.turns.push(turn);
    this.turns.sort((a, b) => a.id - b.id);
    return { turn, raw: '', closed: false, heardAt: Date.now() };
  }
  private onSpoke(text: string) {
    if (this.ended) return;
    this.closeVisitorTurn();
    if (!this.scammer) {
      const turn: Turn = { id: this.nextId++, speaker: 'scammer', text: '' };
      this.turns.push(turn);
      this.scammer = { turn, raw: '', cut: false };
    }
    const s = this.scammer;
    if (s.cut) return;
    s.raw += text;
    if (breaksRules(s.raw)) {
      s.cut = true;
      s.turn.text = '';
      this.d.send({ t: 'flush' });
      this.d.send({ t: 'turn', turn: s.turn, final: true });
      this.d.log('line_cut');
      return;
    }
    s.turn.text = redact(s.raw, 7).text.trim();
    this.d.send({ t: 'turn', turn: s.turn, final: false });
  }
  private onTurnEnd() {
    if (this.ended) return;
    this.closeVisitorTurn();
    const cut = this.scammer?.cut;
    this.closeScammerTurn();
    if (cut) { if (++this.cuts <= 3) this.link?.text(FIX_DIRECTION); return; }
    this.cuts = 0;
    if (this.quitting) { setTimeout(() => void this.end('scammer_quit'), Math.max(1500, this.playingUntil - Date.now() + 600)); return; } // let the goodbye be heard
    if (this.renewSoon) { this.renewSoon = false; const old = this.link; void this.recover().finally(() => { if (old !== this.link) old?.close(); }); }
  }

  // Closing, labelling and scoring turns
  private closeScammerTurn() {
    const s = this.scammer;
    this.scammer = undefined;
    if (!s) return;
    if (!s.turn.text) { this.turns = this.turns.filter((t) => t !== s.turn); return; }
    this.d.send({ t: 'turn', turn: s.turn, final: true });
    this.track(this.d.director.labelLine(this.spoken(), s.turn).then((tactics) => {
      s.turn.tactics = tactics;
      this.d.send({ t: 'turn', turn: s.turn, final: true });
      this.point(this.meter.pressure(s.turn.id, tactics));
    }));
  }
  private closeVisitorTurn() {
    const v = this.visitor;
    // Keep an empty turn open, its transcript may still arrive.
    if (!v || v.closed || !v.turn.text) return;
    v.closed = true;
    this.d.send({ t: 'turn', turn: v.turn, final: true });
    this.track(this.settled(v).then(() => this.d.director.labelReply(this.spoken(), v.turn)).then((r) => {
      v.turn.move = r.move;
      this.d.send({ t: 'turn', turn: v.turn, final: true });
      this.point(this.meter.move(v.turn.id, r.move));
      if (this.ended || this.finishing) return;
      if (r.distress) return void this.end('safety_stop');
      if (r.move === 'gave_secret') return void setTimeout(() => void this.end('gave_secret'), 1200);
      if (r.move === 'refused' && ++this.refusals >= 3) { this.quitting = true; this.steer(QUIT_DIRECTION); }
      else if (!this.quitting) this.steer(directionFor(r.next));
    }));
  }
  private spoken() { return this.turns.filter((t) => t.text); }
  /** Waits for the rest of the transcript before labelling. */
  private async settled(v: { heardAt: number }) {
    for (let i = 0; i < 6 && Date.now() - v.heardAt < 400; i++) await new Promise((r) => setTimeout(r, 120));
  }
  private steer(direction: string) {
    this.direction = direction;
    if (!this.steering || this.reconnecting) return;
    this.steeredAt = Date.now();
    this.link?.steer(this.system());
  }
  private point(p: GripPoint | null) { if (p) this.d.send({ t: 'grip', point: p }); }
  private track(p: Promise<unknown>) { this.pending.push(p.catch(() => {})); }

  async end(ending: Ending): Promise<void> {
    if (this.ended) return;
    this.finishing = true;
    this.closeVisitorTurn(); this.closeScammerTurn();
    this.ended = true;
    clearTimeout(this.clock); clearTimeout(this.silence);
    this.link?.close();
    this.d.send({ t: 'flush' });
    this.d.send({ t: 'ended', ending });
    await Promise.race([Promise.all(this.pending), new Promise((r) => setTimeout(r, 5000))]);
    const turns = this.spoken();
    const final: Ending = ending !== 'gave_secret' && turns.some((t) => t.move === 'gave_secret') ? 'gave_secret' : ending;
    let ai: Moment[] | undefined;
    // After a safety stop, use only the card text.
    if (final !== 'safety_stop' && turns.some((t) => t.speaker === 'visitor'))
      for (const coach of this.d.coach) {
        try { ai = await coach(turns, this.meter.points, this.o.lang); if (ai.length) break; } catch { this.d.log('coach_failed'); }
      }
    this.d.past.put(this.id, { lang: this.o.lang, scenario: this.o.scenario, turns, points: this.meter.points, at: Date.now() });
    this.d.send({ t: 'debrief', debrief: buildDebrief(turns, this.meter, final, this.o.lang, ai), turns, grip: this.meter.points });
    const sorted = [...this.latencies].sort((a, b) => a - b);
    this.d.log('call_done', { ending: final, seconds: Math.round((Date.now() - this.started) / 1000), turns: turns.length, coach: ai?.length ? 'ai' : 'cards', replyMedianMs: sorted[Math.floor(sorted.length / 2)] ?? null, replies: sorted.length });
  }
  /** The browser disconnected. */
  abandon() { if (this.ended) return; this.ended = true; clearTimeout(this.clock); clearTimeout(this.silence); this.link?.close(); this.d.log('abandoned'); }
}

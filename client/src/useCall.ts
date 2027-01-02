import { useCallback, useEffect, useRef, useState } from 'react';
import { BackupCall, rewind, type Choice, type ReplyKind } from '../../shared/backup.js';
import { buildDebrief, START_GRIP } from '../../shared/grip.js';
import type { ClientMsg, Debrief, Ending, GripPoint, Lang, ScenarioId, ServerMsg, Turn } from '../../shared/types.js';
import { hushRecorded, playRecorded, type RecordedCall } from './recorded.js';
import { deviceSpeaks, hushDevice, Mic, sayWithDevice, Speaker } from './audio.js';

export type ReplyMode = 'hold' | 'open' | 'tap';
export interface Setup { lang: Lang; scenario: ScenarioId; mode: ReplyMode; pin: string }
export type Phase = 'idle' | 'connecting' | 'call' | 'writing' | 'debrief' | 'error';
export interface CallView {
  phase: Phase; live: boolean; turns: Turn[]; grip: number; talking: boolean; holding: boolean; choices: Choice[]; notice: 'hidden' | 'reconnecting' | 'reconnected' | null;
  error: string | null; ending: Ending | null; debrief: Debrief | null; points: GripPoint[]; endsAt: number;
}
const EMPTY: CallView = { phase: 'idle', live: false, turns: [], grip: START_GRIP, talking: false, holding: false, choices: [], notice: null, error: null, ending: null, debrief: null, points: [], endsAt: 0 };

export function useCall() {
  const [view, setView] = useState<CallView>(EMPTY);
  const patch = useCallback((p: Partial<CallView> | ((v: CallView) => Partial<CallView>)) => setView((v) => ({ ...v, ...(typeof p === 'function' ? p(v) : p) })), []);
  const ws = useRef<WebSocket | null>(null), mic = useRef<Mic | null>(null), speaker = useRef<Speaker | null>(null);
  const backup = useRef<BackupCall | null>(null), setup = useRef<Setup | null>(null), callId = useRef<string | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  /** Caller audio per line, for the replay. Kept in browser memory; the visitor's voice is not stored. */
  const clips = useRef<{ byTurn: Map<number, ArrayBuffer[]>; loose: ArrayBuffer[]; now: number | null }>({ byTurn: new Map(), loose: [], now: null });
  const listen = useRef<Speaker | null>(null);
  /** The visitor is watching a saved call, so its sound files are used. */
  const saved = useRef(false);
  const release = useRef<ReturnType<typeof setTimeout>>(undefined);
  const past = useRef<{ turns: Turn[]; points: GripPoint[] }>({ turns: [], points: [] });

  const cleanUp = useCallback(() => {
    clearTimeout(release.current); release.current = undefined;
    ws.current?.close(); ws.current = null;
    mic.current?.stop(); mic.current = null;
    speaker.current?.close(); speaker.current = null;
    timers.current.forEach(clearTimeout); timers.current = [];
    listen.current?.close(); listen.current = null;
    hushDevice(); hushRecorded();
  }, []);
  useEffect(() => cleanUp, [cleanUp]);

  const send = (m: ClientMsg) => { if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(m)); };

  // Backup calls (browser only)
  const showBackup = useCallback((c: BackupCall, speak: boolean) => {
    const lang = c.lang;
    if (c.ending) {
      cleanUp();
      past.current = { turns: c.turns, points: c.meter.points };
      const debrief = buildDebrief(c.turns, c.meter, c.ending, lang);
      patch({ turns: [...c.turns], grip: c.meter.value, points: c.meter.points, choices: [], talking: false, ending: c.ending, phase: 'writing' });
      timers.current.push(setTimeout(() => patch({ phase: 'debrief', debrief }), 900));
      return;
    }
    const line = c.turns.at(-1)!;
    patch({ phase: 'call', live: false, turns: c.turns.map((t) => ({ ...t })), grip: c.meter.value, points: c.meter.points, choices: c.choices(), talking: speak });
    if (!speak) return;
    const done = () => patch({ talking: false });
    if (!sayWithDevice(line.text, lang, done)) timers.current.push(setTimeout(done, 1200 + line.text.length * 35));
  }, [cleanUp, patch]);

  const startBackup = useCallback((s: Setup, from?: { turns: Turn[]; points: GripPoint[] }) => {
    cleanUp();
    saved.current = false;
    setup.current = { ...s, mode: 'tap' };
    backup.current = new BackupCall(s.scenario, s.lang, from);
    setView({ ...EMPTY, phase: 'call' });
    showBackup(backup.current, true);
  }, [cleanUp, showBackup]);

  // Live calls
  const startLive = useCallback(async (s: Setup, retry?: { callId: string; turnId: number }) => {
    cleanUp();
    setup.current = s; backup.current = null; saved.current = false;
    if (!retry) clips.current = { byTurn: new Map(), loose: [], now: null };
    setView({ ...EMPTY, phase: 'connecting', live: true });
    // Audio can arrive before its text, so keep it in `loose` until the line has an id.
    const keepClip = (turn: Turn, final: boolean) => {
      const c = clips.current;
      if (!turn.text) { c.byTurn.delete(turn.id); c.loose = []; c.now = null; return; } // do not replay a blocked line
      if (!final && c.now !== turn.id) { c.byTurn.set(turn.id, c.loose); c.loose = []; c.now = turn.id; }
      if (final && c.now === turn.id) c.now = null;
    };
    const fail = (error: string) => { cleanUp(); patch({ phase: 'error', error }); };
    const sp = new Speaker(); speaker.current = sp;
    void sp.resume(); sp.ring();
    const m = new Mic(); mic.current = m;
    let sock: WebSocket;
    try { await m.start((b) => { if (sock?.readyState === WebSocket.OPEN) sock.send(b); }); } catch { if (mic.current === m) fail('mic'); return; }
    if (mic.current !== m) { m.stop(); return; }
    sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/call`);
    sock.binaryType = 'arraybuffer';
    ws.current = sock;
    let over = false;
    sock.onopen = () => send({ t: 'start', pin: s.pin || undefined, lang: s.lang, scenario: s.scenario, mode: s.mode === 'open' ? 'open' : 'hold', adult: true, consent: true, retry });
    sock.onclose = () => { if (!over && ws.current === sock) fail('ai_unreachable'); };
    timers.current.push(setTimeout(() => setView((v) => { if (v.phase === 'connecting') { queueMicrotask(() => fail('ai_unreachable')); } return v; }), 25_000));
    const watch = setInterval(() => { if (speaker.current !== sp) return clearInterval(watch); patch((v) => (v.talking === sp.talking ? {} : { talking: sp.talking })); }, 120);
    sock.onmessage = (e) => {
      if (e.data instanceof ArrayBuffer) { sp.push(e.data); const c = clips.current; if (c.now === null) c.loose.push(e.data); else c.byTurn.get(c.now)!.push(e.data); return; }
      const msg = JSON.parse(e.data as string) as ServerMsg;
      switch (msg.t) {
        case 'ready':
          callId.current = msg.callId; sp.startBeeps(); m.open = s.mode === 'open';
          patch({ phase: 'call', turns: msg.history, grip: msg.grip, endsAt: Date.now() + msg.maxSeconds * 1000 }); break;
        case 'turn':
          if (msg.turn.speaker === 'scammer') keepClip(msg.turn, msg.final);
          patch((v) => ({ turns: [...v.turns.filter((t) => t.id !== msg.turn.id), ...(msg.turn.text ? [msg.turn] : [])].sort((a, b) => a.id - b.id) })); break;
        case 'grip': patch((v) => ({ grip: msg.point.value, points: [...v.points, msg.point] })); break;
        case 'flush': sp.flush(); break;
        case 'notice':
          patch({ notice: msg.code === 'hidden_number' ? 'hidden' : msg.code });
          if (msg.code !== 'reconnecting') timers.current.push(setTimeout(() => patch({ notice: null }), 5000));
          break;
        case 'ended': m.stop(); sp.flush(); patch({ phase: 'writing', ending: msg.ending, talking: false, holding: false }); break;
        case 'debrief':
          over = true; past.current = { turns: msg.turns, points: msg.grip };
          patch({ phase: 'debrief', debrief: msg.debrief, turns: msg.turns, points: msg.grip, grip: msg.debrief.final, ending: msg.debrief.ending });
          cleanUp(); break;
        case 'error': if (msg.code !== 'ai_unreachable' || !callId.current) { over = true; fail(msg.code); } else patch({ notice: null }); break;
      }
    };
  }, [cleanUp, patch]);

  const start = useCallback((s: Setup) => { callId.current = null; if (s.mode === 'tap') startBackup(s); else void startLive(s); }, [startBackup, startLive]);
  const retry = useCallback((turnId: number) => {
    const s = setup.current!;
    if (s.mode === 'tap') startBackup(s, rewind(past.current.turns, past.current.points, turnId));
    else { const id = callId.current!; callId.current = null; void startLive(s, { callId: id, turnId }); }
  }, [startBackup, startLive]);
  /** Loads a finished pre-written call to show the replay. */
  const sample = useCallback((s: Setup) => {
    cleanUp();
    saved.current = false;
    setup.current = { ...s, mode: 'tap' };
    const c = new BackupCall(s.scenario, s.lang);
    for (const k of ['comply', 'hesitate', 'comply', 'comply', 'comply'] as const) c.reply(k);
    past.current = { turns: c.turns, points: c.meter.points };
    setView({ ...EMPTY, phase: 'debrief', turns: c.turns, points: c.meter.points, grip: c.meter.value, ending: c.ending, debrief: buildDebrief(c.turns, c.meter, c.ending!, s.lang) });
  }, [cleanUp]);
  /** Loads a saved call with a real AI caller. */
  const recorded = useCallback((c: RecordedCall) => {
    cleanUp();
    saved.current = true;
    setup.current = { lang: c.lang, scenario: c.scenario, mode: 'tap', pin: '' };
    past.current = { turns: c.turns, points: c.points };
    setView({ ...EMPTY, phase: 'debrief', turns: c.turns, points: c.points, grip: c.debrief.final, ending: c.debrief.ending, debrief: c.debrief });
  }, [cleanUp]);
  const canHear = useCallback((turn: Turn, lang: Lang) => saved.current || (setup.current?.mode === 'tap' ? deviceSpeaks(lang) : !!clips.current.byTurn.get(turn.id)?.length), []);
  const hear = useCallback((turn: Turn, lang: Lang) => {
    listen.current?.close(); listen.current = null;
    if (saved.current) { void playRecorded(turn.id); return; }
    if (setup.current?.mode === 'tap') { sayWithDevice(turn.text, lang, () => {}); return; }
    const sp = new Speaker(); listen.current = sp;
    void sp.resume(); clips.current.byTurn.get(turn.id)?.forEach((b) => sp.push(b));
  }, []);
  const choose = useCallback((k: ReplyKind) => { const c = backup.current; if (!c) return; hushDevice(); c.reply(k); showBackup(c, true); }, [showBackup]);
  const hold = useCallback((on: boolean) => {
    const m = mic.current;
    if (!m || !ws.current) return;
    if (on) {
      // Pressed again before the release was sent: carry on with the same sentence.
      if (release.current) { clearTimeout(release.current); release.current = undefined; }
      else if (m.open) return;
      else { send({ t: 'talk', on }); m.open = true; }
    } else { // short delay so the end of the sentence is sent
      if (!m.open || release.current) return;
      release.current = setTimeout(() => { release.current = undefined; m.open = false; send({ t: 'talk', on: false }); }, 180);
    }
    patch({ holding: on });
  }, [patch]);
  const type = useCallback((text: string) => send({ t: 'text', text }), []);
  const spot = useCallback(() => { const c = backup.current; if (c) { if (c.spot()) patch({ turns: c.turns.map((t) => ({ ...t })), grip: c.meter.value, points: c.meter.points }); } else send({ t: 'spot' }); }, [patch]);
  const hangup = useCallback(() => {
    const c = backup.current;
    if (c) { c.hangup(); showBackup(c, false); return; }
    if (view.phase === 'connecting') { cleanUp(); setView(EMPTY); return; }
    send({ t: 'hangup' });
  }, [cleanUp, showBackup, view.phase]);
  const reset = useCallback(() => { cleanUp(); backup.current = null; callId.current = null; past.current = { turns: [], points: [] }; setView(EMPTY); }, [cleanUp]);
  const fallBack = useCallback(() => startBackup(setup.current!), [startBackup]);
  return { view, setup, start, retry, choose, hold, type, spot, hangup, reset, fallBack, sample, recorded, hear, canHear };
}

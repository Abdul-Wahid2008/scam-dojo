import { describe, expect, it } from 'vitest';
import { wind } from '../client/src/coil.js';
import { BackupCall, rewind } from '../shared/backup.js';
import { buildFrames, exchangeAt, forkAt, ifRefused } from '../shared/replay.js';
import type { Turn } from '../shared/types.js';

const lost = () => { const c = new BackupCall('arrest', 'en'); for (let i = 0; i < 5; i++) c.reply('comply'); return c; };

describe('replay', () => {
  it('follows the meter exactly when labels arrive in order', () => {
    const c = lost(), f = buildFrames(c.turns, c.meter.points);
    expect(f).toHaveLength(c.turns.length);
    expect(f.at(-1)!.grip).toBe(c.meter.value);
    expect(Math.max(...f.map((x) => x.grip))).toBe(c.meter.peak);
  });
  it('puts a late label back where it was said, and gives unscored turns the standing grip', () => {
    const turns: Turn[] = [{ id: 1, speaker: 'scammer', text: 'a' }, { id: 2, speaker: 'visitor', text: 'b' }, { id: 3, speaker: 'scammer', text: 'c' }];
    const f = buildFrames(turns, [{ turnId: 2, value: 24, delta: 14 }, { turnId: 1, value: 30, delta: 6 }]);
    expect(f.map((x) => x.grip)).toEqual([16, 30, 30]);
  });
  it('works out one refusal by the same rules, never below zero', () => {
    const c = lost(), f = buildFrames(c.turns, c.meter.points), at = f.length - 1;
    expect(ifRefused(f, at)).toBe(f[at - 1].grip - 18);
    expect(ifRefused(f, 1)).toBe(0);
  });
  it('finds where a second try left the first', () => {
    const a = lost(), hooked = a.turns.at(-1)!.id, b = new BackupCall('arrest', 'en', rewind(a.turns, a.meter.points, hooked));
    b.reply('resist');
    expect(forkAt(buildFrames(a.turns, a.meter.points), buildFrames(b.turns, b.meter.points))).toBe(a.turns.length - 1);
  });
  it('shows a reply with the line it answered', () => {
    const c = lost(), f = buildFrames(c.turns, c.meter.points);
    expect(exchangeAt(f, 1)).toEqual({ line: c.turns[0], reply: c.turns[1] });
    expect(exchangeAt(f, 2).reply).toBeUndefined();
    expect(exchangeAt([], 0)).toEqual({});
  });
  it('winds the cord tighter as grip rises', () => {
    const turns = (grip: number) => wind([{ x: 0, y: 0, grip }, { x: 600, y: 0, grip }], 20, 10).front.split('M').length;
    expect(turns(100)).toBeGreaterThan(turns(0) * 2);
  });
});

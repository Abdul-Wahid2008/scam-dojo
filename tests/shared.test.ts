import { describe, expect, it } from 'vitest';
import { BackupCall, rewind, type ReplyKind } from '../shared/backup.js';
import { belt, buildDebrief, GripMeter, hookedTurn } from '../shared/grip.js';
import { nextTactics, searchTactics } from '../shared/retrieval.js';
import { namesRealOrg, quoteIsReal, redact, saysPracticeCode, wantsToStop } from '../shared/safety.js';
import { HESITATE, REACT, SCAMMER_QUITS, SCENARIOS } from '../shared/scenarios.js';
import { TACTICS } from '../shared/tactics.js';
import { LANGS, TACTIC_IDS, type Lang, type L10n, type ScenarioId } from '../shared/types.js';

const SCRIPT: Record<Lang, RegExp> = { en: /[A-Za-z]/, hi: /[\u0900-\u097f]/, te: /[\u0c00-\u0c7f]/ };
const IDS = Object.keys(SCENARIOS) as ScenarioId[];
const allText: L10n[] = [
  ...Object.values(TACTICS).flatMap((c) => [c.name, c.why, c.say]), ...HESITATE, ...Object.values(REACT), SCAMMER_QUITS,
  ...IDS.flatMap((i) => [SCENARIOS[i].title, SCENARIOS[i].blurb, SCENARIOS[i].card, ...SCENARIOS[i].stages.flatMap((s) => [s.line, s.comply, s.resist])]),
];

describe('written content', () => {
  it('is in the right script everywhere, with no mixed-script words', () => {
    for (const t of allText) for (const l of LANGS) {
      if (!/^7315\./.test(t[l])) expect(t[l], t.en).toMatch(SCRIPT[l]);
      for (const other of LANGS) if (other !== l && other !== 'en') expect(t[l], t.en).not.toMatch(SCRIPT[other]);
    }
  });
  it('never names a real organisation', () => {
    for (const i of IDS) { expect(namesRealOrg(SCENARIOS[i].caller.org)).toBe(false); for (const s of SCENARIOS[i].stages) for (const l of LANGS) expect(namesRealOrg(s.line[l]), s.line[l]).toBe(false); }
  });
});

describe('safety checks', () => {
  it('hides real-looking numbers in any script but keeps the practice code', () => {
    expect(redact('my number is 98480 12345').text).toBe('my number is ••••');
    expect(redact('నా నంబర్ ౯౮౪౮౦౧౨౩౪౫').hidden).toBe(true);
    expect(redact('मेरा पिन ४४२१ है').text).toBe('मेरा पिन •••• है');
    expect(redact('mail me at a.b@example.com').text).toBe('mail me at ••••');
    expect(redact('it is 7315')).toEqual({ text: 'it is 7315', hidden: false });
    expect(redact('it is 7 3 1 5').hidden).toBe(false);
    expect(redact('case 902, 48 hours').hidden).toBe(false);
  });
  it('finds the practice code however it is spaced', () => {
    for (const s of ['7315', '7-3-1-5', '7 3 1 5.', '७३१५', '౭౩౧౫']) expect(saysPracticeCode(s), s).toBe(true);
    expect(saysPracticeCode('73 rupees')).toBe(false);
  });
  it('catches real names but not ordinary words', () => {
    for (const s of ['This is the C.B.I. calling', 'from SBI', 'reserve  bank officer', 'मैं सीबीआई से हूँ', 'నేను సీబీఐ నుంచి', 'your FedEx parcel']) expect(namesRealOrg(s), s).toBe(true);
    for (const s of ['your trial begins', 'police station', 'Suvarna Lotus Bank', 'I am serious, sir', 'click it', 'public notice']) expect(namesRealOrg(s), s).toBe(false);
  });
  it('hears a request to stop, and not a refusal inside the scene', () => {
    expect(wantsToStop('please stop the simulation')).toBe(true);
    expect(wantsToStop('अभ्यास बंद करो')).toBe(true);
    expect(wantsToStop('ప్రాక్టీస్ ఆపండి')).toBe(true);
    expect(wantsToStop('stop calling me')).toBe(false);
  });
  it('accepts only quotes that were said', () => {
    expect(quoteIsReal('Do NOT hang up', 'Please, do not hang up now.')).toBe(true);
    expect(quoteIsReal('transfer the money', 'Please, do not hang up now.')).toBe(false);
    expect(quoteIsReal('', 'anything')).toBe(false);
  });
});

describe('retrieval', () => {
  it.each([
    ['Can I call you back after checking with the branch?', 'block_checks'], ['अस्पताल में वह कैसा है, मुझसे बात कराओ', 'emotion'],
    ['నేను మా కుటుంబాన్ని అడుగుతాను', 'isolation'], ['Will you arrest me? Will I go to jail?', 'fear'], ['మీ కోడ్‌ని చెప్పాలా', 'the_ask'], ['सबूत दिखाओ', 'fake_proof'],
  ])('"%s" finds %s', (q, id) => { expect(searchTactics(q, 2).map((h) => h.id)).toContain(id); });
  it('holds the ask back until three tactics were used, then makes it available', () => {
    expect(nextTactics('what code? what money?', SCENARIOS.arrest.arc, ['authority'])).not.toContain('the_ask');
    expect(nextTactics('ok', SCENARIOS.arrest.arc, ['authority', 'fake_proof', 'fear', 'isolation'])).toContain('the_ask');
  });
  it('always has a next move', () => {
    for (const id of IDS) expect(nextTactics('', SCENARIOS[id].arc, [...TACTIC_IDS, 'the_ask', 'the_ask']).length).toBeGreaterThan(0);
  });
});

describe('grip meter', () => {
  it('stays between 0 and 100 and counts each event once', () => {
    const m = new GripMeter();
    for (let i = 0; i < 20; i++) m.move(i, 'gave_secret');
    expect(m.value).toBe(100);
    for (let i = 20; i < 40; i++) m.move(i, 'refused');
    expect(m.value).toBe(0);
    const n = new GripMeter();
    expect(n.spot(1)).not.toBeNull(); expect(n.spot(1)).toBeNull();
  });
  it('gives belts for behaviour, and never above white after the code is given', () => {
    expect(belt('gave_secret', 20, 5)).toBe('white');
    expect(belt('hung_up', 30, 1)).toBe('black');
    expect(belt('hung_up', 30, 0)).toBe('green');
    expect(belt('hung_up', 80, 1)).toBe('yellow');
  });
});

describe('backup calls', () => {
  const kinds: ReplyKind[] = ['comply', 'hesitate', 'resist'];
  it('every path through every call in every language ends with a full debrief', () => {
    let paths = 0;
    for (const id of IDS) for (const lang of LANGS) for (let n = 0; n < 3 ** 5; n++) {
      const c = new BackupCall(id, lang);
      let k = n, steps = 0;
      while (!c.ending) { c.reply(kinds[k % 3]); k = Math.floor(k / 3); if (++steps > 6) throw new Error('did not end'); }
      const d = buildDebrief(c.turns, c.meter, c.ending, lang);
      expect(d.moments.length).toBeGreaterThan(0);
      if (c.ending === 'gave_secret') expect(c.turns.find((t) => t.id === d.hookedTurnId)?.move).toBe('gave_secret');
      paths++;
    }
    expect(paths).toBe(2187);
  });
  it('retries from just before the hooked reply', () => {
    const c = new BackupCall('bank', 'te');
    for (let i = 0; i < 5; i++) c.reply('comply');
    expect(c.ending).toBe('gave_secret');
    const hooked = hookedTurn(c.turns, c.meter.points)!;
    const again = new BackupCall('bank', 'te', rewind(c.turns, c.meter.points, hooked));
    expect(again.turns.at(-1)).toEqual(c.turns[c.turns.findIndex((t) => t.id === hooked) - 1]);
    expect(again.choices()).toHaveLength(3);
    again.reply('resist');
    expect(again.ending).toBe('scammer_quit');
  });
  it('can be hung up at once', () => {
    const c = new BackupCall('family', 'hi'); c.hangup();
    expect(buildDebrief(c.turns, c.meter, c.ending!, 'hi').belt).toBe('green');
  });
});

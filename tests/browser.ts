/** Runs the built app in Chrome with a fake microphone and a fake AI server. Run `npm run build` first. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { chromium, type Page } from 'playwright-core';
import { createApp } from '../server/index.js';
import { loadConfig } from '../server/config.js';
import { fakeGemini } from './fakeGemini.js';

const shots = process.env.SHOTS ?? 'test-output';
mkdirSync(shots, { recursive: true });
const fake = await fakeGemini();
const { server, wss } = createApp(loadConfig({ GEMINI_API_KEY: 'test', GEMINI_BASE_URL: fake.url }));
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['microphone'] });
const problems: string[] = [];
const watch = (p: Page) => { p.on('pageerror', (e) => problems.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); }); };
const shot = (p: Page, name: string) => p.screenshot({ path: `${shots}/${name}.png` });
const fits = async (p: Page, name: string) => { const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(over <= 0, `${name} is ${over}px too wide`); };

const page = await ctx.newPage(); watch(page);
const talk: boolean[] = [];
page.on('websocket', (ws) => ws.on('framesent', (f) => { if (typeof f.payload === 'string' && f.payload.includes('"talk"')) talk.push(JSON.parse(f.payload).on); }));
const crowd = await ctx.newPage(); watch(crowd);
await crowd.goto(`${url}#crowd`); await page.goto(url);
await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(500);
await shot(page, '01-home'); await shot(crowd, '02-crowd-idle');

// Live hold-to-talk call that ends with the code given away.
fake.lines = ['This is Inspector Veer Rathod, Bharat Parcel Vigilance Bureau. Am I speaking with Kiran Rao?', 'A parcel in your name was opened last night. You are now under digital arrest. Do not tell your family.', 'I can clear your name. Read me the four-digit code on your card.', 'Good.'];
fake.json = (system, prompt) => {
  if (system.startsWith('You coach')) return { moments: [{ turnId: 3, quote: 'You are now under digital arrest.', tactic: 'fear', why: 'The threat of arrest made you want to fix it at once, so you asked him what to do.', say: 'Nobody is arrested over a phone call. Goodbye.' }, { turnId: 5, quote: 'Read me the four-digit code on your card.', tactic: 'the_ask', why: 'Everything before this was preparation for the code.', say: 'I never read out codes.' }] };
  if (prompt.includes('Which tactics')) return { tactics: prompt.includes('four-digit') ? ['helper', 'the_ask'] : prompt.includes('digital arrest') ? ['fear', 'isolation'] : ['authority', 'small_yes'] };
  return { move: 'complied', distress: false, next: /from: ([a-z_]+)/.exec(prompt)![1] };
};
await page.locator('.setup .big').click(); await shot(page, '03-consent');
assert.ok(await page.locator('.green').isDisabled(), 'answer needs consent');
await page.locator('#agree').check(); await page.locator('.green').click();
const say = async (words: string, wantLine: string) => {
  fake.heard.push(words);
  await page.keyboard.down('Space'); await page.waitForTimeout(350); await page.keyboard.up('Space');
  await page.locator('.said .theirs', { hasText: wantLine }).waitFor();
};
await page.locator('.said .theirs', { hasText: 'Veer Rathod' }).waitFor(); await shot(page, '04-call');
// A thumb that slips off and back on at once must not cut the sentence.
fake.heard.push('Yes sir, this is Kiran');
await page.keyboard.down('Space'); await page.waitForTimeout(350); await page.keyboard.up('Space');
await page.keyboard.down('Space'); await page.waitForTimeout(450);
assert.deepEqual(talk, [true], 'still talking after pressing again');
await page.keyboard.up('Space'); await page.locator('.said .theirs', { hasText: 'opened last night' }).waitFor();
assert.deepEqual(talk, [true, false]);
await page.waitForTimeout(700); await page.locator('.spot').click();
await say('Oh no, what should I do?', 'clear your name'); await page.waitForTimeout(900); await shot(crowd, '05-crowd-call');
fake.heard.push('It is 7315'); await page.keyboard.down('Space'); await page.waitForTimeout(350); await page.keyboard.up('Space');
await page.locator('.debrief').waitFor({ timeout: 15000 }); await page.waitForTimeout(900);
// The replay plays by itself, stops at the hooked reply, and the crowd window follows it.
await page.locator('.instead').waitFor({ timeout: 25000 }); await page.waitForTimeout(2000);
assert.match(await page.locator('.exchange mark').innerText(), /four-digit code/);
assert.match(await crowd.locator('.exchange .mine').innerText(), /7315/);
assert.ok(await page.locator('.hear').isVisible(), 'the caller can be heard again');
await page.locator('.hear').click();
await page.locator('#scrub').press('Home'); assert.match(await page.locator('.exchange .theirs').innerText(), /Veer Rathod/);
await page.locator('.tohook').click(); await page.waitForTimeout(1500);
assert.match(await page.locator('.exchange .mine').innerText(), /7315/);
assert.equal(await page.locator('.lessons article').count(), 2);
await page.screenshot({ path: `${shots}/06-debrief.png`, fullPage: true }); await shot(crowd, '07-crowd-end');
fake.lines = ['Come on, just the four digits.'];
await page.locator('.retry').click(); await page.locator('.said .theirs', { hasText: 'four digits' }).waitFor();
assert.equal(fake.history.length, 1, 'retry carries the earlier conversation');
await page.locator('.hang').click(); await page.locator('.debrief').waitFor(); await page.waitForTimeout(300);

// AI unavailable: a backup call is offered and works offline.
await page.locator('.again').click();
fake.refuse = true;
await page.locator('.setup .big').click(); await page.locator('#agree').check(); await page.locator('.green').click();
await page.getByText('The AI voice could not be reached').waitFor({ timeout: 30000 }); await shot(page, '08-offline');
await ctx.setOffline(true); await page.locator('.big').click();
for (let i = 0; i < 5; i++) await page.locator('.choices button[data-kind=comply]').click();
await page.locator('.debrief').waitFor(); await ctx.setOffline(false);

// Phone width, all three languages, tap replies from the start.
const phone = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2 });
for (const lang of ['te', 'hi', 'en']) {
  const p = await phone.newPage(); watch(p); await p.goto(url); await p.waitForTimeout(300);
  await p.locator(`#lang-${lang}`).check(); await p.locator('#mode-tap').check(); await fits(p, `home ${lang}`);
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(200); await shot(p, `10-phone-home-${lang}`);
  await p.locator('.setup .big').click(); await fits(p, `consent ${lang}`); await p.locator('#agree').check(); await p.locator('.green').click();
  await p.locator('.choices').waitFor(); await p.waitForTimeout(300); await fits(p, `call ${lang}`); await shot(p, `11-phone-call-${lang}`);
  for (let i = 0; i < 5; i++) await p.locator('.choices button[data-kind=comply]').click();
  await p.locator('.debrief').waitFor(); await fits(p, `debrief ${lang}`); await p.waitForTimeout(700); await p.screenshot({ path: `${shots}/12-phone-debrief-${lang}.png`, fullPage: true });
  await p.close();
}
const real = problems.filter((p) => !/ERR_INTERNET_DISCONNECTED/.test(p));
assert.deepEqual(real, [], 'no errors in the browser console');
console.log('browser test passed');
await browser.close(); wss.clients.forEach((c) => c.terminate()); server.close(); await fake.close(); process.exit(0);

/** Checks the online demo in Chrome, served from a subfolder as on GitHub Pages. Run `npm run build:online` first. */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { chromium } from 'playwright-core';
import type { RecordedCall } from '../client/src/recorded.js';

const shots = process.env.SHOTS ?? 'test-output';
mkdirSync(shots, { recursive: true });
const saved = JSON.parse(readFileSync('client/public/real-call/call.json', 'utf8')) as RecordedCall;
const lines = saved.turns.filter((t) => t.speaker === 'scammer');
const site = express().use('/scam-dojo', express.static('dist/online')).listen(0, '127.0.0.1');
await new Promise((r) => site.once('listening', r));
const origin = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const problems: string[] = [], outside: string[] = [], sounds = new Set<string>();
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
page.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !/^(data|blob):/.test(u)) outside.push(u); if (u.endsWith('.mp3')) sounds.add(u); });
// Play sounds quickly so the test does not wait for a whole call.
await page.addInitScript(() => { const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.playbackRate = 8; return play.call(this); }; });

await page.goto(`${origin}/scam-dojo/`);
await page.locator('.real-call').waitFor();
await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(300);
await page.screenshot({ path: `${shots}/20-online-home.png` });
await page.locator('.real-call').click();
assert.match(await page.locator('.result .tag').innerText(), /Recorded AI call/);
await page.locator('.hear').waitFor({ timeout: 30000 });
const hooked = saved.turns.findIndex((t) => t.id === saved.debrief.hookedTurnId);
const heard = lines.filter((t) => hooked < 0 || saved.turns.indexOf(t) < hooked).length;
assert.equal(sounds.size, heard, 'every caller line up to the hooked moment was played');
await page.waitForTimeout(1200); await page.screenshot({ path: `${shots}/21-online-real-call.png` });

// Trying again from a real call carries on with the written lines.
await page.locator('.retry').click();
for (let i = 0; i < 6 && await page.locator('.choices').isVisible(); i++) await page.locator('.choices button[data-kind=resist]').click();
await page.locator('.debrief').waitFor();
assert.equal(await page.locator('.result .tag').count(), 0);
await page.waitForFunction(() => document.querySelector('.tip.ghost'), null, { timeout: 30000 });
await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/22-online-second-try.png` });
await page.locator('.again').click();
await page.setViewportSize({ width: 360, height: 740 });
for (const lang of ['te', 'hi', 'en']) {
  await page.locator(`#lang-${lang}`).check();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${lang} fits a phone`);
}
await page.screenshot({ path: `${shots}/23-online-phone.png`, fullPage: true });

// The recorded call replay on a phone, in landscape too.
for (const [width, height, name] of [[360, 740, 'portrait'], [740, 360, 'landscape']] as const) {
  await page.setViewportSize({ width, height });
  await page.goto(`${origin}/scam-dojo/`);
  await page.locator('.real-call').click();
  await page.locator('.hear').waitFor({ timeout: 30000 });
  await page.locator('.instead').waitFor();
  await page.waitForTimeout(2500);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `recorded call fits a phone, ${name}`);
  await page.screenshot({ path: `${shots}/24-online-phone-call-${name}.png`, fullPage: true });
}
assert.deepEqual(problems, [], 'no errors in the browser console');
assert.deepEqual(outside, [], 'nothing is fetched from other sites');
console.log('online demo test passed');
await browser.close(); site.close();

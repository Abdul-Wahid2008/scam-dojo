/** Folds the backup-only build into one HTML file that opens anywhere. */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
const dir = 'dist/preview', files = readdirSync(`${dir}/assets`);
const js = readFileSync(`${dir}/assets/${files.find((f) => f.endsWith('.js'))}`, 'utf8').replace(/<\/script/g, '<\\/script');
const css = readFileSync(`${dir}/assets/${files.find((f) => f.endsWith('.css'))}`, 'utf8');
const fonts = 'https://fonts.googleapis.com/css2?family=Anek+Devanagari:wdth,wght@75..125,100..800&family=Anek+Latin:wdth,wght@75..125,100..800&family=Anek+Telugu:wdth,wght@75..125,100..800&display=swap';
writeFileSync(`${dir}/scam-dojo-preview.html`, `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Scam Dojo</title>
<meta name="claude:search" content="Scam Dojo is a practice game for scam phone calls. Pick Telugu, Hindi or English and one of three calls, tap your replies, then watch the call replayed as one coiled telephone cord that tightens until the moment you were hooked. Try again from any reply and compare both tries, or watch a sample replay first. Bright yellow phone-booth look. Backup version with pre-written lines and no live voice.">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="${fonts}"><style>${css}</style></head>
<body><div id="root"></div><script type="module">${js}</script></body></html>`);

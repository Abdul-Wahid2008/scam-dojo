import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';

/** A stand-in for Google's API that speaks the same wire format. It tests our plumbing, never the AI's quality. */
export interface Fake {
  url: string; close(): Promise<void>;
  /** Scammer lines, one per reply. */
  lines: string[]; heard: string[]; steers: string[]; setups: Record<string, any>[]; history: any[]; texts: string[]; sockets: WebSocket[]; spoken: string[]; turns: any[];
  noLive: boolean;
  dropOnSteer: boolean; refuse: boolean; failJson: boolean; lateTranscript: boolean;
  json: (system: string, prompt: string) => unknown;
}
export async function fakeGemini(): Promise<Fake> {
  const f: Fake = {
    url: '', close: async () => {}, lines: [], heard: [], steers: [], setups: [], history: [], texts: [], sockets: [], spoken: [], turns: [], noLive: false, dropOnSteer: false, refuse: false, failJson: false, lateTranscript: false,
    json: (system, prompt) => {
      if (system.startsWith('You coach')) return { moments: [] };
      if (prompt.includes('Which tactics')) return { tactics: ['authority'] };
      const next = /choose one id from: ([a-z_]+)/.exec(prompt)![1];
      return { move: 'engaged', distress: false, next };
    },
  };
  const http = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c)).on('end', () => {
      if (f.failJson || f.refuse) { res.writeHead(503).end('{"error":{"code":503,"message":"down","status":"UNAVAILABLE"}}'); return; }
      const b = JSON.parse(body);
      if (req.url!.includes('streamGenerateContent')) {
        f.spoken.push(b.contents[0].parts[0].text);
        const part = { inlineData: { mimeType: 'audio/L16;rate=24000', data: Buffer.alloc(4800).toString('base64') } };
        res.writeHead(200, { 'content-type': 'text/event-stream' }).end(`data: ${JSON.stringify({ candidates: [{ content: { role: 'model', parts: [part] } }] })}\n\n`); return;
      }
      if (b.systemInstruction.parts[0].text.startsWith('You are a voice actor')) {
        f.turns.push(b.contents);
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify({ heard: f.heard.shift() ?? '', say: f.lines.shift() ?? 'ok' }) }] } }] })); return;
      }
      const out = f.json(b.systemInstruction.parts[0].text, b.contents[0].parts[0].text);
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(out) }] }, finishReason: 'STOP' }] }));
    });
  });
  const wss = new WebSocketServer({ server: http });
  wss.on('connection', (ws) => {
    if (f.refuse || f.noLive) { ws.close(1011, 'down'); return; }
    f.sockets.push(ws);
    let audio = false; // did the visitor speak in this turn?
    const send = (m: unknown) => ws.send(JSON.stringify(m));
    const speak = () => {
      const line = f.lines.shift();
      if (line === undefined) return;
      const tone = Buffer.alloc(24000);
      for (let i = 0; i < 12000; i++) tone.writeInt16LE(Math.round(Math.sin(i / 8) * 6000), i * 2);
      send({ serverContent: { modelTurn: { role: 'model', parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: tone.toString('base64') } }] } } });
      const words = line.split(' ');
      const half = Math.ceil(words.length / 2);
      send({ serverContent: { outputTranscription: { text: words.slice(0, half).join(' ') } } });
      if (f.lateTranscript && f.heard.length) send({ serverContent: { inputTranscription: { text: f.heard.shift()! } } });
      if (words.length > half) send({ serverContent: { outputTranscription: { text: ` ${words.slice(half).join(' ')}` } } });
      send({ serverContent: { turnComplete: true } });
    };
    ws.on('message', (raw) => {
      const m = JSON.parse(String(raw));
      if (m.setup) { f.setups.push(m.setup); send({ setupComplete: {} }); send({ sessionResumptionUpdate: { newHandle: `h${f.setups.length}`, resumable: true } }); return; }
      if (m.contextUpdate) { f.steers.push(JSON.stringify(m.contextUpdate)); if (f.dropOnSteer) ws.close(1007, 'unknown field'); return; }
      if (m.clientContent) { f.history.push(m.clientContent); return; }
      const r = m.realtimeInput;
      if (r?.text) { f.texts.push(r.text); speak(); }
      else if (r?.activityEnd) {
        if (audio) { if (!f.lateTranscript && f.heard.length) send({ serverContent: { inputTranscription: { text: f.heard.shift()! } } }); speak(); }
      } else if (r?.audio) audio = true;
      else if (r?.activityStart) audio = false;
    });
  });
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  f.url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  f.close = () => new Promise((r) => { wss.clients.forEach((c) => c.terminate()); http.close(() => r()); http.closeAllConnections(); });
  return f;
}

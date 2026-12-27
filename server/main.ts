import { loadConfig, providerOf } from './config.js';
import { createApp, log } from './index.js';

const cfg = loadConfig();
const { server, wss } = createApp(cfg);
server.listen(cfg.PORT, cfg.HOST, () => {
  log('ready', { url: `http://${cfg.HOST === '0.0.0.0' ? 'localhost' : cfg.HOST}:${cfg.PORT}`, live: providerOf(cfg) ?? false });
  if (!providerOf(cfg)) log('backup_only', { fix: 'Put OPENROUTER_API_KEY or GEMINI_API_KEY in .env to turn on the live AI caller.' });
});
const stop = () => { wss.clients.forEach((c) => c.close()); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);

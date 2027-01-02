import { z } from 'zod';

const list = (d: string) => z.string().default(d).transform((s) => s.split(',').map((x) => x.trim()).filter(Boolean));
const Env = z.object({
  GEMINI_API_KEY: z.string().trim().default(''),
  /** One key for every model. Used when set, unless PROVIDER says otherwise. */
  OPENROUTER_API_KEY: z.string().trim().default(''),
  OPENROUTER_BASE_URL: z.string().default('https://openrouter.ai'),
  PROVIDER: z.enum(['openrouter', 'google']).optional(),
  /** For tests: base URL of the fake server. */
  GEMINI_BASE_URL: z.string().optional(),
  /** Tried in order. `turn-by-turn` is the slower route that needs no live link. */
  LIVE_MODELS: list('gemini-4-live,gemini-live-1,turn-by-turn'),
  TURN_MODELS: list('gemini-3.5-flash-lite,gemini-3.8-flash'),
  SPEECH_MODELS: list('gemini-3.8-flash-lite-tts,gemini-3.8-flash-tts,fish-audio/s2.1-pro-free:free'),
  DIRECTOR_MODELS: list('gemini-3.5-flash-lite,gemini-3.8-flash'),
  COACH_MODELS: list('gemini-helium,gemini-3.8-flash,gemini-3.5-flash-lite'),
  /** Optional: your fine-tuned coach behind llama-server or any OpenAI-style endpoint. */
  LOCAL_COACH_URL: z.string().optional(),
  LOCAL_COACH_MODEL: z.string().default('scam-dojo-coach'),
  STEERING: z.enum(['on', 'off']).default('on'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().default(8080),
  ACCESS_PIN: z.string().max(64).default(''),
  ALLOWED_ORIGINS: list(''),
  MAX_CALL_SECONDS: z.coerce.number().int().min(30).max(600).default(210),
  MAX_CALLS_PER_DAY: z.coerce.number().int().min(1).default(150),
  MAX_CONCURRENT: z.coerce.number().int().min(1).max(20).default(1),
});
export type Config = z.infer<typeof Env>;

/** The configured service, or null if there is no key and only backup calls work. */
export function providerOf(cfg: Config): 'openrouter' | 'google' | null {
  if (cfg.OPENROUTER_API_KEY && cfg.PROVIDER !== 'google') return 'openrouter';
  return cfg.GEMINI_API_KEY && cfg.PROVIDER !== 'openrouter' ? 'google' : null;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== ''));
  const cfg = Env.parse(cleaned);
  const local = ['127.0.0.1', 'localhost', '::1'].includes(cfg.HOST);
  if (!local && cfg.ACCESS_PIN.length < 6)
    throw new Error('HOST is open to the network, so set ACCESS_PIN to at least 6 characters. Without it strangers could spend your AI quota.');
  return cfg;
}

/** Half of the remaining time while there is another model to try, all of it for the last one. */
export const shareOfTime = (left: number, modelsLeft: number) => (modelsLeft > 1 ? left / 2 : left);

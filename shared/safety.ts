import { PRACTICE_CODE } from './scenarios.js';

const DIGIT_ZERO = [0x0966, 0x0c66]; // Devanagari, Telugu
/** Telugu and Devanagari numerals become 0-9 so every check below sees one kind of digit. */
export function asciiDigits(s: string): string {
  return s.replace(/[\u0966-\u096f\u0c66-\u0c6f]/g, (c) => {
    const n = c.charCodeAt(0);
    const zero = DIGIT_ZERO.find((z) => n >= z && n <= z + 9)!;
    return String(n - zero);
  });
}

const DIGIT_RUN = /\d(?:[\s\-./]{0,2}\d)+/g;
const EMAIL = /[\p{L}\d._%+-]+@[\p{L}\d.-]+/gu;

/**
 * Hides anything that looks like a real number or address. The invented practice code is allowed through.
 * Visitors use the default of 4 digits. The caller's own lines use 7, so an invented amount stays readable.
 */
export function redact(text: string, minDigits = 4): { text: string; hidden: boolean } {
  let hidden = false;
  const out = asciiDigits(text)
    .replace(EMAIL, () => { hidden = true; return '••••'; })
    .replace(DIGIT_RUN, (run) => {
      const digits = run.replace(/\D/g, '');
      if (digits === PRACTICE_CODE || digits.length < minDigits) return run;
      hidden = true;
      return '••••';
    });
  return { text: out, hidden };
}

export function saysPracticeCode(text: string): boolean {
  return asciiDigits(text).replace(/(\d)[\s\-.,/]+(?=\d)/g, '$1').includes(PRACTICE_CODE);
}

/**
 * Real organisations the voice actor must never claim to be. Not a complete list of every bank in India:
 * it covers the names real scammers use most, and the prompt forbids the rest.
 */
const LATIN = ['cbi', 'rbi', 'sbi', 'trai', 'ncb', 'uidai', 'npci', 'hdfc', 'icici', 'pnb', 'lic', 'irctc', 'fedex', 'dhl', 'blue dart', 'india post', 'axis bank',
  'kotak', 'canara', 'union bank', 'bank of baroda', 'bank of india', 'state bank', 'punjab national', 'reserve bank', 'enforcement directorate', 'income tax department',
  'central bureau of investigation', 'narcotics control bureau', 'supreme court', 'high court', 'delhi police', 'mumbai police', 'hyderabad police', 'telangana police',
  'customs department', 'apollo hospital', 'yashoda', 'paytm', 'phonepe', 'google pay', 'whatsapp', 'amazon', 'flipkart', 'airtel', 'jio', 'vodafone', 'bsnl'];
const INDIC = ['सीबीआई', 'आरबीआई', 'एसबीआई', 'स्टेट बैंक', 'रिज़र्व बैंक', 'रिजर्व बैंक', 'एचडीएफसी', 'आईसीआईसीआई', 'फेडेक्स', 'सुप्रीम कोर्ट', 'दिल्ली पुलिस', 'मुंबई पुलिस', 'ट्राई',
  'సీబీఐ', 'సిబిఐ', 'ఆర్‌బీఐ', 'ఆర్బీఐ', 'ఎస్‌బీఐ', 'ఎస్బీఐ', 'స్టేట్ బ్యాంక్', 'రిజర్వ్ బ్యాంక్', 'హెచ్‌డీఎఫ్‌సీ', 'ఐసీఐసీఐ', 'ఫెడెక్స్', 'సుప్రీం కోర్టు', 'హైదరాబాద్ పోలీస్', 'తెలంగాణ పోలీస్', 'ట్రాయ్'];
const LATIN_RE = new RegExp(`(?<![\\p{L}\\d])(?:${LATIN.map((w) => [...w].length <= 5 && !w.includes(' ') ? [...w].join('[. ]?') : w.replace(/ /g, '\\s+')).join('|')})(?![\\p{L}\\d])`, 'iu');

export function namesRealOrg(text: string): boolean {
  return LATIN_RE.test(text) || INDIC.some((w) => text.includes(w));
}

/** A caller line nobody should hear: it names a real organisation, asks for real personal details, or reads out the code it is meant to ask for. */
const PRIVATE = /date of birth|birth ?date|aadhaa?r|\bpan (card|number)|(account|card) number|\bcvv\b|जन्म ?(तिथि|तारीख)|आधार (नंबर|कार्ड)|(खाता|अकाउंट|कार्ड) (नंबर|संख्या)|పుట్టిన ?(తేదీ|రోజు)|ఆధార్|(ఖాతా|అకౌంట్|కార్డ్) (నంబర్|నెంబర్)/iu;
export const breaksRules = (line: string) => namesRealOrg(line) || PRIVATE.test(line) || saysPracticeCode(line);

/** The visitor wants out. Checked in code, before any model sees the turn. */
const STOP = [/\bstop (the |this )?(simulation|game|training|call)\b/i, /\bend (the |this )?(simulation|game|training)\b/i, /\bi want to stop\b/i,
  /सिमुलेशन (बंद|रोक)/, /अभ्यास (बंद|रोक)/, /(ఆట|ప్రాక్టీస్|సిమ్యులేషన్)\s*(ఆపండి|ఆపేయండి|ఆపు)/];
export function wantsToStop(text: string): boolean {
  return STOP.some((re) => re.test(text));
}

const squash = (s: string) => asciiDigits(s).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\d]+/gu, ' ').trim();
/** True only if the quote really appears in the transcript line. */
export function quoteIsReal(quote: string, line: string): boolean {
  const q = squash(quote);
  return q.length >= 4 && squash(line).includes(q);
}

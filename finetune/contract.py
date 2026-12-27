"""The one prompt the coach is trained, tested and served with. Mirrors LOCAL_SYSTEM and localPrompt in server/coach.ts."""
import json
import re

TACTICS = ["authority", "fear", "urgency", "isolation", "fake_proof", "helper", "small_yes", "block_checks", "emotion", "the_ask"]
LABELS = TACTICS + ["none"]
LANG = {"en": "English", "hi": "Hindi", "te": "Telugu"}
SYSTEM = (
    'You are a scam-awareness coach. Read one exchange from a practice call. Reply with JSON only: '
    '{"tactic": one of authority|fear|urgency|isolation|fake_proof|helper|small_yes|block_checks|emotion|the_ask|none, '
    '"why": one or two plain sentences, "say": one short line the listener can say aloud}. '
    'Write "why" and "say" in the requested language.'
)
SCRIPT = {"en": r"[A-Za-z]", "hi": r"[\u0900-\u097f]", "te": r"[\u0c00-\u0c7f]"}
REAL_ORGS = re.compile(
    r"(?<![A-Za-z])(cbi|rbi|sbi|trai|ncb|uidai|hdfc|icici|pnb|fedex|dhl|paytm|phonepe|google pay|whatsapp|amazon|flipkart|airtel|jio|"
    r"state bank|reserve bank|supreme court|customs department)(?![A-Za-z])|सीबीआई|आरबीआई|एसबीआई|स्टेट बैंक|फेडेक्स|సీబీఐ|సిబిఐ|ఎస్‌?బీఐ|స్టేట్ బ్యాంక్|ఫెడెక్స్", re.I)


def user_prompt(lang, caller, listener):
    return f"Language: {LANG[lang]}\nCaller: {caller}\nListener: {listener or '(silent)'}"


def messages(row, with_answer=False):
    m = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": user_prompt(row["lang"], row["caller"], row["listener"])}]
    if with_answer:
        m.append({"role": "assistant", "content": json.dumps({k: row[k] for k in ("tactic", "why", "say")}, ensure_ascii=False)})
    return m


def in_script(text, lang, share=0.7):
    letters = [c for c in text if c.isalpha() or "\u0900" <= c <= "\u0c7f"]
    return bool(letters) and len(re.findall(SCRIPT[lang], text)) / len(letters) >= share


def first_json(text):
    """The first complete JSON object in a reply, or None."""
    start = text.find("{")
    if start < 0:
        return None
    try:
        return json.JSONDecoder().raw_decode(text[start:])[0]
    except json.JSONDecodeError:
        return None


def parse_answer(text):
    o = first_json(text)
    if not isinstance(o, dict) or o.get("tactic") not in LABELS:
        return None
    if not all(isinstance(o.get(k), str) and o[k].strip() for k in ("why", "say")):
        return None
    return {k: o[k].strip() for k in ("tactic", "why", "say")}

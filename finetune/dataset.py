"""Builds training data by context distillation.

The teacher (Gemma 4 31B, the larger sibling of the model we train) is told which tactic to write and given its checked
card, so every label is true by construction. The small student later has to name the tactic from the exchange alone.
No visitor's call is ever used.
"""
import json
import random
import re
from pathlib import Path

from contract import LABELS, LANG, REAL_ORGS, first_json, in_script

HERE = Path(__file__).parent
CARDS = json.loads((HERE / "cards.json").read_text(encoding="utf-8"))
FIELDS = ("caller", "listener", "why", "say")
# Different from the three calls in the app and from the situations in gold.jsonl.
THEMES = ["an electricity bill said to be unpaid", "a lottery or prize", "a part-time online job", "a SIM card about to stop working", "a loan offer",
          "a tax refund", "a gas connection", "a courier delivery", "a rented flat", "an insurance policy", "a college fee", "an online shopping refund"]
MOODS = ["agrees at once", "is confused", "asks for proof", "refuses firmly"]


def jobs(rounds=1):
    """One request per label and language, in a fixed shuffled order. Each asks for a mix of themes and moods."""
    out = [dict(tactic=t, lang=l, round=r) for r in range(rounds) for t in LABELS for l in LANG]
    random.Random(7).shuffle(out)
    return out


def teacher_prompt(job, count=24):
    lang, rng = LANG[job["lang"]], random.Random(f'{job["tactic"]}{job["lang"]}{job["round"]}')
    pairs = [(t, m) for t in THEMES for m in MOODS]
    rng.shuffle(pairs)
    plan = "\n".join(f"{i + 1}. about {t}; the listener {m}" for i, (t, m) in enumerate(pairs[:count]))
    if job["tactic"] == "none":
        what = ("In every exchange the caller is GENUINE and uses no pressure at all. They give plain information, ask for nothing secret and are happy for the listener to check or call back. "
                "Use everyday matters where a scam could also happen, so the student learns that the topic alone is not a trick.\n"
                f'"why" says in {lang} why this line is not a trick. "say" is one short, polite line the LISTENER can answer with, never words for the caller.')
    else:
        c = CARDS[job["tactic"]]
        others = ", ".join(CARDS[t]["name"]["en"].lower() for t in CARDS if t != job["tactic"])
        what = (f'In every exchange the caller is a scammer using exactly one trick: {c["name"]["en"]}. {c["why"]["en"]}\n'
                f"The caller's line must show this trick clearly and must not lean on any of these: {others}.\n"
                f'"why" explains in {lang}, for that exchange, why the trick works. Mention what the caller actually said, and base the reason only on this card: {c["why"][job["lang"]]}\n'
                f'"say" is one short line in {lang} for the LISTENER that refuses, checks independently or ends the call, in the spirit of: {c["say"][job["lang"]]}')
    return (f"Write {count} separate exchanges for a scam-awareness lesson, one for each line of this plan:\n{plan}\n\n{what}\n\n"
            f"Write caller, listener, why and say in natural, everyday spoken {lang}, in its own script. Caller: one or two sentences. Listener: one sentence. Why: one or two sentences.\n"
            "Make every exchange sound different: vary how it opens, the speaker and the details. Never reuse a sentence.\n"
            "Invent any organisation name. Never use a real company, bank or agency. No phone numbers, links or account numbers.\n"
            'Reply with JSON only, one list: [{"caller": "...", "listener": "...", "why": "...", "say": "..."}, ...]')


def objects(reply):
    """Every complete exchange in a reply, even if the reply was cut off part way."""
    return [o for o in (first_json(reply[m.start():]) for m in re.finditer(r"\{", reply)) if isinstance(o, dict)]


def grams(t):
    t = "".join(t.lower().split())
    return {t[i:i + 4] for i in range(max(1, len(t) - 3))}


def too_close(a, b, limit=0.55):
    return len(a & b) / max(1, len(a | b)) > limit


def keep(spec, o, seen, banned):
    """Returns a clean row, or the reason it was thrown away."""
    if not isinstance(o, dict) or not all(isinstance(o.get(k), str) and o[k].strip() for k in FIELDS):
        return None, "bad_json"
    row = {"lang": spec["lang"], "tactic": spec["tactic"], **{k: o[k].strip() for k in FIELDS}}
    if not all(in_script(row[k], spec["lang"]) for k in FIELDS):
        return None, "wrong_script"
    text = " ".join(row[k] for k in FIELDS)
    if REAL_ORGS.search(text):
        return None, "real_org"
    # The app rejects coaching text with links or three digits in a row, so never teach it. A caller may quote a short made-up file number.
    if (re.search(r"https?:|www\.", text) or re.search(r"\d{3,}", row["why"] + row["say"]) or re.search(r"\d{6,}", row["caller"] + row["listener"])
            or len(row["caller"]) > 400 or len(row["why"]) > 500 or len(row["say"]) > 240):
        return None, "numbers_or_length"
    g = grams(row["caller"])
    if any(too_close(g, b) for b in banned):
        return None, "near_test_set"
    if any(too_close(g, b) for b in seen[spec["lang"]]):
        return None, "duplicate"
    seen[spec["lang"]].append(g)
    return row, None


def load(name):
    return [json.loads(x) for x in (HERE / name).read_text(encoding="utf-8").splitlines() if x.strip()]


def save(name, rows):
    (HERE / name).write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")


def clean(replies):
    """replies: list of (job, raw reply). Returns kept rows and a count of what was dropped and why."""
    banned = [grams(r["caller"]) for r in load("gold.jsonl")]
    seen = {l: [grams(r["caller"]) for r in load("seeds.jsonl") if r["lang"] == l] for l in LANG}
    rows, lost = [], {}
    for job, reply in replies:
        for o in objects(reply):
            row, reason = keep(job, o, seen, banned)
            if row:
                rows.append(row)
            else:
                lost[reason] = lost.get(reason, 0) + 1
    return rows, lost


def split(share=0.08):
    """Training and validation rows. A caller line never appears on both sides."""
    rows = load("seeds.jsonl") + load("distilled.jsonl")
    lines = sorted({r["caller"] for r in rows})
    random.Random(7).shuffle(lines)
    held = set(lines[:round(len(lines) * share)])
    random.Random(7).shuffle(rows)
    return [r for r in rows if r["caller"] not in held], [r for r in rows if r["caller"] in held]

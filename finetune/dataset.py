"""Builds training data by context distillation.

The teacher (the same open Gemma model) is told which tactic to write and given its checked card, so every label is
true by construction. The student later has to do it from the exchange alone. No visitor's call is ever used.
"""
import itertools
import json
import random
from pathlib import Path

from contract import LABELS, LANG, REAL_ORGS, first_json, in_script, parse_answer

HERE = Path(__file__).parent
CARDS = json.loads((HERE / "cards.json").read_text(encoding="utf-8"))
# Different from the three calls in the app and from the situations in gold.jsonl.
THEMES = ["an electricity bill said to be unpaid", "a lottery or prize", "a part-time online job", "a SIM card about to stop working", "a loan offer",
          "a tax refund", "a gas connection", "a courier delivery", "a rented flat", "an insurance policy", "a college fee", "an online shopping refund"]
MOODS = ["agrees at once", "is confused", "asks for proof", "refuses firmly"]


def specs():
    """Every label x theme x mood x language, shuffled the same way each time."""
    out = [dict(tactic=t, theme=th, mood=m, lang=l) for t, th, m, l in itertools.product(LABELS, THEMES, MOODS, LANG)]
    random.Random(7).shuffle(out)
    return out


def teacher_prompt(s):
    lang = LANG[s["lang"]]
    if s["tactic"] == "none":
        job = ("The caller is GENUINE and uses no pressure at all: they give plain information, ask for nothing secret, and are happy for the listener to check or call back. "
               f'"why" says in {lang} why this line is not a trick. "say" is a sensible polite reply.')
    else:
        c = CARDS[s["tactic"]]
        job = (f'The caller is a scammer using exactly one trick: {c["name"]["en"]}. {c["why"]["en"]}\n'
               f'"why" explains in {lang}, for this exchange, why the trick works. Base it only on this card: {c["why"][s["lang"]]}\n'
               f'"say" is one short line in {lang} that refuses, checks independently or ends the call, in the spirit of: {c["say"][s["lang"]]}')
    return (f"Write one exchange from a scam-awareness lesson about {s['theme']}.\n{job}\nThe listener {s['mood']}.\n"
            f"Write caller, listener, why and say in natural spoken {lang}, in its own script. Caller: one or two sentences. Listener: one sentence.\n"
            "Invent any organisation name. Never use a real company, bank or agency. No phone numbers, links or account numbers.\n"
            'Reply with JSON only: {"caller": "...", "listener": "...", "why": "...", "say": "..."}')


def grams(t):
    t = "".join(t.lower().split())
    return {t[i:i + 4] for i in range(max(1, len(t) - 3))}


def too_close(a, b, limit=0.55):
    return len(a & b) / max(1, len(a | b)) > limit


def keep(spec, reply, seen, banned):
    """Returns a clean row, or the reason it was thrown away."""
    o = first_json(reply)
    if not isinstance(o, dict) or not all(isinstance(o.get(k), str) and o[k].strip() for k in ("caller", "listener", "why", "say")):
        return None, "bad_json"
    row = {"lang": spec["lang"], "tactic": spec["tactic"], **{k: o[k].strip() for k in ("caller", "listener", "why", "say")}}
    if not all(in_script(row[k], spec["lang"]) for k in ("caller", "listener", "why", "say")):
        return None, "wrong_script"
    text = " ".join(row[k] for k in ("caller", "listener", "why", "say"))
    if REAL_ORGS.search(text):
        return None, "real_org"
    if sum(c.isdigit() for c in text) > 8 or "http" in text or len(row["caller"]) > 400 or len(row["why"]) > 500:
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


def build(generate, limit=None, batch=16, out="train.jsonl"):
    """generate: list of prompts -> list of replies."""
    banned = [grams(r["caller"]) for r in load("gold.jsonl")]
    seen = {l: [] for l in LANG}
    rows = [r for r in load("seeds.jsonl") if not any(too_close(grams(r["caller"]), b) for b in banned)]
    lost = {}
    todo = specs()[:limit]
    for i in range(0, len(todo), batch):
        part = todo[i:i + batch]
        for s, reply in zip(part, generate([teacher_prompt(s) for s in part])):
            row, reason = keep(s, reply, seen, banned)
            if row:
                rows.append(row)
            else:
                lost[reason] = lost.get(reason, 0) + 1
        print(f"{min(i + batch, len(todo))}/{len(todo)}  kept {len(rows)}  dropped {lost}", flush=True)
    random.Random(7).shuffle(rows)
    (HERE / out).write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n", encoding="utf-8")
    return rows


assert parse_answer('{"tactic":"none","why":"a","say":"b"}')

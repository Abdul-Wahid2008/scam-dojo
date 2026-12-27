"""Prompt-only model against fine-tuned model on the same hand-written test set."""
import json
import random
import time
from collections import Counter
from pathlib import Path

from contract import LABELS, in_script, messages, parse_answer

HERE = Path(__file__).parent


def gold():
    return [json.loads(x) for x in (HERE / "gold.jsonl").read_text(encoding="utf-8").splitlines() if x.strip()]


def run(answer, rows=None):
    """answer: chat messages -> reply text."""
    out = []
    for r in rows or gold():
        t = time.time()
        raw = answer(messages(r))
        a = parse_answer(raw)
        out.append({"id": r["id"], "lang": r["lang"], "want": r["tactic"], "got": a["tactic"] if a else None, "valid": a is not None,
                    "script": bool(a) and in_script(a["why"], r["lang"]) and in_script(a["say"], r["lang"]), "seconds": time.time() - t, "raw": raw})
    return out


def macro_f1(res):
    scores = []
    for l in LABELS:
        tp = sum(r["want"] == l == r["got"] for r in res)
        n = sum(r["want"] == l for r in res) + sum(r["got"] == l for r in res)
        if n:
            scores.append(2 * tp / n)
    return sum(scores) / len(scores)


def summary(res):
    n = len(res)
    s = {"items": n, "tactic_accuracy": sum(r["want"] == r["got"] for r in res) / n, "macro_f1": macro_f1(res),
         "valid_answer": sum(r["valid"] for r in res) / n, "right_language": sum(r["script"] for r in res) / n,
         "false_alarms_on_genuine_calls": sum(r["want"] == "none" and r["got"] not in (None, "none") for r in res),
         "median_seconds": sorted(r["seconds"] for r in res)[n // 2]}
    for lang in ("te", "hi", "en"):
        part = [r for r in res if r["lang"] == lang]
        s[f"accuracy_{lang}"] = sum(r["want"] == r["got"] for r in part) / max(1, len(part))
    return s


def compare(base, tuned, rounds=5000):
    """Paired bootstrap: how much better is the tuned model, and could it be luck?"""
    a = {r["id"]: r["want"] == r["got"] for r in base}
    b = {r["id"]: r["want"] == r["got"] for r in tuned}
    ids, rng = sorted(a), random.Random(7)
    diffs = sorted(sum(b[i] - a[i] for i in rng.choices(ids, k=len(ids))) / len(ids) for _ in range(rounds))
    lo, hi = diffs[int(rounds * .025)], diffs[int(rounds * .975)]
    return {"gain": sum(b.values()) / len(ids) - sum(a.values()) / len(ids), "low95": lo, "high95": hi, "clear_win": lo > 0,
            "fixed": sum(b[i] and not a[i] for i in ids), "broken": sum(a[i] and not b[i] for i in ids)}


def report(base, tuned, path="results.json"):
    out = {"prompt_only": summary(base), "fine_tuned": summary(tuned), "difference": compare(base, tuned),
           "most_confused": Counter(f'{r["want"]} -> {r["got"]}' for r in tuned if r["want"] != r["got"]).most_common(5), "answers": {"prompt_only": base, "fine_tuned": tuned}}
    (HERE / path).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f'{"":32}{"prompt only":>12}{"fine-tuned":>12}')
    for k in out["prompt_only"]:
        print(f'{k:32}{out["prompt_only"][k]:12.2f}{out["fine_tuned"][k]:12.2f}')
    d = out["difference"]
    print(f'\nGain in accuracy {d["gain"]:+.2f}, 95% range {d["low95"]:+.2f} to {d["high95"]:+.2f}. ' + ("A clear win." if d["clear_win"] else "NOT a clear win: do not claim one."))
    return out

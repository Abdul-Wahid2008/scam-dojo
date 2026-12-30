"""Prompt-only model against fine-tuned model on the same hand-written test set."""
import json
import random
from collections import Counter
from pathlib import Path

from contract import LABELS, in_script, messages, parse_answer

HERE = Path(__file__).parent


def gold():
    return [json.loads(x) for x in (HERE / "gold.jsonl").read_text(encoding="utf-8").splitlines() if x.strip()]


def run(answer, rows=None, batch=1):
    """answer: a list of chats -> a list of reply texts."""
    out, rows = [], rows or gold()
    for i in range(0, len(rows), batch):
        part = rows[i:i + batch]
        for r, raw in zip(part, answer([messages(r) for r in part])):
            a = parse_answer(raw)
            out.append({"id": r["id"], "family": r["family"], "lang": r["lang"], "want": r["tactic"], "got": a["tactic"] if a else None, "valid": a is not None,
                        "script": bool(a) and in_script(a["why"], r["lang"]) and in_script(a["say"], r["lang"]), "raw": raw})
        print(f"{len(out)}/{len(rows)}", end="  ", flush=True)
    print()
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
         "scams_called_genuine": sum(r["want"] != "none" and r["got"] == "none" for r in res)}
    for lang in ("te", "hi", "en"):
        part = [r for r in res if r["lang"] == lang]
        s[f"accuracy_{lang}"] = sum(r["want"] == r["got"] for r in part) / max(1, len(part))
    return s


def compare(base, tuned, rounds=5000):
    """Paired bootstrap: how much better is the tuned model, and could it be luck?

    Items written as translations of one idea share a family and are drawn together, because three
    versions of one question are not three independent questions.
    """
    a = {r["id"]: r["want"] == r["got"] for r in base}
    b = {r["id"]: r["want"] == r["got"] for r in tuned}
    if a.keys() != b.keys():
        raise ValueError("the two runs did not answer the same items")
    fam = {}
    for r in base:
        fam.setdefault(r["family"], []).append(b[r["id"]] - a[r["id"]])
    groups, rng, diffs = [(sum(v), len(v)) for v in fam.values()], random.Random(7), []
    for _ in range(rounds):
        pick = rng.choices(groups, k=len(groups))
        diffs.append(sum(s for s, _ in pick) / sum(n for _, n in pick))
    diffs.sort()
    lo, hi = diffs[int(rounds * .025)], diffs[int(rounds * .975)]
    return {"gain": (sum(b.values()) - sum(a.values())) / len(a), "low95": lo, "high95": hi, "clear_win": lo > 0,
            "fixed": sum(b[i] and not a[i] for i in a), "broken": sum(a[i] and not b[i] for i in a)}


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

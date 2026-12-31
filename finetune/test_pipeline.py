"""Checks the data and scoring code with fake models, no GPU needed. Run: python3 test_pipeline.py"""
import json
import tempfile
from collections import Counter
from pathlib import Path

import dataset
import evaluate
from contract import LABELS, in_script, parse_answer

g = evaluate.gold()
assert Counter(r["tactic"] for r in g) == {l: 3 for l in LABELS}
assert all(in_script(r["caller"], r["lang"]) and in_script(r["listener"], r["lang"]) for r in g)
seeds = dataset.load("seeds.jsonl")
assert all(parse_answer(json.dumps(s, ensure_ascii=False)) for s in seeds)
assert not [1 for r in g for s in seeds if dataset.too_close(dataset.grams(r["caller"]), dataset.grams(s["caller"]))], "test set overlaps the seeds"

say = {"te": "నేను ఫోన్ పెట్టేస్తున్నాను", "hi": "मैं फ़ोन रख रहा हूँ", "en": "I am hanging up"}
seen, spec = {l: [] for l in say}, {"lang": "te", "tactic": "fear"}
good = {"caller": "మీ కరెంటు ఈ రాత్రికి ఆగిపోతుంది అండి", "listener": "అయ్యో", "why": "భయపెడుతున్నారు", "say": say["te"]}
J = lambda **k: json.dumps({**good, **k}, ensure_ascii=False)
assert dataset.keep(spec, "Sure! " + J(), seen, [])[0]["tactic"] == "fear"
assert dataset.keep(spec, J(), seen, [])[1] == "duplicate"
assert dataset.keep(spec, J(caller="Your power stops tonight"), seen, [])[1] == "wrong_script"
assert dataset.keep(spec, J(caller="మేము SBI నుంచి మాట్లాడుతున్నాం అండి వినండి"), seen, [])[1] == "real_org"
assert dataset.keep(spec, "no json", seen, [])[1] == "bad_json"
assert dataset.keep(spec, J(), {l: [] for l in say}, [dataset.grams(good["caller"])])[1] == "near_test_set"

want = {(r["caller"]): r for r in g}
def model(right):
    def f(m):
        r = next(r for c, r in want.items() if c in m[1]["content"])
        ok = r["id"] % 10 < right
        return json.dumps({"tactic": r["tactic"] if ok else "fear", "why": say[r["lang"]], "say": say[r["lang"]]}, ensure_ascii=False)
    return f
evaluate.HERE = Path(tempfile.mkdtemp())
G = lambda f: evaluate.run(f, g)
out = evaluate.report(G(model(4)), G(model(9)))
assert out["difference"]["clear_win"] and out["fine_tuned"]["valid_answer"] == 1
assert not evaluate.compare(G(model(5)), G(model(5)))["clear_win"]
assert evaluate.summary(G(lambda m: "I cannot"))["valid_answer"] == 0
print("pipeline checks passed;", len(seeds), "seeds,", len(g), "test items,", len(dataset.specs()), "possible prompts")

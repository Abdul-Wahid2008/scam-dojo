"""Checks the data and scoring code with fake models, no GPU needed. Run: python3 test_pipeline.py"""
import json
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

import dataset
import evaluate
from contract import LABELS, LANG, in_script, parse_answer

g = evaluate.gold()
assert Counter((r["lang"], r["tactic"]) for r in g) == {(l, t): 3 for l in LANG for t in LABELS}
assert len({r["id"] for r in g}) == len(g) and all(r["family"] for r in g)
assert all(in_script(r["caller"], r["lang"]) and in_script(r["listener"], r["lang"]) for r in g)
train_rows = dataset.load("seeds.jsonl") + dataset.load("distilled.jsonl")
assert all(parse_answer(json.dumps(s, ensure_ascii=False)) for s in train_rows)
gold_grams = [dataset.grams(r["caller"]) for r in g]
assert not [1 for a in gold_grams for s in train_rows if dataset.too_close(a, dataset.grams(s["caller"]))], "test set overlaps the training data"
fit, held = dataset.split()
assert held and len(fit) + len(held) == len(train_rows) and not {r["caller"] for r in fit} & {r["caller"] for r in held}

say = {"te": "నేను ఫోన్ పెట్టేస్తున్నాను", "hi": "मैं फ़ोन रख रहा हूँ", "en": "I am hanging up"}
seen, spec = {l: [] for l in say}, {"lang": "te", "tactic": "fear"}
good = {"caller": "మీ కరెంటు ఈ రాత్రికి ఆగిపోతుంది అండి", "listener": "అయ్యో", "why": "భయపెడుతున్నారు", "say": say["te"]}
assert dataset.keep(spec, good, seen, [])[0]["tactic"] == "fear"
assert dataset.keep(spec, good, seen, [])[1] == "duplicate"
assert dataset.keep(spec, {**good, "caller": "Your power stops tonight"}, seen, [])[1] == "wrong_script"
assert dataset.keep(spec, {**good, "caller": "మేము SBI నుంచి మాట్లాడుతున్నాం అండి వినండి"}, seen, [])[1] == "real_org"
assert dataset.keep(spec, {"caller": "x"}, seen, [])[1] == "bad_json"
assert dataset.keep(spec, good, {l: [] for l in say}, [dataset.grams(good["caller"])])[1] == "near_test_set"
two = json.dumps([good, good], ensure_ascii=False)
assert len(dataset.objects("```json\n" + two + "\n```")) == 2 and len(dataset.objects(two[:-20])) == 1

want = {r["caller"]: r for r in g}
def model(right):
    def one(m):
        r = next(r for c, r in want.items() if c in m[1]["content"])
        ok = r["id"] % 10 < right
        return json.dumps({"tactic": r["tactic"] if ok else "fear", "why": say[r["lang"]], "say": say[r["lang"]]}, ensure_ascii=False)
    return lambda chats: [one(m) for m in chats]
evaluate.HERE = Path(tempfile.mkdtemp())
G = lambda f: evaluate.run(f, g, batch=8)
out = evaluate.report(G(model(4)), G(model(9)))
assert out["difference"]["clear_win"] and out["fine_tuned"]["valid_answer"] == 1
assert not evaluate.compare(G(model(5)), G(model(5)))["clear_win"]
assert evaluate.summary(G(lambda chats: ["I cannot"] * len(chats)))["valid_answer"] == 0
subprocess.run([sys.executable, str(Path(__file__).parent / "build_notebook.py"), "--check"], check=True)
print("pipeline checks passed;", len(train_rows), "training rows,", len(g), "test items")

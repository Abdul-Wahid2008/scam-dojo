"""Asks the teacher for training exchanges through OpenRouter and writes distilled.jsonl.

  OPENROUTER_API_KEY=... python3 finetune/generate.py --max 20

Raw replies are kept in raw_replies.jsonl (not in git), so a run can stop at the daily limit and carry on the next day.
"""
import argparse
import json
import os
import time
import urllib.error
import urllib.request
from collections import Counter

import dataset

RAW = dataset.HERE / "raw_replies.jsonl"


def ask(prompt, model):
    req = urllib.request.Request("https://openrouter.ai/api/v1/chat/completions", method="POST",
                                 headers={"content-type": "application/json", "authorization": f'Bearer {os.environ.get("OPENROUTER_API_KEY", "none")}'},
                                 data=json.dumps({"model": model, "temperature": 0.9, "top_p": 0.95, "max_tokens": 12000, "reasoning": {"enabled": False},
                                                  "messages": [{"role": "user", "content": prompt}]}).encode())
    with urllib.request.urlopen(req, timeout=240) as res:
        body = json.load(res)
    if "choices" not in body:
        raise RuntimeError(json.dumps(body)[:300])
    return body["choices"][0]["message"]["content"] or ""


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--max", type=int, default=20, help="requests to spend in this run")
    p.add_argument("--rounds", type=int, default=1)
    p.add_argument("--model", default="google/gemma-4-31b-it:free")
    p.add_argument("--part", default="0/1", help="split the work between two runs: 0/2 and 1/2")
    a = p.parse_args()
    part, parts = map(int, a.part.split("/"))
    done = [json.loads(x) for x in RAW.read_text(encoding="utf-8").splitlines()] if RAW.exists() else []
    have = {json.dumps(d["job"], sort_keys=True) for d in done}
    spent = 0
    for job in dataset.jobs(a.rounds)[part::parts]:
        if json.dumps(job, sort_keys=True) in have:
            continue
        if spent >= a.max:
            break
        t, reply = time.time(), None
        for wait in [10] * 11 + [0]:
            try:
                reply = ask(dataset.teacher_prompt(job), a.model)
                break
            except (urllib.error.URLError, RuntimeError, TimeoutError) as e:
                detail = e.read().decode()[:300] if isinstance(e, urllib.error.HTTPError) else str(e)
                if "per-day" in detail:
                    raise SystemExit(f"Daily limit reached. Run this again tomorrow; {len(done)} replies are saved.\n{detail}")
                print("busy", job["lang"], job["tactic"], detail[:120], flush=True)
                time.sleep(wait)
        if reply is None:
            continue
        spent += 1
        got = len(dataset.objects(reply))
        print(job["lang"], job["tactic"], got, f"{time.time() - t:.0f}s", flush=True)
        if got:
            done.append({"job": job, "model": a.model, "reply": reply})
            with RAW.open("a", encoding="utf-8") as f:
                f.write(json.dumps(done[-1], ensure_ascii=False) + "\n")
    done = [json.loads(x) for x in RAW.read_text(encoding="utf-8").splitlines()] if RAW.exists() else []  # another run may have added some
    rows, lost = dataset.clean([(d["job"], d["reply"]) for d in done])
    dataset.save("distilled.jsonl", rows)
    print(len(rows), "rows kept, dropped", lost, dict(Counter(r["lang"] for r in rows)), dict(Counter(r["tactic"] for r in rows)))


if __name__ == "__main__":
    main()

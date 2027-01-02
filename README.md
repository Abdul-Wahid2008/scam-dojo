# Scam Dojo
Scam Dojo lets you practise handling scam calls. You answer a live call from an AI scammer in Telugu, Hindi or English, and it responds to what you say. Afterwards you see the moment you were hooked, why it worked and what to say instead, and you can try again from there.

**[Try the online demo](https://abdul-wahid2008.github.io/scam-dojo/)**. It needs no key or microphone. You can hear a recorded AI call and take pre-written calls in all three languages. The live AI caller runs on your own computer, with the steps below.

![The replay stops at the reply that hooked the visitor and shows what a refusal would have scored](docs/images/hooked-moment.png)

The full app runs on one laptop, for one visitor at a time, with a second screen for the crowd.

## What works today
| Part | State on 2 January 2027 |
|---|---|
| AI caller that speaks and adapts, in three languages | Run for real with typed replies |
| Live voice link | Spoke the opening line in all three languages on a laptop |
| AI coach, with quotes checked against the call | Run for real |
| Replay, what-if score, try again, compare two tries | Done |
| Pre-written calls that work offline | Done |
| Speaking to the caller through the microphone | Built, not yet tested with the real AI |
| Fine-tuned coach | Data and notebook ready, training not yet run |
| Native-speaker check of the Telugu and Hindi | Not done yet |

## Start it
You need [Node.js 22 or newer](https://nodejs.org) and Chrome.
```
npm run setup
cp .env.example .env      # Windows: copy .env.example .env
                          # then put your OpenRouter or Gemini key in .env
npm run doctor            # checks the key, the models and a real spoken line in each language
npm start                 # open http://127.0.0.1:8080
```
Without a key it still works in backup mode: tap replies, no microphone, no internet.

A free Google key covers everything, within daily limits; Google may use free-tier audio to improve its products. With an OpenRouter key and no paid credit, the caller really speaks but you can only answer by typing: OpenRouter needs at least $0.50 of balance before it accepts microphone sound, and more for a live link. $5 covers a day of testing.

## How it works
```
 visitor's voice                                   crowd screen (same laptop)
      |                                                    ^
      v                                                    | grip, trick, last line
 [ browser ] <-- audio, turns, grip --> [ our server ] ----+
                                          |   |   |
        1 voice actor (Gemini Live) <-----+   |   +-----> 4 coach: fine-tuned Gemma 4, or Gemini
          hears and speaks directly           |             writes the debrief from tactic cards;
                    ^                         v             every quote is checked against the call
                    |                 2 director (fast Gemini)
                    +-- next trick -----  labels each turn, picks the next trick
                                          from cards found by retrieval
                                              |
                                              v
                                      3 grip meter: plain code, fixed weights
```
| Part | Where |
|---|---|
| Tactic cards and their public sources | `shared/tactics.ts` |
| Calls, character cards, backup lines | `shared/scenarios.ts` |
| Retrieval (BM25 over words and character pieces) | `shared/retrieval.ts` |
| Grip meter and belts | `shared/grip.ts` |
| Replay: steps, what-if, comparing two tries | `shared/replay.ts`, `client/src/Replay.tsx` |
| Recorded AI call on the first screen | `scripts/record-call.ts`, `client/public/real-call/` |
| Telephone cord drawing | `client/src/coil.ts` |
| Safety filters | `shared/safety.ts` |
| Voice link, reconnecting | `server/ai.ts` (Google), `server/openrouter.ts`, `server/call.ts` |
| Second voice route, for networks that block live links | `server/turnvoice.ts` |
| Director, coach, prompts | `server/director.ts`, `server/coach.ts`, `server/prompts.ts` |
| Fine-tuning and evaluation | `finetune/` |

The voice actor has two routes. The live link is one speech-to-speech model. If it cannot open, the call carries on turn by turn: one model listens and writes the next line, the line is checked, and a speech model says it. In a small test in December 2026 (14 typed replies in three languages, free speech model) the second route began speaking roughly 1.3 to 1.5 seconds after the reply.

After the call, the conversation is drawn as a telephone cord that climbs and tightens as the caller's grip rises. The replay stops at the reply that hooked you and shows what a refusal would have scored there. You can step to any reply and try again from it; the first try stays on screen for comparison. In live calls you can replay the caller's lines. That audio stays in the browser's memory, and the visitor's voice is not kept.

The AI only labels each turn. The score comes from fixed weights in `shared/grip.ts`, so the same labels always give the same score.

## Fine-tuning
Only the coach is fine-tuned, not the scammer. Upload one file, `finetune/train_coach.ipynb`, to Google Colab, pick a free T4 GPU and choose Run all. It scores the untouched model, trains, and compares both on 99 test exchanges the model never saw, written by the project's AI assistant. Results go to the Drive folder `scam-dojo`, and a disconnected run carries on where it stopped.

- **Data.** Gemma 4 31B wrote 780 exchanges in three languages (`finetune/generate.py`), added to 135 taken from the app's own scripted calls. It is told which trick to use and given the matching card, so the labels are known in advance. Gemma 4 E4B then learns to name the trick without being told.
- **Untouched model.** Gemma 4 E4B (Q4_K_M, llama.cpp) named the right trick in 79 of the 99 exchanges on 30 December 2026, and called 4 of 9 genuine calls a trick (`finetune/baseline_llamacpp.json`). The notebook measures it again on its own GPU before training, and that run is the fair comparison.
- **Changing a file in `finetune/`?** Run `python3 finetune/build_notebook.py` afterwards. The notebook carries a copy of the files, and the tests fail if it is out of date.

To use the trained coach, turn its adapter into the llama.cpp format, load it on top of the normal model, and set `LOCAL_COACH_URL=http://127.0.0.1:8090` in `.env`:
```
python3 llama.cpp/convert_lora_to_gguf.py --base-model-id unsloth/gemma-4-E4B-it --outtype f16 --outfile coach-lora.gguf lora/
llama-server -m gemma-4-E4B-it-Q4_K_M.gguf --lora coach-lora.gguf --port 8090 -c 4096
```

## Tests
`npm test` (server, safety, scoring), `npm run test:browser` (the whole app in Chrome), `npm run test:online` (the online demo; run `npm run build:online` first), `python3 finetune/test_pipeline.py`. They use fake AI services, so they check the app itself and not the quality of the AI. `npm run doctor` tests the real models.

## Online demo
Every push to `main` builds the demo and publishes it with GitHub Pages (`.github/workflows/pages.yml`). It is a set of plain files: no server, no key and nothing to pay for. To replace the recorded call, start the app with a key and run `npm run record` with your typed replies. The current recording used free models on OpenRouter for the words and the voice, which are not the models the app uses by default.

See [docs/LAPTOP_TEST.md](docs/LAPTOP_TEST.md) for the first real test, [docs/DEMO.md](docs/DEMO.md) for the event and [docs/RISKS.md](docs/RISKS.md) for what can go wrong and what remains.

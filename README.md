# Scam Dojo
Scam Dojo lets you practise handling scam calls. You answer a live call from an AI scammer in Telugu, Hindi or English, and it responds to what you say. Afterwards you see the moment you were hooked, why it worked and what to say instead, and you can try again from there.

It runs on one laptop, for one visitor at a time, with a second screen for the crowd.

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
Open `finetune/train_coach.ipynb` in Google Colab with a free T4 GPU. It measures the untouched model, writes training data, trains, and compares both on 33 test exchanges the model never saw, written by the project's AI assistant. Only the coach is fine-tuned, not the scammer.

## Tests
`npm test` (server, safety, scoring), `npm run test:browser` (the whole app in Chrome), `python3 finetune/test_pipeline.py`. They use fake AI services, so they check the app itself and not the quality of the AI. `npm run doctor` tests the real models.

See [docs/LAPTOP_TEST.md](docs/LAPTOP_TEST.md) for the first real test, [docs/DEMO.md](docs/DEMO.md) for the event and [docs/RISKS.md](docs/RISKS.md) for what can go wrong and what remains.

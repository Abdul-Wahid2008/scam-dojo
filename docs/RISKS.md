# What could go wrong

## Closed, and tested automatically
| Risk | What stops it |
|---|---|
| Used to scam someone for real | No dialling, no custom scripts, three fixed scenes, call beep every 12 seconds, no recording or export. The fine-tuned model is a coach. |
| Impersonates a real organisation | Invented names in the prompt and a filter that cuts the audio and removes the text if a listed real name is spoken. On the turn-by-turn route the line is checked before it is spoken. |
| Caller asks for real details, or reads out the code itself | The actor is never told the code. Lines that ask for a birth date, Aadhaar, account or card number, or contain the code, are cut and replaced. |
| Visitor says a real number | Runs of 4 or more digits and email addresses are hidden before reaching any screen or the text models. |
| Visitor wants out | Red button, spoken "stop the simulation" in three languages, and a check for real distress. |
| Coach invents things | Only supplied cards may be used. False quotes, wrong language, links and long numbers are rejected; checked card text replaces them. |
| Internet or AI fails | If live links are blocked, the turn-by-turn route takes over. Three reconnect attempts, spare models, then backup calls that need no network. |
| Stolen quota | The key stays on the server. Local-only by default, PIN if opened up, other websites refused, time limit and daily limit. |

## Not closed. Say these if asked
- **OpenRouter's live voice route is an alpha.** It can change without notice, holds $0.50 per call, and is not open to every key. Keep a free Gemini key in `.env` as a spare: write `PROVIDER=google` to switch.
- **The voice still reaches Google**, through OpenRouter if that is the key in use. The number filter works on text. Audio of a real number spoken aloud has already gone to Google. The character card and consent page reduce this; they cannot prevent it.
- **Fish Audio may voice the caller** when no paid speech model answers. It receives only the caller's invented lines and a sample voice that was itself made by AI, never the visitor's words or voice.
- **A real name can be heard for a moment on the live link.** Text arrives alongside the sound, so the cut can come a fraction of a second late. The list covers common names, not every bank and police force.
- **Numbers spoken as words** ("nine eight four...") are not hidden.
- **The AI may still say something wrong.** The rules reduce this but do not rule it out. The host must listen in and be ready to hang up.
- **Age is self-declared.** Google's terms require adults for live AI. The host has to judge.
- **A scam call can upset people**, especially past victims. The consent page and a careful host help.
- **Practising is not proven protection.** Nobody has measured whether this app reduces losses. A before-and-after quiz would be a first step.
- **Grip is a teaching score**, with weights chosen by hand.
- **Telugu and Hindi text needs a native speaker's review** before the event.
- **The test set is small**: 99 exchanges, written by the project's AI assistant, not independent experts. The second 66 are 22 ideas in three languages, so the comparison counts related items together.
- **Google can change or retire models.** Run `npm run doctor` the day before.

# Running the demo

## The day before
- `npm run doctor` on the event laptop, on a phone hotspot. Every line should say ok.
- Take one full call in each language you will offer. Ask a native speaker to listen to the Telugu and Hindi.
- Turn Wi-Fi off and take one backup call.
- Use a paid-tier key for the event if you can. On the free tier Google may use the audio to improve its products and people may review it.

## Kit
Laptop and charger, wired headset with a microphone, HDMI cable, phone hotspot as a second connection.

## Set up
1. `npm start`, open the page in Chrome, allow the microphone.
2. Press **Open crowd screen** and drag that window to the projector. Set the display to Extend, not Duplicate. The visitor should not see the meter.
3. Leave replies on **Hold to talk**. In a noisy hall it stops the crowd from being heard.

## Four minutes with a visitor
1. "Would you like to be scammed, safely?" Let them read the consent page and tick it themselves.
2. Hand over the headset. Remind them they are Kiran Rao and the code is on the card.
3. Stay quiet and let the crowd watch the cord tighten.
4. Let the replay run; the crowd screen follows it. It stops at the hooked moment. Read it together, have them say the counter-line aloud, then press **Try again from here**.
5. The second replay shows both tries. Point at the gap.

Nobody at the table? Press **Hear a real AI call** on the first screen. It plays a recorded call with the caller's voice and needs no internet. **Watch a sample replay** is shorter and silent.

If anyone looks upset, press **Hang up** and tell them it was practice. Under 18: tap replies only.

## If something breaks
| You see | Do this |
|---|---|
| The live caller is not available | Press **Continue with tap replies**. Check the hotspot between visitors. |
| Microphone blocked | Click the icon by the address bar and allow it. Visitors can also type. |
| The caller does not hear them | Hold the button for the whole sentence. Check the headset is the default input. |
| Daily limit reached | Raise `MAX_CALLS_PER_DAY` in `.env` and restart. |

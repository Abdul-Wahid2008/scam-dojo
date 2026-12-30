# First real test on your laptop

This tests the microphone and the live voice. It needs a free Google key and about 15 minutes. Use [Node.js 22 or newer](https://nodejs.org), [Git](https://git-scm.com) and Chrome.

## 1. Get the key
Open https://aistudio.google.com/apikey, press **Create API key** and copy it. Never paste it into a chat.
On the free tier Google may use what you say to improve its products. Play Kiran Rao; do not say real details.

## 2. Install (PowerShell, once)
```
cd $HOME
git clone https://github.com/Abdul-Wahid2008/scam-dojo.git
cd scam-dojo
npm.cmd run setup
copy .env.example .env
notepad .env
```
In Notepad, put the key straight after `GEMINI_API_KEY=`, save, and close.

## 3. Check every model
```
npm.cmd run doctor
```
Send the whole printout to the build thread. It contains no key.

## 4. Take three calls
```
npm.cmd start
```
Open http://127.0.0.1:8080 in Chrome and wear a headset. Take one call each in Telugu, Hindi and English, holding the button while you speak. Then press Ctrl+C in PowerShell and send the lines that contain `call_done`, `voice_open` or `voice_failed`. They hold timings, not words.

Also note for each call: did it understand you, did the voice sound natural, did anything feel slow or wrong?

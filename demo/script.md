# GhostSignal demo video script

Target length: about 2:40 (hard limit 3:00). Narration is in `narration.json`; the generated clips are in `voiceover/`, one file per scene, so each clip can be lined up with its footage.

## Before recording

- Confirm the app works end to end: a check on the "Parcel fee" sample must finish with a verdict, and the status bar must say **Gemini Nano ready**. Scenes 3 and 5 claim on-device inference, so don't record them on a machine without Nano.
- Run each sample once beforehand so the model is warm.
- Chrome at 100% zoom, window about 1280×800, no other tabs or bookmarks bar visible.
- Clear the history panel (History → Clear) so it starts empty.

## Scenes

| # | Time | On screen | Clip |
| --- | --- | --- | --- |
| 1 | 0:00–0:14 | The app with the **"Hi Mum"** sample pasted in the box, not yet checked. Slow zoom on the text. | `01-hook` |
| 2 | 0:14–0:30 | The home screen with the "How GhostSignal keeps it private" card. | `02-problem` |
| 3 | 0:30–0:55 | Point at the **Gemini Nano ready** chip. Click **Parcel fee** → **Check message**. Let the steps run, then scroll through the verdict, the tactics and **What left this device: Nothing.** | `03-on-device` |
| 4 | 0:55–1:30 | Click **Changed bank details** → **Check message**. Show the **Deeper privacy scan** and **Cloud second opinion** steps, then the placeholders in the sent text and the hidden-details table (click **Show values**). | `04-escalation` |
| 5 | 1:30–1:47 | DevTools (F12) → Network → **Offline**. The offline banner appears. Click **"Hi Mum"** → **Check message**. Result arrives with "On device". | `05-offline` |
| 6 | 1:47–2:05 | Firebase console → Remote Config → edit `threat_patterns_version` (and add a pattern) → **Publish**. Cut to the app: the toast "New scam patterns arrived…" and the flashing patterns chip. | `06-remote-config` |
| 7 | 2:05–2:30 | The History panel with the saved checks, expand one to show the redacted text. End on the logo and the repo URL. | `07-close` |

## Matching the narration to what really happens

The video must show the real app, so the narration has to match the results on screen.

- **Scene 3:** if the parcel sample doesn't come back as "Likely scam", change the line and regenerate the clip.
- **Scene 4:** the line "Gemini Nano isn't confident" is only true if the scan escalates by itself. If it doesn't, click **Get a cloud second opinion** and use `04-escalation-alt` instead.
- **Scene 5:** test the offline check before recording. If it fails, cut the scene and the first two sentences of its clip.

## Regenerating clips

Edit `narration.json`, then run:

```
python scripts/make_voiceover.py
```

# GhostSignal

A private scam and manipulation detector for Chrome. Paste a text, email or chat (or a screenshot) and GhostSignal tells you whether it looks like a scam, which pressure tactics it uses, and what to do next.

Messages are checked by **Gemini Nano on your device** first. Only unclear cases get a cloud second opinion, and the cloud only ever sees a copy with your personal details replaced by placeholders such as `[NAME_1]` or `[ACCOUNT_1]`. The app shows you exactly what left your device.

Built for #BuildHybridAI with the **Firebase AI Logic hybrid inference SDK**.

## Why

Scam messages ("Hi Mum, new number", parcel fees, fake job offers, changed bank details) target people who are least likely to ask for help, and the messages are private: few people want to upload a family chat or a bank email to an AI service. GhostSignal keeps the common case entirely local, free and offline-capable, and uses the cloud only where it adds accuracy, without the personal data.

## How hybrid inference is used

| Step | Where | Firebase AI Logic mode |
| --- | --- | --- |
| 1. Redact personal details and run scam patterns | Device (rules) | – |
| 2. First opinion on the redacted text | Gemini Nano if available, otherwise cloud Gemini | `PREFER_ON_DEVICE` |
| 3. Decide whether to escalate (low confidence, grey-zone risk, rules vs. AI disagreement, long text) | Device | thresholds from Remote Config |
| 4. Deeper privacy scan: Nano reads the raw text to find names and addresses the rules missed | Device only | `ONLY_ON_DEVICE` (throws instead of falling back, so raw text can't reach the cloud) |
| 5. Second opinion from a larger model on the fully redacted text | Cloud | standard cloud model |
| 6. Swap placeholders back for display | Device | – |

`response.inferenceSource` is used to report where each answer actually ran, and the "What left this device" panel lists every character sent to the cloud. Screenshots are read on device when Nano supports image input; otherwise the app asks before sending the image to the cloud.

The pipeline lives in [`src/lib/ai.ts`](src/lib/ai.ts).

## Other Firebase products

- **App Check** (reCAPTCHA Enterprise; debug token in development) protects the AI Logic calls.
- **Remote Config** delivers the scam phrase patterns, escalation thresholds and model names, with real-time updates: publish new patterns and open tabs pick them up within seconds.
- **Authentication** (anonymous) gives each person a private history.
- **Firestore** with offline persistence stores history. Only redacted text and verdicts are saved; rules in [`firestore.rules`](firestore.rules) restrict each user to their own documents and validate the shape.
- **Hosting** serves the app, with a service worker for offline use.

## Run it locally

Requirements: Node 20+, Chrome with the built-in Prompt API (check `chrome://on-device-internals`).

```bash
npm install
cp .env.example .env.local   # fill in your Firebase web config and reCAPTCHA site key
cp .firebaserc.example .firebaserc   # put your Firebase project ID in it
npm run dev                  # http://localhost:5173
npm test
```

Firebase console setup:

1. **AI Logic** → Get started → Gemini Developer API.
2. **Authentication** → Sign-in method → enable **Anonymous**.
3. **Firestore** → create a database, then deploy the rules: `npx firebase-tools deploy --only firestore`.
4. **App Check** → register the web app with reCAPTCHA Enterprise. In development the browser console prints a debug token; add it under App Check → Manage debug tokens (or set `VITE_APPCHECK_DEBUG_TOKEN`).
5. **Remote Config** (optional): `npm run rc:template && npx firebase-tools deploy --only remoteconfig`.

Deploy: `npm run deploy`.

## Project layout

```
src/lib/ai.ts           hybrid pipeline (Firebase AI Logic)
src/lib/redact.ts       local redaction and restore
src/lib/heuristics.ts   pattern and link checks
src/lib/verdict.ts      schemas, validation, escalation policy
src/lib/config.ts       Remote Config
src/lib/history.ts      Firestore history
src/components/         UI
tests/                  unit tests (redaction, patterns, routing)
```

## Limits

GhostSignal gives guidance, not certainty. Redaction is rule-based plus an on-device model pass and can miss unusual details, which is why the app shows exactly what was sent. When in doubt, contact the person or company through a channel you already trust.

## License

Apache 2.0. See [LICENSE](LICENSE).

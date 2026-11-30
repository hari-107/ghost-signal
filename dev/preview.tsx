// Design-review fixture: renders the result components with sample data so the layout can be
// screenshotted without live AI calls (node scripts/screenshot.mjs <dir>). Not part of the app build.
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/jetbrains-mono';
import '../src/styles.css';
import { HowItWorks, Pipeline, PrivacyPanel, VerdictCard } from '../src/components/Results';
import { HistoryPanel } from '../src/components/History';
import { StatusBar } from '../src/components/StatusBar';
import { redact } from '../src/lib/redact';
import { compilePatterns, scanSignals } from '../src/lib/heuristics';
import { SAMPLES } from '../src/lib/samples';
import defs from '../src/lib/threat-patterns.json';
import type { ScanResult, Step } from '../src/lib/ai';
import type { AppConfig } from '../src/lib/config';
import type { Verdict } from '../src/lib/verdict';

const input = SAMPLES.find((s) => s.id === 'invoice')!.text;
const patterns = compilePatterns(defs);
const redaction = redact(input);
const { signals, score } = scanSignals(input, patterns);

const verdict: Verdict = {
  verdict: 'scam',
  risk: 88,
  confidence: 0.9,
  category: 'invoice_fraud',
  summary: 'This looks like payment redirection fraud: a "supplier" says their bank details changed and asks you to pay a new account before a deadline.',
  advice: [
    'Do not pay the new account yet.',
    'Call the supplier on a number you already have, not one from this email.',
    'Forward the email to your finance or IT team.',
  ],
  tactics: [
    { type: 'account_change', quote: 'our banking details have changed', why: 'Changing bank details by email is the classic sign of invoice fraud.' },
    { type: 'urgency', quote: 'due Friday', why: 'A deadline pushes you to pay before you check.' },
    { type: 'authority', quote: 'following our annual audit', why: 'An official-sounding reason makes the change feel routine.' },
  ],
};
const first: Verdict = { ...verdict, verdict: 'suspicious', risk: 58, confidence: 0.62, summary: 'Possibly a scam.' };

const result: ScanResult = {
  input,
  final: verdict,
  finalRedacted: verdict,
  first: { verdict: first, source: 'on_device', engine: 'Gemini Nano', ms: 1840 },
  second: { verdict: { ...verdict, agrees: false }, source: 'in_cloud', engine: 'Gemini 3.6 Flash', ms: 2310 },
  escalation: { reasons: ['Low confidence (62% < 75%)'], ran: true },
  redaction,
  signals,
  signalScore: score,
  sentToCloud: [redaction.text],
  device: 'available',
  truncated: false,
  totalMs: 4420,
};

const steps: Step[] = [
  { id: 'rules', title: 'Hide personal details and check patterns', status: 'done', where: 'device', engine: 'Pattern rules', ms: 3, detail: `${redaction.items.length} personal details hidden, ${signals.length} warning sign found` },
  { id: 'triage', title: 'First opinion', status: 'done', where: 'device', engine: 'Gemini Nano', ms: 1840, detail: 'Suspicious, risk 58, 62% confident' },
  { id: 'privacy', title: 'Deeper privacy scan', status: 'done', where: 'device', engine: 'Gemini Nano', ms: 260, detail: 'Gemini Nano found nothing else to hide' },
  { id: 'expert', title: 'Cloud second opinion', status: 'done', where: 'cloud', engine: 'Gemini 3.6 Flash', ms: 2310, detail: 'Changed the verdict to scam' },
  { id: 'restore', title: 'Put your details back', status: 'done', where: 'device', engine: 'Local', ms: 1, detail: 'Tokens swapped back on this device' },
];

const cfg: AppConfig = {
  patterns,
  patternsVersion: 'builtin-2026.11',
  patternsSource: 'remote',
  escalation: { minConfidence: 0.75, riskLow: 35, riskHigh: 70 },
  triageModel: 'gemini-3.5-flash-lite',
  expertModel: 'gemini-3.6-flash',
  maxDeviceChars: 4000,
};

const now = Date.now();
const history = [
  { id: 'a', createdAt: new Date(now - 60_000), verdict: 'scam' as const, risk: 88, summary: verdict.summary, tactics: ['account_change', 'urgency'], redactedText: redaction.text, route: { triage: 'on_device', expert: true }, sentChars: redaction.text.length, withheld: redaction.items.length },
  { id: 'b', createdAt: new Date(now - 600_000), verdict: 'safe' as const, risk: 4, summary: 'An ordinary message from a friend running late. Nothing unusual is asked.', tactics: [], redactedText: 'Hey! Running about 10 mins late…', route: { triage: 'on_device', expert: false }, sentChars: 0, withheld: 1 },
  { id: 'c', createdAt: new Date(now - 3_600_000), verdict: 'suspicious' as const, risk: 52, summary: 'A landlord pushing you to sign and pay a deposit tonight without advice.', tactics: ['scarcity', 'urgency'], redactedText: '…', route: { triage: 'on_device', expert: false }, sentChars: 0, withheld: 0 },
];

const noop = () => {};

function Preview() {
  return (
    <div className="app">
      <header className="top">
        <div className="top-inner">
          <a className="brand" href="/">
            <img src="/icon.svg" alt="" width={32} height={32} />
            <span className="brand-name">GhostSignal</span>
          </a>
          <StatusBar device="available" download={null} onDownload={noop} online policy="auto" onPolicy={noop} cfg={cfg} patternsFlash={false} />
        </div>
      </header>
      <div className="layout">
        <main className="main">
          <div className="results">
            <VerdictCard result={result} canAskCloud busy={false} onSecondOpinion={noop} />
            <Pipeline steps={steps} totalMs={result.totalMs} />
            <PrivacyPanel result={result} />
            <HowItWorks />
          </div>
        </main>
        <aside className="side">
          <HistoryPanel entries={history} ready failed={false} onDelete={noop} onClear={noop} />
        </aside>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Preview />);

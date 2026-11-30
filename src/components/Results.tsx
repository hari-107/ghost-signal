import { useState, type ComponentType, type SVGProps } from 'react';
import type { Opinion, ScanResult, Step, StepId } from '../lib/ai';
import { CATEGORY_LABELS, TACTIC_LABELS, type VerdictLabel } from '../lib/verdict';
import { KIND_LABELS } from '../lib/redact';
import { fmtMs } from '../lib/format';
import {
  IconAlert,
  IconArrowRight,
  IconCheck,
  IconCloud,
  IconLaptop,
  IconLock,
  IconOctagon,
  IconScan,
  IconShieldCheck,
  IconSparkle,
} from './Icons';

type Lane = 'device' | 'cloud';

/** Where each step sits before it reports its real location. */
const DEFAULT_LANE: Record<StepId, Lane> = {
  rules: 'device',
  triage: 'device',
  privacy: 'device',
  expert: 'cloud',
  restore: 'device',
};

const ran = (s: Step) => s.status === 'running' || s.status === 'done' || s.status === 'error';
const laneOf = (s: Step): Lane => s.where ?? DEFAULT_LANE[s.id];

type TimelineItem = { kind: 'step'; step: Step; lane: Lane } | { kind: 'cross'; dir: 'out' | 'back'; key: string };

/** One column of steps, with a marker wherever text actually moves between device and cloud. */
function buildTimeline(steps: Step[]): TimelineItem[] {
  const items: TimelineItem[] = [];
  let prev: Lane | null = null;
  for (const step of steps) {
    const lane = laneOf(step);
    if (ran(step)) {
      if (prev && prev !== lane) items.push({ kind: 'cross', dir: lane === 'cloud' ? 'out' : 'back', key: `x-${step.id}` });
      prev = lane;
    }
    items.push({ kind: 'step', step, lane });
  }
  return items;
}

function StepIcon({ status }: { status: Step['status'] }) {
  if (status === 'done') return <IconCheck width={13} height={13} />;
  if (status === 'error') return <span>!</span>;
  if (status === 'skipped') return <span>–</span>;
  return null;
}

export function Pipeline({ steps, totalMs }: { steps: Step[]; totalMs?: number }) {
  const items = buildTimeline(steps);
  const crossed = steps.some((s) => ran(s) && laneOf(s) === 'cloud');
  const finished = steps.every((s) => s.status !== 'pending' && s.status !== 'running');

  return (
    <section className="card pipeline-card" aria-labelledby="steps-title">
      <div className="card-head">
        <h2 id="steps-title">How it was checked</h2>
        {totalMs != null && <span className="muted small tabular">Total {fmtMs(totalMs)}</span>}
      </div>
      <ol className="timeline" aria-live="polite">
        {items.map((it) =>
          it.kind === 'cross' ? (
            <li key={it.key} className={`cross ${it.dir}`}>
              <span className="cross-label">
                {it.dir === 'out' ? (
                  <>
                    <IconCloud width={14} height={14} /> Redacted copy sent to the cloud
                  </>
                ) : (
                  <>
                    <IconLaptop width={14} height={14} /> Answer back on your device
                  </>
                )}
              </span>
            </li>
          ) : (
            <li key={it.step.id} className={`step ${it.step.status} ${ran(it.step) ? it.lane : 'idle'}`}>
              <span className="step-icon" aria-hidden="true">
                <StepIcon status={it.step.status} />
              </span>
              <div className="step-body">
                <div className="step-head">
                  <span className="step-title">{it.step.title}</span>
                  {it.step.ms != null && it.step.status !== 'running' && <span className="ms">{fmtMs(it.step.ms)}</span>}
                </div>
                {ran(it.step) && (
                  <div className="step-tags">
                    <span className={`where ${it.lane}`}>
                      {it.lane === 'device' ? <IconLaptop width={12} height={12} /> : <IconCloud width={12} height={12} />}
                      {it.lane === 'device' ? 'On device' : 'Cloud'}
                    </span>
                    {it.step.engine && <span className="engine">{it.step.engine}</span>}
                  </div>
                )}
                {it.step.detail && <div className="step-detail">{it.step.detail}</div>}
              </div>
            </li>
          ),
        )}
      </ol>
      {finished && !crossed ? (
        <p className="lanes-foot ok">
          <IconLock width={13} height={13} /> Nothing crossed to the cloud. This whole check ran on your device.
        </p>
      ) : (
        <p className="lanes-foot">
          <IconLock width={13} height={13} /> Only text with your personal details removed can cross into the cloud.
        </p>
      )}
    </section>
  );
}

const VERDICT_TEXT: Record<VerdictLabel, string> = {
  safe: 'Looks safe',
  suspicious: 'Be careful',
  scam: 'Likely scam',
};

const VERDICT_ICON: Record<VerdictLabel, ComponentType<SVGProps<SVGSVGElement>>> = {
  safe: IconShieldCheck,
  suspicious: IconAlert,
  scam: IconOctagon,
};

function RiskRing({ risk, verdict }: { risk: number; verdict: VerdictLabel }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <svg className={`ring ${verdict}`} viewBox="0 0 100 100" role="img" aria-label={`Risk ${risk} out of 100`}>
      <circle cx="50" cy="50" r={r} className="ring-track" />
      <circle cx="50" cy="50" r={r} className="ring-value" strokeDasharray={`${(risk / 100) * c} ${c}`} transform="rotate(-90 50 50)" />
      <text x="50" y="52" className="ring-num">
        {risk}
      </text>
      <text x="50" y="69" className="ring-cap">
        risk
      </text>
    </svg>
  );
}

/** Placeholder with the verdict card's shape, so the layout doesn't jump when the answer arrives. */
export function VerdictSkeleton() {
  return (
    <section className="card verdict skeleton" aria-busy="true" aria-label="Checking the message">
      <div className="verdict-band">
        <span className="sk sk-icon" />
        <div className="verdict-main">
          <span className="sk sk-title" />
          <span className="sk sk-pill" />
        </div>
        <span className="sk sk-ring" />
      </div>
      <div className="verdict-body">
        <span className="sk sk-line" />
        <span className="sk sk-line" />
        <span className="sk sk-line short" />
      </div>
    </section>
  );
}

interface Segment {
  text: string;
  mark: boolean;
}

/** Splits text into plain and highlighted runs for each needle (case-insensitive). */
function highlight(text: string, needles: string[]): Segment[] {
  const lower = text.toLowerCase();
  const ranges: [number, number][] = [];
  for (const q of needles) {
    const needle = q.trim().toLowerCase();
    if (needle.length < 3) continue;
    let i = lower.indexOf(needle);
    while (i >= 0) {
      ranges.push([i, i + needle.length]);
      i = lower.indexOf(needle, i + needle.length);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  const out: Segment[] = [];
  let pos = 0;
  for (const [s, e] of merged) {
    if (s > pos) out.push({ text: text.slice(pos, s), mark: false });
    out.push({ text: text.slice(s, e), mark: true });
    pos = e;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), mark: false });
  return out;
}

function whereLabel(o: Opinion): string {
  if (o.source === 'on_device') return `${o.engine} on this device`;
  if (o.source === 'in_cloud') return `${o.engine} in the cloud`;
  return 'pattern checks only';
}

function SourcePill({ source }: { source: Opinion['source'] }) {
  if (source === 'in_cloud') {
    return (
      <span className="where cloud">
        <IconCloud width={13} height={13} /> Cloud
      </span>
    );
  }
  return (
    <span className="where device">
      <IconLaptop width={13} height={13} /> {source === 'on_device' ? 'On device' : 'Rules'}
    </span>
  );
}

interface VerdictProps {
  result: ScanResult;
  canAskCloud: boolean;
  busy: boolean;
  onSecondOpinion: () => void;
}

export function VerdictCard({ result, canAskCloud, busy, onSecondOpinion }: VerdictProps) {
  const v = result.final;
  const Icon = VERDICT_ICON[v.verdict];
  const decider = result.second ?? result.first;
  const segments = highlight(result.input, v.tactics.map((t) => t.quote));
  const hasMarks = segments.some((s) => s.mark);

  return (
    <section className={`card verdict ${v.verdict}`} aria-labelledby="verdict-title">
      <div className="verdict-band">
        <span className="verdict-icon">
          <Icon width={26} height={26} />
        </span>
        <div className="verdict-main">
          <h2 id="verdict-title" className="verdict-title">
            {VERDICT_TEXT[v.verdict]}
          </h2>
          <div className="verdict-meta">
            {v.category !== 'none' && <span className="pill strong">{CATEGORY_LABELS[v.category]}</span>}
            <span className="pill">{Math.round(v.confidence * 100)}% confident</span>
          </div>
        </div>
        <RiskRing risk={v.risk} verdict={v.verdict} />
      </div>

      <div className="verdict-body">
        <p className="verdict-summary">{v.summary}</p>

        {v.advice.length > 0 && (
          <div>
            <h3 className="section-title">What to do</h3>
            <ol className="advice-list">
              {v.advice.map((a, i) => (
                <li key={i}>
                  <span className="advice-num">{i + 1}</span>
                  <span>{a}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {v.tactics.length > 0 && (
          <div>
            <h3 className="section-title">
              Pressure tactics found <span className="count-badge">{v.tactics.length}</span>
            </h3>
            <ul className="tactic-grid">
              {v.tactics.map((t, i) => (
                <li key={i} className="tactic">
                  <span className="tactic-name">{TACTIC_LABELS[t.type]}</span>
                  {t.quote && <blockquote className="tactic-quote">“{t.quote}”</blockquote>}
                  {t.why && <p className="tactic-why">{t.why}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {hasMarks && (
          <details className="marked">
            <summary>Show them in the message</summary>
            <p className="marked-text">
              {segments.map((s, i) => (s.mark ? <mark key={i}>{s.text}</mark> : <span key={i}>{s.text}</span>))}
            </p>
          </details>
        )}
      </div>

      <footer className="decided">
        <div className="decided-row">
          <SourcePill source={decider.source} />
          <span>
            Decided by <strong>{decider.source === 'rules' ? 'pattern checks' : decider.engine}</strong>
            {decider.ms > 0 && <span className="muted tabular"> · {fmtMs(decider.ms)}</span>}
          </span>
        </div>
        {result.second && result.first.source !== 'rules' && (
          <p className="opinions">
            First opinion from {whereLabel(result.first)}: {VERDICT_TEXT[result.first.verdict.verdict].toLowerCase()}, risk {result.first.verdict.risk}.{' '}
            {result.second.verdict.agrees ? 'The cloud expert agreed.' : 'The cloud expert disagreed, so its verdict is shown.'}
          </p>
        )}
        {result.escalation.skippedBecause && result.escalation.reasons.length > 0 && (
          <p className="opinions warn-text">
            A cloud second opinion was recommended ({result.escalation.reasons[0].toLowerCase()}), but {result.escalation.skippedBecause.toLowerCase()}.
          </p>
        )}
        {!result.escalation.ran && canAskCloud && (
          <button type="button" className="btn ghost small" onClick={onSecondOpinion} disabled={busy}>
            <IconSparkle width={15} height={15} /> Get a cloud second opinion
          </button>
        )}
      </footer>
    </section>
  );
}

function Tokenized({ text }: { text: string }) {
  const parts = text.split(/(\[[A-Z]+_\d+\])/g);
  return (
    <>
      {parts.map((p, i) =>
        /^\[[A-Z]+_\d+\]$/.test(p) ? (
          <span key={i} className="token">
            {p}
          </span>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

function mask(value: string): string {
  return '•'.repeat(Math.min(14, Math.max(4, value.length)));
}

export function PrivacyPanel({ result }: { result: ScanResult }) {
  const [reveal, setReveal] = useState(false);
  const sent = [...new Set(result.sentToCloud)];
  const chars = result.sentToCloud.reduce((n, s) => n + s.length, 0);
  const items = result.redaction.items;
  const byDevice = items.filter((i) => i.by === 'device').length;
  const original = highlight(result.input, items.map((i) => i.value));

  return (
    <section className="card privacy" aria-labelledby="privacy-title">
      <div className="card-head">
        <h2 id="privacy-title">What left this device</h2>
        {items.length > 0 && (
          <button type="button" className="btn link" onClick={() => setReveal((r) => !r)} aria-pressed={reveal}>
            {reveal ? 'Hide my details' : 'Show my details'}
          </button>
        )}
      </div>

      <div className="split">
        <div className="pane device">
          <div className="pane-head">
            <IconLaptop width={15} height={15} /> You pasted
            <span className="pane-note">stays on this device</span>
          </div>
          <pre className="pane-text">
            {original.map((s, i) =>
              s.mark ? (
                <mark key={i} className="pii">
                  {reveal ? s.text : mask(s.text)}
                </mark>
              ) : (
                <span key={i}>{s.text}</span>
              ),
            )}
          </pre>
        </div>

        <div className="pane cloud">
          <div className="pane-head">
            <IconCloud width={15} height={15} /> The cloud saw
            {sent.length > 0 && (
              <span className="pane-note">
                {chars.toLocaleString()} chars{result.sentToCloud.length > 1 ? ` · ${result.sentToCloud.length} calls` : ''}
              </span>
            )}
          </div>
          {sent.length === 0 ? (
            <div className="nothing">
              <span className="nothing-icon">
                <IconLock width={24} height={24} />
              </span>
              <strong>Nothing</strong>
              <span className="muted small">This whole check ran on your device.</span>
            </div>
          ) : (
            sent.map((s, i) => (
              <pre key={i} className="pane-text">
                {sent.length > 1 && <span className="call-label">Call {i + 1}</span>}
                <Tokenized text={s} />
              </pre>
            ))
          )}
        </div>
      </div>

      {items.length > 0 && (
        <details className="withheld">
          <summary>
            <IconScan width={15} height={15} /> {items.length} personal detail{items.length === 1 ? '' : 's'} hidden
            {byDevice > 0 && <span className="pill">{byDevice} found by Gemini Nano</span>}
          </summary>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Placeholder</th>
                  <th>Type</th>
                  <th>Value (kept on device)</th>
                  <th>Found by</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.token}>
                    <td>
                      <span className="token">{it.token}</span>
                    </td>
                    <td>{KIND_LABELS[it.kind]}</td>
                    <td className="value">{reveal ? it.value : mask(it.value)}</td>
                    <td>{it.by === 'device' ? 'Gemini Nano' : 'Rules'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}

/** Home-page diagram: the same device/cloud split the pipeline shows after a check. */
export function HowItWorks() {
  return (
    <section className="card flow-card" aria-labelledby="how-title">
      <h2 id="how-title">How a check works</h2>
      <div className="flow">
        <div className="flow-zone device">
          <div className="zone-head">
            <IconLaptop width={16} height={16} /> Your device
          </div>
          <ol className="flow-steps">
            <li>
              <strong>Hide personal details</strong>
              <span>
                Names, numbers and cards become placeholders like <span className="token">[NAME_1]</span>.
              </span>
            </li>
            <li>
              <strong>First check with Gemini Nano</strong>
              <span>Private and fast, and it works offline.</span>
            </li>
            <li>
              <strong>Put your details back</strong>
              <span>You see the answer with your real details, on this device.</span>
            </li>
          </ol>
        </div>

        <div className="flow-bridge" aria-hidden="true">
          <span className="bridge out">
            Redacted copy, only when needed <IconArrowRight width={15} height={15} />
          </span>
          <span className="bridge back">
            <IconArrowRight width={15} height={15} className="flip" /> Verdict
          </span>
        </div>

        <div className="flow-zone cloud">
          <div className="zone-head">
            <IconCloud width={16} height={16} /> Cloud
          </div>
          <ol className="flow-steps">
            <li>
              <strong>Second opinion from a larger Gemini</strong>
              <span>For unclear or high-stakes messages.</span>
            </li>
            <li>
              <strong>Fallback when there's no Gemini Nano</strong>
              <span>Firebase AI Logic switches to cloud Gemini automatically.</span>
            </li>
          </ol>
          <p className="zone-note">
            <IconLock width={13} height={13} /> The cloud only ever sees the redacted copy.
          </p>
        </div>
      </div>
      <p className="sr-only">
        Personal details are removed on your device first. The cloud is used only for second opinions, or when this device has no on-device AI, and it
        only receives the redacted copy.
      </p>
    </section>
  );
}

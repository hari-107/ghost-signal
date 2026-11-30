import { useState } from 'react';
import type { HistoryEntry } from '../lib/history';
import { fmtDate } from '../lib/format';
import { TACTIC_LABELS, type Tactic } from '../lib/verdict';
import { IconClock } from './Icons';

interface Props {
  entries: HistoryEntry[];
  ready: boolean;
  failed: boolean;
  onDelete: (id: string) => void;
  onClear: () => void;
}

const LABEL = { safe: 'Safe', suspicious: 'Careful', scam: 'Scam' } as const;

function routeText(e: HistoryEntry): string {
  const first = e.route.triage === 'on_device' ? 'On device' : e.route.triage === 'in_cloud' ? 'Cloud' : 'Rules';
  return e.route.expert ? `${first} + cloud expert` : first;
}

export function HistoryPanel({ entries, ready, failed, onDelete, onClear }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  return (
    <section className="card history" aria-labelledby="history-title">
      <div className="history-head">
        <h2 id="history-title">History</h2>
        {entries.length > 0 &&
          (confirming ? (
            <span className="confirm">
              Delete all?
              <button type="button" className="btn link danger" onClick={() => { onClear(); setConfirming(false); }}>
                Yes
              </button>
              <button type="button" className="btn link" onClick={() => setConfirming(false)}>
                No
              </button>
            </span>
          ) : (
            <button type="button" className="btn link" onClick={() => setConfirming(true)}>
              Clear
            </button>
          ))}
      </div>
      <p className="muted small">Only redacted text is saved, synced with Firestore and kept offline.</p>
      {failed && (
        <p className="empty">
          <IconClock width={22} height={22} />
          History can't be saved right now. Checks still work, and this session's totals are shown above.
        </p>
      )}
      {!failed && ready && entries.length === 0 && (
        <p className="empty">
          <IconClock width={22} height={22} />
          Checked messages show up here.
        </p>
      )}
      {!ready && !failed && <p className="muted small">Loading…</p>}
      <ul className="history-list">
        {entries.map((e) => (
          <li key={e.id} className={`h-item ${e.verdict}`}>
            <button type="button" className="h-main" onClick={() => setOpen(open === e.id ? null : e.id)} aria-expanded={open === e.id}>
              <span className={`h-badge ${e.verdict}`}>
                {LABEL[e.verdict]} {e.risk}
              </span>
              <span className="h-summary">{e.summary}</span>
              <span className="h-meta">
                {fmtDate(e.createdAt)} · {routeText(e)}
              </span>
            </button>
            {open === e.id && (
              <div className="h-detail">
                {e.tactics.length > 0 && (
                  <div className="h-tactics">
                    {e.tactics.map((t) => (
                      <span key={t} className="pill subtle">
                        {TACTIC_LABELS[t as Tactic] ?? t}
                      </span>
                    ))}
                  </div>
                )}
                <pre className="sent small">{e.redactedText}</pre>
                <div className="h-foot">
                  <span className="muted small">
                    {e.sentChars ? `${e.sentChars.toLocaleString()} characters sent to cloud` : 'Nothing sent to cloud'} · {e.withheld} details hidden
                  </span>
                  <button type="button" className="btn link danger" onClick={() => onDelete(e.id)}>
                    Delete
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

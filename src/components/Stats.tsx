import type { VerdictLabel } from '../lib/verdict';

export interface StatEntry {
  verdict: VerdictLabel;
  sentChars: number;
  withheld: number;
}

interface Props {
  entries: StatEntry[];
  scope: string;
}

/** Four headline numbers for the side column: what was checked and how much stayed private. */
export function StatsPanel({ entries, scope }: Props) {
  const n = entries.length;
  const flagged = entries.filter((e) => e.verdict !== 'safe').length;
  const hidden = entries.reduce((sum, e) => sum + e.withheld, 0);
  const onDevice = entries.filter((e) => e.sentChars === 0).length;

  const tiles = [
    { label: 'Checks run', value: n.toLocaleString() },
    { label: 'Flagged as risky', value: flagged.toLocaleString() },
    { label: 'Details hidden', value: hidden.toLocaleString() },
    { label: 'Ran fully on device', value: onDevice.toLocaleString(), sub: n ? `of ${n.toLocaleString()}` : undefined },
  ];

  return (
    <section className="card stats" aria-labelledby="stats-title">
      <div className="card-head">
        <h2 id="stats-title">Your privacy</h2>
        <span className="muted small">{scope}</span>
      </div>
      <dl className="stat-grid">
        {tiles.map((t) => (
          <div key={t.label} className="stat">
            <dt>{t.label}</dt>
            <dd className="tabular">
              {t.value}
              {t.sub && <span className="stat-sub"> {t.sub}</span>}
            </dd>
          </div>
        ))}
      </dl>
      {n === 0 && <p className="muted small stats-note">These update as you check messages.</p>}
    </section>
  );
}

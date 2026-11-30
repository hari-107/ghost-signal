import type { AppConfig } from '../lib/config';
import type { DeviceAvailability } from '../lib/device';
import type { CloudPolicy } from '../lib/ai';

interface Props {
  device: DeviceAvailability;
  download: number | null;
  onDownload: () => void;
  online: boolean;
  policy: CloudPolicy;
  onPolicy: (p: CloudPolicy) => void;
  cfg: AppConfig;
  patternsFlash: boolean;
}

function DeviceChip({ device, download, onDownload }: Pick<Props, 'device' | 'download' | 'onDownload'>) {
  if (device === 'available') {
    return (
      <div className="chip ok" title="Gemini Nano runs inside Chrome on this device">
        <span className="dot" /> Gemini Nano ready
      </div>
    );
  }
  if (download !== null || device === 'downloading') {
    const pct = download === null ? null : Math.round(download * 100);
    return (
      <div className="chip busy" aria-live="polite">
        <span className="dot" /> Downloading Gemini Nano{pct !== null ? ` ${pct}%` : '…'}
        {pct !== null && (
          <span className="chip-bar" aria-hidden>
            <span style={{ width: `${pct}%` }} />
          </span>
        )}
      </div>
    );
  }
  if (device === 'downloadable') {
    return (
      <button type="button" className="chip action" onClick={onDownload} title="One-time download, then checks run privately and offline">
        <span className="dot" /> Get on-device AI
      </button>
    );
  }
  return (
    <div className="chip muted" title="This browser or device can't run Gemini Nano, so Firebase AI Logic falls back to cloud Gemini (with personal details removed)">
      <span className="dot" /> No on-device AI · using cloud
    </div>
  );
}

export function StatusBar(p: Props) {
  const cloudOn = p.policy === 'auto';
  return (
    <div className="status">
      <DeviceChip device={p.device} download={p.download} onDownload={p.onDownload} />
      {p.online ? (
        <label className={`chip toggle ${cloudOn ? 'on' : ''}`} title="Allow redacted text to go to cloud Gemini when a second opinion is needed">
          <input type="checkbox" checked={cloudOn} onChange={(e) => p.onPolicy(e.target.checked ? 'auto' : 'never')} />
          <span className="switch" aria-hidden />
          Cloud second opinions
        </label>
      ) : (
        <div className="chip warn">
          <span className="dot" /> Offline
        </div>
      )}
      <div
        className={`chip muted ${p.patternsFlash ? 'flash' : ''}`}
        title={p.cfg.patternsSource === 'remote' ? 'Scam patterns delivered by Firebase Remote Config' : 'Built-in scam patterns (Remote Config not reached yet)'}
      >
        {p.cfg.patternsSource === 'remote' && <span className="dot live" />}
        {p.cfg.patterns.length} patterns · {p.cfg.patternsVersion}
      </div>
    </div>
  );
}

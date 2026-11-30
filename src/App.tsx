import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
import type { User } from 'firebase/auth';
import { watchUser } from './lib/firebase';
import { loadConfig, readConfig, watchConfig, type AppConfig } from './lib/config';
import { checkDevice, type DeviceAvailability } from './lib/device';
import {
  downloadDeviceModel,
  initialSteps,
  NeedsCloudConsent,
  readScreenshot,
  runScan,
  runSecondOpinion,
  type CloudPolicy,
  type ScanResult,
  type Step,
} from './lib/ai';
import { clearHistory, deleteScan, saveScan, watchHistory, type HistoryEntry } from './lib/history';
import { explainError } from './lib/format';
import { SAMPLES } from './lib/samples';
import { StatusBar } from './components/StatusBar';
import { HowItWorks, Pipeline, PrivacyPanel, VerdictCard, VerdictSkeleton } from './components/Results';
import { HistoryPanel } from './components/History';
import { StatsPanel, type StatEntry } from './components/Stats';
import { IconArrowRight, IconImage } from './components/Icons';

const MAX_CHARS = 20000;
const POLICY_KEY = 'ghostsignal.policy';
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

function statOf(r: ScanResult): StatEntry {
  return {
    verdict: r.finalRedacted.verdict,
    sentChars: r.sentToCloud.reduce((n, s) => n + s.length, 0),
    withheld: r.redaction.items.length,
  };
}

function loadPolicy(): CloudPolicy {
  try {
    return localStorage.getItem(POLICY_KEY) === 'never' ? 'never' : 'auto';
  } catch {
    return 'auto';
  }
}

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export default function App() {
  const online = useOnline();
  const [cfg, setCfg] = useState<AppConfig>(() => readConfig());
  const [patternsFlash, setPatternsFlash] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [device, setDevice] = useState<DeviceAvailability>('unsupported');
  const [download, setDownload] = useState<number | null>(null);
  const [policy, setPolicyState] = useState<CloudPolicy>(loadPolicy);
  const [user, setUser] = useState<User | null>(null);
  const [authFailed, setAuthFailed] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyReady, setHistoryReady] = useState(false);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [session, setSession] = useState<StatEntry[]>([]);

  const [text, setText] = useState('');
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [scanId, setScanId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [imageNote, setImageNote] = useState<string | null>(null);
  const [pendingImage, setPendingImage] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const refreshDevice = useCallback(() => {
    checkDevice().then(setDevice);
  }, []);

  useEffect(() => {
    refreshDevice();
    let first = true;
    loadConfig().then((c) => {
      setCfg(c);
      first = false;
    });
    const stop = watchConfig((c) => {
      setCfg((prev) => {
        if (!first && c.patternsVersion !== prev.patternsVersion) {
          setToast(`New scam patterns arrived from Remote Config (${c.patternsVersion}).`);
          setPatternsFlash(true);
          setTimeout(() => setPatternsFlash(false), 2400);
        }
        return c;
      });
    });
    return stop;
  }, [refreshDevice]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => watchUser((u) => (u ? setUser(u) : setAuthFailed(true))), []);

  useEffect(() => {
    if (!user) return;
    setHistoryFailed(false);
    return watchHistory(
      user.uid,
      (entries) => {
        setHistory(entries);
        setHistoryReady(true);
      },
      () => setHistoryFailed(true),
    );
  }, [user]);

  const setPolicy = (p: CloudPolicy) => {
    setPolicyState(p);
    try {
      localStorage.setItem(POLICY_KEY, p);
    } catch {
      // Preference just won't persist.
    }
  };

  const canAskCloud = policy === 'auto' && online;

  const onStep = useCallback((s: Step) => {
    setSteps((prev) => (prev ? prev.map((p) => (p.id === s.id ? s : p)) : prev));
  }, []);

  const scan = async () => {
    const input = text.trim();
    if (!input || running) return;
    setRunning(true);
    setError(null);
    setResult(null);
    setScanId(null);
    setSteps(initialSteps());
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    try {
      const r = await runScan(input, { cfg, policy, online, onStep });
      setResult(r);
      setSession((s) => [...s, statOf(r)]);
      if (user) setScanId(saveScan(user.uid, r));
    } catch (e) {
      setError(explainError(e));
    } finally {
      setRunning(false);
      refreshDevice();
    }
  };

  const secondOpinion = async () => {
    if (!result || running) return;
    setRunning(true);
    setError(null);
    setSteps((prev) =>
      (prev ?? initialSteps()).map((s) =>
        s.id === 'privacy' || s.id === 'expert' || s.id === 'restore' ? { ...s, status: 'pending', detail: undefined, ms: undefined } : s,
      ),
    );
    try {
      const r = await runSecondOpinion(result, { cfg, policy, online, onStep });
      setResult(r);
      setSession((s) => [...s.slice(0, -1), statOf(r)]);
      if (user) setScanId(saveScan(user.uid, r, scanId ?? undefined));
    } catch (e) {
      setError(explainError(e));
      onStep({ id: 'expert', title: 'Cloud second opinion', status: 'error', where: 'cloud', detail: explainError(e) });
    } finally {
      setRunning(false);
    }
  };

  const startDownload = () => {
    setDownload(0);
    setError(null);
    downloadDeviceModel(cfg, (p) => setDownload(p))
      .then(() => setToast('Gemini Nano is ready. Checks now run privately on this device.'))
      .catch((e) => setError(explainError(e)))
      .finally(() => {
        setDownload(null);
        refreshDevice();
      });
  };

  const onImage = async (file: File, allowCloud = false) => {
    setReading(true);
    setError(null);
    setPendingImage(null);
    setImageNote(null);
    try {
      const r = await readScreenshot(file, cfg, allowCloud && canAskCloud);
      if (!r.text) throw new Error('No text found in that image.');
      setText(r.text.slice(0, MAX_CHARS));
      setImageNote(r.where === 'device' ? 'Text read from the screenshot on this device.' : 'Text read from the screenshot by cloud Gemini.');
    } catch (e) {
      if (e instanceof NeedsCloudConsent) setPendingImage(file);
      else setError(explainError(e));
    } finally {
      setReading(false);
    }
  };

  const onPaste = (e: ClipboardEvent) => {
    const file = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
    if (file) {
      e.preventDefault();
      onImage(file);
    }
  };

  const hasFiles = (e: DragEvent) => [...e.dataTransfer.types].includes('Files');

  const onDragOver = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    setDragging(true);
  };

  const onDrop = (e: DragEvent) => {
    setDragging(false);
    if (!hasFiles(e)) return;
    e.preventDefault();
    const file = [...e.dataTransfer.files].find((f) => IMAGE_TYPES.includes(f.type));
    if (file) onImage(file);
    else setError('Drop a PNG, JPEG or WebP screenshot.');
  };

  const busy = running || reading;
  const empty = !text.trim();
  const hint = reading ? 'Reading the screenshot…' : empty ? 'Paste a message or pick an example to check it' : null;
  const historyOk = historyReady && !historyFailed && !authFailed;
  const stats = historyOk ? history : session;

  return (
    <div className="app">
      <header className="top">
        <div className="top-inner">
          <a className="brand" href="/" aria-label="GhostSignal home">
            <img src="/icon.svg" alt="" width={32} height={32} />
            <span className="brand-name">GhostSignal</span>
          </a>
          <StatusBar
            device={device}
            download={download}
            onDownload={startDownload}
            online={online}
            policy={policy}
            onPolicy={setPolicy}
            cfg={cfg}
            patternsFlash={patternsFlash}
          />
        </div>
      </header>

      {!online && (
        <div className="banner" role="status">
          {device === 'available'
            ? "You're offline. GhostSignal still works: Gemini Nano checks messages on this device."
            : "You're offline and this device has no on-device AI, so only the quick pattern checks are available."}
        </div>
      )}

      <div className="layout">
        <main className="main">
          <section className="composer" aria-labelledby="composer-title">
            <div className="hero">
              <p className="eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" /> Private by default · on-device AI
              </p>
              <h1 id="composer-title">Is this message a scam?</h1>
              <p className="lede">
                Paste a text, email or chat. GhostSignal checks it on your device first. If it needs a second opinion, the cloud only sees a copy with your personal
                details removed.
              </p>
            </div>

            <div
              className={`compose-box ${dragging ? 'dragging' : ''}`}
              onDragOver={onDragOver}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
            >
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, MAX_CHARS))}
                onPaste={onPaste}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) scan();
                }}
                placeholder="Paste a message here, or drop in a screenshot…"
                rows={6}
                aria-label="Message to check"
                disabled={reading}
              />
              {dragging && (
                <div className="drop-hint" aria-hidden="true">
                  <IconImage /> Drop the screenshot to read it
                </div>
              )}
              <div className="compose-bar">
                <button type="button" className="btn ghost small" onClick={() => fileRef.current?.click()} disabled={busy}>
                  <IconImage width={16} height={16} /> {reading ? 'Reading…' : 'Screenshot'}
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept={IMAGE_TYPES.join(',')}
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) onImage(f);
                  }}
                />
                {hint ? (
                  <span id="check-hint" className="check-hint">
                    {hint}
                  </span>
                ) : (
                  <>
                    <span className="count tabular">
                      {text.length.toLocaleString()} / {MAX_CHARS.toLocaleString()}
                    </span>
                    <span className="kbd-hint" aria-hidden="true">
                      <kbd>Ctrl</kbd> <kbd>Enter</kbd>
                    </span>
                  </>
                )}
                <button
                  type="button"
                  className="btn primary"
                  onClick={scan}
                  disabled={busy || empty}
                  aria-describedby={hint ? 'check-hint' : undefined}
                >
                  {running ? (
                    <>
                      <span className="spinner" aria-hidden="true" /> Checking…
                    </>
                  ) : (
                    <>
                      Check message <IconArrowRight width={17} height={17} />
                    </>
                  )}
                </button>
              </div>
            </div>

            {imageNote && <p className="muted small note">{imageNote}</p>}
            {pendingImage && (
              <div className="consent" role="alert">
                <p>
                  This device can't read images privately.{' '}
                  {canAskCloud
                    ? 'Send the screenshot to cloud Gemini to read its text? It may show names or numbers.'
                    : 'Turn on cloud second opinions (and go online) to read it in the cloud, or paste the text instead.'}
                </p>
                <div className="consent-actions">
                  {canAskCloud && (
                    <button type="button" className="btn primary small" onClick={() => onImage(pendingImage, true)}>
                      Send screenshot
                    </button>
                  )}
                  <button type="button" className="btn ghost small" onClick={() => setPendingImage(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="samples" role="group" aria-label="Example messages">
              <span className="samples-label">Try an example</span>
              {SAMPLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="sample"
                  disabled={busy}
                  onClick={() => {
                    setText(s.text);
                    setImageNote(null);
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </section>

          <div ref={resultRef} className="results">
            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
            {running && !result && <VerdictSkeleton />}
            {result && <VerdictCard result={result} canAskCloud={canAskCloud} busy={running} onSecondOpinion={secondOpinion} />}
            {steps && <Pipeline steps={steps} totalMs={result && !running ? result.totalMs : undefined} />}
            {result && <PrivacyPanel result={result} />}
            {!steps && !error && <HowItWorks />}
          </div>
        </main>

        <aside className="side">
          <StatsPanel entries={stats} scope={historyOk ? 'All saved checks' : 'This session'} />
          <HistoryPanel
            entries={history}
            ready={historyReady}
            failed={historyFailed || authFailed}
            onDelete={(id) => user && deleteScan(user.uid, id).catch(() => setError("Couldn't delete that entry."))}
            onClear={() => user && clearHistory(user.uid).catch(() => setError("Couldn't clear history."))}
          />
        </aside>
      </div>

      <footer className="foot">
        Built with Firebase AI Logic hybrid inference: Gemini Nano on device, Gemini in the cloud. GhostSignal gives guidance, not certainty. When in doubt,
        contact the person or company through a channel you already trust.
      </footer>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

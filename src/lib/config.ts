import { activate, ensureInitialized, fetchAndActivate, getNumber, getString, getValue, onConfigUpdate } from 'firebase/remote-config';
import { remoteConfig } from './firebase';
import builtinPatterns from './threat-patterns.json';
import rcDefaults from './rc-defaults.json';
import { compilePatterns, type ThreatPattern } from './heuristics';
import type { EscalationConfig } from './verdict';

export interface AppConfig {
  patterns: ThreatPattern[];
  patternsVersion: string;
  patternsSource: 'builtin' | 'remote';
  escalation: EscalationConfig;
  triageModel: string;
  expertModel: string;
  maxDeviceChars: number;
}

/** Same values as remoteconfig.template.json, which `npm run rc:template` generates from these files. */
export const RC_DEFAULTS = {
  threat_patterns: JSON.stringify(builtinPatterns),
  ...rcDefaults,
};

remoteConfig.defaultConfig = RC_DEFAULTS;

const BUILTIN = compilePatterns(builtinPatterns);
const MODEL_RE = /^[a-z0-9][a-z0-9.-]{2,60}$/;

function num(key: keyof typeof RC_DEFAULTS, lo: number, hi: number): number {
  const n = getNumber(remoteConfig, key);
  return Number.isFinite(n) && n >= lo && n <= hi ? n : (RC_DEFAULTS[key] as number);
}

function model(key: 'cloud_triage_model' | 'cloud_expert_model'): string {
  const value = getString(remoteConfig, key).trim();
  return MODEL_RE.test(value) ? value : RC_DEFAULTS[key];
}

export function readConfig(): AppConfig {
  let patterns = BUILTIN;
  let patternsSource: AppConfig['patternsSource'] = 'builtin';
  const value = getValue(remoteConfig, 'threat_patterns');
  if (value.getSource() === 'remote') {
    try {
      const compiled = compilePatterns(JSON.parse(value.asString()));
      if (compiled.length) {
        patterns = compiled;
        patternsSource = 'remote';
      }
    } catch {
      // Keep the built-in patterns if the remote JSON is malformed.
    }
  }

  let riskLow = num('escalation_risk_low', 0, 100);
  let riskHigh = num('escalation_risk_high', 0, 100);
  if (riskLow >= riskHigh) [riskLow, riskHigh] = [RC_DEFAULTS.escalation_risk_low, RC_DEFAULTS.escalation_risk_high];

  return {
    patterns,
    patternsSource,
    patternsVersion: getString(remoteConfig, 'threat_patterns_version').slice(0, 40) || RC_DEFAULTS.threat_patterns_version,
    escalation: { minConfidence: num('escalation_min_confidence', 0, 1), riskLow, riskHigh },
    triageModel: model('cloud_triage_model'),
    expertModel: model('cloud_expert_model'),
    maxDeviceChars: Math.round(num('max_on_device_chars', 500, 20000)),
  };
}

/** Loads the last activated config from storage (works offline), then tries a fresh fetch. */
export async function loadConfig(): Promise<AppConfig> {
  try {
    await ensureInitialized(remoteConfig);
  } catch {
    // Storage unavailable: defaults still apply.
  }
  try {
    await Promise.race([
      fetchAndActivate(remoteConfig),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Remote Config timeout')), 6000)),
    ]);
  } catch {
    // Offline or blocked: keep the cached or built-in config.
  }
  return readConfig();
}

/** Real-time Remote Config: new scam patterns reach open tabs within seconds of publishing. */
export function watchConfig(cb: (cfg: AppConfig) => void): () => void {
  try {
    return onConfigUpdate(remoteConfig, {
      next: () => {
        activate(remoteConfig)
          .then(() => cb(readConfig()))
          .catch(() => {});
      },
      error: () => {},
      complete: () => {},
    });
  } catch {
    return () => {};
  }
}

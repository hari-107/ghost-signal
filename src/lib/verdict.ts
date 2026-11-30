/** Shared verdict types, JSON schemas and the pure routing logic. No Firebase imports here. */

export const TACTICS = [
  'urgency',
  'fear',
  'authority',
  'impersonation',
  'secrecy',
  'isolation',
  'guilt',
  'scarcity',
  'too_good_to_be_true',
  'unusual_payment',
  'credential_request',
  'personal_data_request',
  'link_deception',
  'account_change',
  'off_platform',
  'love_bombing',
  'remote_access',
] as const;
export type Tactic = (typeof TACTICS)[number];

export const TACTIC_LABELS: Record<Tactic, string> = {
  urgency: 'False urgency',
  fear: 'Fear or threats',
  authority: 'Fake authority',
  impersonation: 'Impersonation',
  secrecy: 'Secrecy',
  isolation: 'Isolation',
  guilt: 'Guilt or emotional leverage',
  scarcity: 'Pressure to commit',
  too_good_to_be_true: 'Too good to be true',
  unusual_payment: 'Unusual payment',
  credential_request: 'Asks for codes or passwords',
  personal_data_request: 'Asks for personal data',
  link_deception: 'Deceptive link',
  account_change: 'Changed bank details',
  off_platform: 'Moves to a private channel',
  love_bombing: 'Love bombing',
  remote_access: 'Remote access request',
};

export const CATEGORIES = [
  'none',
  'delivery',
  'bank',
  'family_emergency',
  'job',
  'investment',
  'romance',
  'tech_support',
  'government',
  'prize',
  'marketplace',
  'invoice_fraud',
  'phishing',
  'sales_pressure',
  'other',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  none: 'No scam pattern',
  delivery: 'Delivery scam',
  bank: 'Bank impersonation',
  family_emergency: 'Family emergency scam',
  job: 'Fake job offer',
  investment: 'Investment or crypto scam',
  romance: 'Romance scam',
  tech_support: 'Tech support scam',
  government: 'Government impersonation',
  prize: 'Prize or lottery scam',
  marketplace: 'Marketplace scam',
  invoice_fraud: 'Invoice or payment redirection',
  phishing: 'Phishing',
  sales_pressure: 'High-pressure sales',
  other: 'Other',
};

export type VerdictLabel = 'safe' | 'suspicious' | 'scam';

export interface TacticFinding {
  type: Tactic;
  quote: string;
  why: string;
}

export interface Verdict {
  verdict: VerdictLabel;
  risk: number;
  confidence: number;
  category: Category;
  tactics: TacticFinding[];
  summary: string;
  advice: string[];
  /** Only set by the cloud second opinion. */
  agrees?: boolean;
}

const BASE_PROPERTIES = {
  verdict: { type: 'string', enum: ['safe', 'suspicious', 'scam'] },
  risk: { type: 'integer', minimum: 0, maximum: 100 },
  confidence: { type: 'number', minimum: 0, maximum: 1 },
  category: { type: 'string', enum: [...CATEGORIES] },
  tactics: {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: [...TACTICS] },
        quote: { type: 'string' },
        why: { type: 'string' },
      },
      required: ['type', 'quote', 'why'],
    },
  },
  summary: { type: 'string' },
  advice: { type: 'array', items: { type: 'string' } },
};
const BASE_REQUIRED = ['verdict', 'risk', 'confidence', 'category', 'tactics', 'summary', 'advice'];

/** Used for both Gemini Nano (responseConstraint) and the cloud (responseJsonSchema). */
export const VERDICT_SCHEMA = {
  type: 'object',
  properties: BASE_PROPERTIES,
  required: BASE_REQUIRED,
};

export const EXPERT_SCHEMA = {
  type: 'object',
  properties: { ...BASE_PROPERTIES, agrees_with_first_opinion: { type: 'boolean' } },
  required: [...BASE_REQUIRED, 'agrees_with_first_opinion'],
};

/** Risk bands each label may occupy, so "Safe · risk 85" can never be shown. */
const BANDS: Record<VerdictLabel, [number, number]> = {
  safe: [0, 40],
  suspicious: [30, 75],
  scam: [60, 100],
};

export function labelForRisk(risk: number): VerdictLabel {
  if (risk >= 70) return 'scam';
  if (risk >= 35) return 'suspicious';
  return 'safe';
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function str(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Pull a JSON object out of model text, tolerating code fences or stray prose. */
export function parseModelJson(text: string): unknown {
  const cleaned = text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error('The model did not return JSON.');
  }
}

/** Validate and clamp whatever a model returned. Never trust model output shape. */
export function normalizeVerdict(raw: unknown): Verdict {
  if (!raw || typeof raw !== 'object') throw new Error('Empty verdict');
  const o = raw as Record<string, unknown>;

  let risk = Number(o.risk);
  if (!Number.isFinite(risk)) risk = NaN;
  if (risk > 0 && risk <= 1 && typeof o.risk === 'number' && !Number.isInteger(o.risk)) risk *= 100;

  const rawLabel = typeof o.verdict === 'string' ? o.verdict.toLowerCase() : '';
  let verdict: VerdictLabel | null = rawLabel === 'safe' || rawLabel === 'suspicious' || rawLabel === 'scam' ? rawLabel : null;
  if (Number.isNaN(risk)) {
    if (!verdict) throw new Error('Verdict has neither a label nor a risk score');
    risk = verdict === 'scam' ? 85 : verdict === 'suspicious' ? 50 : 10;
  }
  risk = Math.round(clamp(risk, 0, 100));
  verdict ??= labelForRisk(risk);
  const [lo, hi] = BANDS[verdict];
  risk = clamp(risk, lo, hi);

  let confidence = Number(o.confidence);
  if (!Number.isFinite(confidence)) confidence = 0.5;
  if (confidence > 1) confidence /= 100;
  confidence = clamp(confidence, 0, 1);

  const category = (CATEGORIES as readonly string[]).includes(String(o.category))
    ? (o.category as Category)
    : verdict === 'safe'
      ? 'none'
      : 'other';

  const tactics: TacticFinding[] = [];
  const seen = new Set<string>();
  if (Array.isArray(o.tactics)) {
    for (const t of o.tactics) {
      if (!t || typeof t !== 'object') continue;
      const tt = t as Record<string, unknown>;
      const type = String(tt.type);
      if (!(TACTICS as readonly string[]).includes(type)) continue;
      const quote = str(tt.quote, 240).replace(/^["'“”‘’]+|["'“”‘’]+$/g, '');
      const key = `${type}:${quote.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      tactics.push({ type: type as Tactic, quote, why: str(tt.why, 300) });
      if (tactics.length >= 8) break;
    }
  }

  const advice = Array.isArray(o.advice)
    ? o.advice.map((a) => str(a, 240)).filter(Boolean).slice(0, 4)
    : [];

  const out: Verdict = {
    verdict,
    risk,
    confidence,
    category,
    tactics,
    summary: str(o.summary, 600) || defaultSummary(verdict),
    advice: advice.length ? advice : defaultAdvice(verdict),
  };
  if (typeof o.agrees_with_first_opinion === 'boolean') out.agrees = o.agrees_with_first_opinion;
  return out;
}

function defaultSummary(v: VerdictLabel): string {
  if (v === 'scam') return 'This message shows strong signs of a scam.';
  if (v === 'suspicious') return 'Parts of this message are worth a second look before you act.';
  return 'Nothing in this message looks like a scam.';
}

export function defaultAdvice(v: VerdictLabel): string[] {
  if (v === 'safe') return ['No action needed. If anything changes, like a sudden request for money, check again.'];
  return [
    "Don't click links, reply, or send money or codes from this message.",
    'Contact the person or company through a number or app you already trust.',
    ...(v === 'scam' ? ['Report it, then delete it.'] : []),
  ];
}

export interface EscalationConfig {
  minConfidence: number;
  riskLow: number;
  riskHigh: number;
}

export interface EscalationInput {
  first: Verdict | null;
  signalScore: number;
  truncated: boolean;
  forced?: boolean;
}

/**
 * The hybrid routing policy: when does a message deserve a cloud second opinion?
 * Thresholds come from Remote Config, so they can be tuned for everyone without a release.
 */
export function decideEscalation(input: EscalationInput, cfg: EscalationConfig): string[] {
  const reasons: string[] = [];
  const { first, signalScore, truncated, forced } = input;
  if (forced) reasons.push('You asked for a second opinion');
  if (!first) {
    reasons.push('The first pass did not produce a usable answer');
    return reasons;
  }
  if (truncated) reasons.push('The message is longer than the on-device model can read in one go');
  if (first.confidence < cfg.minConfidence) {
    reasons.push(`Low confidence (${Math.round(first.confidence * 100)}% < ${Math.round(cfg.minConfidence * 100)}%)`);
  }
  if (first.risk >= cfg.riskLow && first.risk < cfg.riskHigh) {
    reasons.push(`Risk ${first.risk} is in the grey zone (${cfg.riskLow}–${cfg.riskHigh})`);
  }
  if (signalScore >= 50 && first.verdict === 'safe') {
    reasons.push('Pattern checks found warning signs the AI rated safe');
  }
  if (signalScore === 0 && first.verdict === 'scam' && first.confidence < 0.9) {
    reasons.push('The AI flagged a scam that no pattern check supports');
  }
  return reasons;
}

/** Last-resort verdict when no model is reachable (offline and no on-device model). */
export function patternVerdict(score: number, signals: { tactic: string; label: string; match: string }[]): Verdict {
  const risk = Math.min(100, score);
  const verdict = labelForRisk(risk);
  const tactics: TacticFinding[] = signals
    .filter((s) => (TACTICS as readonly string[]).includes(s.tactic))
    .slice(0, 6)
    .map((s) => ({ type: s.tactic as Tactic, quote: s.match, why: s.label }));
  return {
    verdict,
    risk: clamp(risk, ...BANDS[verdict]),
    confidence: 0.4,
    category: verdict === 'safe' ? 'none' : 'other',
    tactics,
    summary:
      verdict === 'safe'
        ? 'Pattern checks found no warning signs. No AI model was available, so this is a quick check only.'
        : `Pattern checks found ${signals.length} warning sign${signals.length === 1 ? '' : 's'}. No AI model was available, so treat this as a quick check.`,
    advice: defaultAdvice(verdict),
  };
}

/**
 * Instant, offline pattern checks. The phrase patterns are delivered by Remote Config,
 * so new scam wording can be pushed to every user without shipping a release.
 */

export interface ThreatPatternDef {
  id: string;
  label: string;
  tactic: string;
  pattern: string;
  flags?: string;
  weight: number;
}

export interface ThreatPattern extends ThreatPatternDef {
  re: RegExp;
}

export interface Signal {
  id: string;
  label: string;
  tactic: string;
  match: string;
  weight: number;
}

export function compilePatterns(defs: unknown): ThreatPattern[] {
  if (!Array.isArray(defs)) return [];
  const out: ThreatPattern[] = [];
  for (const d of defs) {
    if (!d || typeof d !== 'object') continue;
    const def = d as Partial<ThreatPatternDef>;
    if (typeof def.id !== 'string' || typeof def.pattern !== 'string' || def.pattern.length > 2000) continue;
    const weight = Number(def.weight);
    if (!Number.isFinite(weight) || weight <= 0) continue;
    try {
      const flags = (def.flags ?? 'i').replace(/[^imsu]/g, '');
      out.push({
        id: def.id,
        label: typeof def.label === 'string' ? def.label : def.id,
        tactic: typeof def.tactic === 'string' ? def.tactic : 'other',
        pattern: def.pattern,
        flags,
        weight: Math.min(weight, 50),
        re: new RegExp(def.pattern, flags),
      });
    } catch {
      // A bad pattern from config must never break scanning.
    }
  }
  return out;
}

const SHORTENERS = new Set([
  'bit.ly', 'tinyurl.com', 't.ly', 'is.gd', 'cutt.ly', 'rb.gy', 'ow.ly', 'shorturl.at', 'tiny.cc', 's.id', 'buff.ly',
  'rebrand.ly', 'shorte.st', 'v.gd', 'qrco.de', 'lnkd.in',
]);
const RISKY_TLDS = new Set([
  'top', 'xyz', 'icu', 'click', 'live', 'rest', 'zip', 'mov', 'cam', 'buzz', 'sbs', 'cfd', 'shop', 'online', 'site',
  'info', 'win', 'bid', 'loan', 'work', 'support', 'help', 'vip', 'cyou', 'lol', 'monster', 'quest',
]);
const HOST_WORDS = /(verify|secure|login|signin|sign-in|account|update|redeliver|delivery|parcel|support|billing|refund|wallet|confirm|unlock|reward|claim|bonus)/i;

const URL_RE =
  /\b(?:https?:\/\/|www\.)[^\s<>"'()[\]]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|top|xyz|icu|click|live|info|shop|online|site|rest|zip|link|co|io|me|ly|app|support|help|vip)\/[^\s<>"'()[\]]*/gi;

export function extractHosts(text: string): string[] {
  const hosts = new Set<string>();
  for (const m of text.matchAll(URL_RE)) {
    const raw = m[0].replace(/[.,;:!?]+$/, '');
    try {
      const host = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.toLowerCase();
      if (host) hosts.add(host);
    } catch {
      // Not a URL after all.
    }
  }
  return [...hosts];
}

function linkSignals(text: string): Signal[] {
  const out: Signal[] = [];
  const add = (id: string, label: string, match: string, weight: number) => {
    if (!out.some((s) => s.id === id)) out.push({ id, label, tactic: 'link_deception', match, weight });
  };
  for (const host of extractHosts(text)) {
    const tld = host.split('.').pop() ?? '';
    if (SHORTENERS.has(host)) add('link-shortener', 'Shortened link hides where it goes', host, 15);
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) add('link-ip', 'Link points to a raw IP address', host, 25);
    if (host.includes('xn--')) add('link-punycode', 'Link uses look-alike characters', host, 25);
    if (RISKY_TLDS.has(tld)) add('link-tld', `Link uses a domain ending (.${tld}) common in scams`, host, 15);
    if (HOST_WORDS.test(host) && (host.split('-').length > 1 || RISKY_TLDS.has(tld))) {
      add('link-wording', 'Link domain is dressed up with account or delivery words', host, 10);
    }
    if (/[a-z][01][a-z]|[a-z]rn[a-z]/.test(host.replace(/\.[^.]+$/, '')) && /(?:paypa1|rnicrosoft|arnazon|g00gle|app1e|netf1ix|0utlook)/.test(host)) {
      add('link-lookalike', 'Link imitates a well-known brand name', host, 25);
    }
  }
  return out;
}

export function scanSignals(text: string, patterns: ThreatPattern[]): { signals: Signal[]; score: number } {
  const signals: Signal[] = [];
  for (const p of patterns) {
    const m = p.re.exec(text);
    p.re.lastIndex = 0;
    if (m && m[0].trim()) {
      signals.push({ id: p.id, label: p.label, tactic: p.tactic, match: m[0].trim().slice(0, 80), weight: p.weight });
    }
  }
  signals.push(...linkSignals(text));
  const score = Math.min(100, signals.reduce((sum, s) => sum + s.weight, 0));
  return { signals, score };
}

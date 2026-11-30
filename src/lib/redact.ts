/**
 * Local, deterministic redaction. Runs before any text can leave the device.
 *
 * Personal details are swapped for stable tokens like [PHONE_1]. The token map
 * never leaves the browser, so cloud answers can be "rehydrated" locally.
 */

export type PiiKind =
  | 'EMAIL'
  | 'URLPARAMS'
  | 'IBAN'
  | 'CARD'
  | 'SSN'
  | 'SORTCODE'
  | 'DOB'
  | 'CODE'
  | 'ACCOUNT'
  | 'PHONE'
  | 'IP'
  | 'ADDRESS'
  | 'POSTCODE'
  | 'NAME';

export interface Redaction {
  token: string;
  kind: PiiKind;
  value: string;
  /** Who found it: deterministic rules, or Gemini Nano on this device. */
  by: 'rules' | 'device';
}

export interface RedactionResult {
  text: string;
  items: Redaction[];
}

export const KIND_LABELS: Record<PiiKind, string> = {
  EMAIL: 'Email address',
  URLPARAMS: 'Link tracking parameters',
  IBAN: 'IBAN',
  CARD: 'Card number',
  SSN: 'Social Security number',
  SORTCODE: 'Sort code',
  DOB: 'Date of birth',
  CODE: 'Security code',
  ACCOUNT: 'Account number',
  PHONE: 'Phone number',
  IP: 'IP address',
  ADDRESS: 'Street address',
  POSTCODE: 'Postcode',
  NAME: 'Name',
};

interface Rule {
  kind: PiiKind;
  re: RegExp;
  /** Redact only this capture group instead of the whole match. */
  group?: number;
  test?: (value: string) => boolean;
}

const TOKEN_RE = /\[[A-Z]+_\d+\]/;
const TOKEN_GLOBAL_RE = /\[[A-Z]+_\d+\]/g;

/** Capitalised words that follow "Hi"/"Dear" but are not personal names. */
const NOT_NAMES = new Set(
  [
    'mum', 'mom', 'mam', 'mummy', 'mommy', 'dad', 'daddy', 'papa', 'mama', 'gran', 'granny', 'grandma', 'grandpa',
    'customer', 'customers', 'client', 'sir', 'madam', 'madame', 'user', 'friend', 'friends', 'team', 'all', 'there',
    'everyone', 'valued', 'member', 'members', 'dear', 'sweetie', 'honey', 'babe', 'love', 'darling', 'mate', 'guys',
    'again', 'good', 'from', 'the', 'this', 'we', 'you', 'your', 'our', 'please', 'thanks', 'thank', 'regards',
    'support', 'admin', 'manager', 'hr', 'recruiter', 'applicant', 'candidate', 'beneficiary', 'winner', 'account',
    'holder', 'cardholder', 'parent', 'neighbour', 'neighbor', 'son', 'daughter', 'sis', 'bro', 'mr', 'mrs', 'ms', 'dr',
    'i', 'i\'m', 'just', 'quick', 'hope', 'happy', 'morning', 'afternoon', 'evening', 'today', 'tomorrow',
  ],
);

function notGeneric(value: string): boolean {
  const first = value.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  return first.length > 1 && !NOT_NAMES.has(first);
}

function digitCount(value: string): number {
  return value.replace(/\D/g, '').length;
}

export function luhn(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (double) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    double = !double;
  }
  return sum % 10 === 0;
}

const NAME = '[A-Z][a-z]+(?:-[A-Z][a-z]+)?';
const NAME_PAIR = `(${NAME}(?:[ \\t]+${NAME})?)`;

// Order matters: specific formats first so a card number is never half-eaten by the phone rule.
const RULES: Rule[] = [
  { kind: 'EMAIL', re: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi },
  { kind: 'URLPARAMS', re: /(?:https?:\/\/|www\.)[^\s?#<>"']+(\?[^\s#<>"']+)/gi, group: 1 },
  { kind: 'IBAN', re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g },
  { kind: 'CARD', re: /\b\d(?:[ -]?\d){12,18}\b/g, test: luhn },
  { kind: 'SSN', re: /\b\d{3}-\d{2}-\d{4}\b/g },
  { kind: 'SORTCODE', re: /\b\d{2}-\d{2}-\d{2}\b/g },
  { kind: 'DOB', re: /\b(?:born(?: on)?|DOB|date of birth)\b\W{0,5}(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})/gi, group: 1 },
  {
    kind: 'CODE',
    re: /\b(?:code|OTP|PIN|passcode|password)\b(?:\s+(?:is|was))?\s*[:=]?\s*(\d{4,8})\b/gi,
    group: 1,
  },
  {
    kind: 'ACCOUNT',
    re: /\b(?:account|acct|a\/c|customer|member|policy|card ending(?: in)?)(?:\s*(?:no\.?|number|num|#|id))?\s*[:#]?\s*(\d[\d -]{2,18}\d)\b/gi,
    group: 1,
    test: (v) => digitCount(v) >= 4,
  },
  {
    kind: 'PHONE',
    re: /(?<![\w£$€¥.,])\+?\(?\d[\d ().-]{7,16}\d\b/g,
    test: (v) => {
      const n = digitCount(v);
      return n >= 9 && n <= 15 && !/^\d{4}-\d{2}-\d{2}$/.test(v.trim());
    },
  },
  { kind: 'IP', re: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g },
  {
    kind: 'ADDRESS',
    re: /\b\d{1,5}[ \t]+(?:[A-Z][a-z]+[ \t]+){1,3}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Drive|Dr|Close|Court|Ct|Way|Boulevard|Blvd|Place|Pl|Crescent|Terrace|Gardens|Square|Sq)\b\.?/g,
  },
  { kind: 'POSTCODE', re: /\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b/g },
  {
    kind: 'NAME',
    re: new RegExp(`\\b(?:[Hh]i|[Hh]ello|[Dd]ear|[Hh]ey|[Hh]iya|[Mm]orning)[ \\t]+${NAME_PAIR}`, 'g'),
    group: 1,
    test: notGeneric,
  },
  {
    kind: 'NAME',
    re: new RegExp(
      `\\b(?:[Kk]ind [Rr]egards|[Bb]est [Rr]egards|[Rr]egards|[Tt]hanks|[Tt]hank you|[Cc]heers|[Ss]incerely|[Bb]est|[Ll]ove|[Yy]ours(?: truly| sincerely)?)[,!.]?[ \\t]*\\r?\\n?[ \\t]*${NAME_PAIR}`,
      'g',
    ),
    group: 1,
    test: notGeneric,
  },
  {
    kind: 'NAME',
    re: new RegExp(`\\b(?:[Mm]y name is|I'm|I am|[Tt]his is|[Ii]t's)[ \\t]+${NAME_PAIR}`, 'g'),
    group: 1,
    test: notGeneric,
  },
  {
    kind: 'NAME',
    re: new RegExp(`\\b(?:[Aa]ccount name|[Pp]ayee|[Bb]eneficiary|[Rr]ecipient|[Nn]ame)[ \\t]*[:-]?[ \\t]*${NAME_PAIR}`, 'g'),
    group: 1,
    test: notGeneric,
  },
  {
    // Sign-offs such as "See you soon - Priya".
    kind: 'NAME',
    re: new RegExp(`(?<=^|\\s)[-–—~][ \\t]*${NAME_PAIR}[ \\t]*$`, 'gm'),
    group: 1,
    test: notGeneric,
  },
];

class TokenBook {
  private byKey = new Map<string, Redaction>();
  private counters = new Map<PiiKind, number>();
  readonly items: Redaction[];

  constructor(existing: Redaction[] = []) {
    this.items = [...existing];
    for (const item of existing) {
      this.byKey.set(`${item.kind}:${item.value}`, item);
      const n = Number(item.token.match(/_(\d+)\]$/)?.[1] ?? 0);
      this.counters.set(item.kind, Math.max(this.counters.get(item.kind) ?? 0, n));
    }
  }

  tokenFor(kind: PiiKind, value: string, by: Redaction['by']): string {
    const key = `${kind}:${value}`;
    const found = this.byKey.get(key);
    if (found) return found.token;
    const n = (this.counters.get(kind) ?? 0) + 1;
    this.counters.set(kind, n);
    const item: Redaction = { token: `[${kind}_${n}]`, kind, value, by };
    this.byKey.set(key, item);
    this.items.push(item);
    return item.token;
  }
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Replace every remaining occurrence of a literal value, outside existing tokens. */
function replaceLiteral(text: string, value: string, token: string): string {
  const startsWord = /^\w/.test(value);
  const endsWord = /\w$/.test(value);
  const re = new RegExp(`${startsWord ? '(?<!\\w)' : ''}${escapeRegExp(value)}${endsWord ? '(?!\\w)' : ''}`, 'g');
  return splitAroundTokens(text, (chunk) => chunk.replace(re, token));
}

/** Apply fn only to text between tokens, so tokens are never rewritten. */
function splitAroundTokens(text: string, fn: (chunk: string) => string): string {
  let out = '';
  let last = 0;
  for (const m of text.matchAll(TOKEN_GLOBAL_RE)) {
    out += fn(text.slice(last, m.index)) + m[0];
    last = (m.index ?? 0) + m[0].length;
  }
  return out + fn(text.slice(last));
}

export function redact(input: string): RedactionResult {
  const book = new TokenBook();
  let text = input;

  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    text = splitAroundTokens(text, (chunk) =>
      chunk.replace(rule.re, (...args: unknown[]) => {
        const match = args[0] as string;
        const raw = rule.group ? (args[rule.group] as string | undefined) : match;
        const value = raw?.trim();
        if (!raw || !value || TOKEN_RE.test(value) || (rule.test && !rule.test(value))) return match;
        const token = book.tokenFor(rule.kind, value, 'rules');
        if (!rule.group) return match.replace(value, token);
        const idx = match.lastIndexOf(value);
        return match.slice(0, idx) + token + match.slice(idx + value.length);
      }),
    );
  }

  // A name spotted in a greeting is redacted everywhere it appears.
  for (const item of book.items.filter((i) => i.kind === 'NAME')) {
    text = replaceLiteral(text, item.value, item.token);
    for (const part of item.value.split(/\s+/).filter((p) => p.length > 2 && notGeneric(p))) {
      if (part === item.value) continue;
      // Only create a token when the part still appears on its own, so counts stay honest.
      const probe = replaceLiteral(text, part, '\u0000');
      if (probe !== text) text = replaceLiteral(text, part, book.tokenFor('NAME', part, 'rules'));
    }
  }

  return { text, items: book.items };
}

export interface ExtraDetail {
  text: string;
  kind: 'NAME' | 'ADDRESS' | 'ACCOUNT';
}

/** Merge details found by the on-device model into an existing redaction. */
export function redactExtra(base: RedactionResult, original: string, extras: ExtraDetail[]): RedactionResult {
  const book = new TokenBook(base.items);
  let text = base.text;
  const known = new Set(base.items.map((i) => i.value.toLowerCase()));
  const sorted = [...extras].sort((a, b) => b.text.length - a.text.length);
  for (const extra of sorted) {
    const value = extra.text.trim();
    if (value.length < 2 || value.length > 80 || TOKEN_RE.test(value)) continue;
    if (known.has(value.toLowerCase()) || !original.includes(value)) continue;
    if (extra.kind === 'NAME' && !notGeneric(value)) continue;
    const token = book.tokenFor(extra.kind, value, 'device');
    const next = replaceLiteral(text, value, token);
    if (next === text) {
      // Nothing left to replace (already covered by another token): drop the unused entry.
      book.items.splice(book.items.findIndex((i) => i.token === token), 1);
      continue;
    }
    text = next;
    known.add(value.toLowerCase());
  }
  return { text, items: book.items };
}

/** Re-apply every known redaction to text (e.g. a model summary written before new details were found). */
export function applyTokens(text: string, items: Redaction[]): string {
  let out = text;
  for (const item of [...items].sort((a, b) => b.value.length - a.value.length)) {
    out = replaceLiteral(out, item.value, item.token);
  }
  return out;
}

/** Put the real values back. Runs locally on model output. */
export function restore(text: string, items: Redaction[]): string {
  if (!text || items.length === 0) return text;
  const map = new Map(items.map((i) => [i.token, i.value]));
  return text.replace(TOKEN_GLOBAL_RE, (t) => map.get(t) ?? t);
}

export function countTokens(text: string): number {
  return text.match(TOKEN_GLOBAL_RE)?.length ?? 0;
}

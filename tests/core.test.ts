import { describe, expect, it } from 'vitest';
import { redact, redactExtra, restore, luhn } from '../src/lib/redact';
import { compilePatterns, scanSignals } from '../src/lib/heuristics';
import { decideEscalation, normalizeVerdict, parseModelJson, type Verdict } from '../src/lib/verdict';
import defs from '../src/lib/threat-patterns.json';

const patterns = compilePatterns(defs);

describe('redact', () => {
  it('removes contact and financial details', () => {
    const input =
      'Hi Sarah Jones, call +44 7700 900123 or email sarah.j@example.com. Card 4111 1111 1111 1111, IBAN GB82 WEST 1234 5698 7654 32, sort code 12-34-56.';
    const { text, items } = redact(input);
    for (const secret of ['Sarah', 'Jones', '7700 900123', 'sarah.j@example.com', '4111 1111 1111 1111', 'GB82', '12-34-56']) {
      expect(text).not.toContain(secret);
    }
    expect(items.map((i) => i.kind)).toEqual(expect.arrayContaining(['NAME', 'PHONE', 'EMAIL', 'CARD', 'IBAN', 'SORTCODE']));
    expect(restore(text, items)).toBe(input);
  });

  it('keeps scam evidence such as amounts, dates and domains', () => {
    const { text } = redact('Pay the £1.99 redelivery fee by 12/05 at https://royal-mail-redeliver.top/pay?id=88213&u=jane');
    expect(text).toContain('£1.99');
    expect(text).toContain('12/05');
    expect(text).toContain('royal-mail-redeliver.top/pay');
    expect(text).not.toContain('u=jane');
  });

  it('removes one-time codes and account numbers but not generic greetings', () => {
    const { text } = redact('Hi Mum, your code is 482913. Account number: 12345678. Dear customer, thanks.');
    expect(text).toContain('Hi Mum');
    expect(text).toContain('Dear customer');
    expect(text).not.toContain('482913');
    expect(text).not.toContain('12345678');
  });

  it('only accepts real card numbers', () => {
    expect(luhn('4111 1111 1111 1111')).toBe(true);
    expect(luhn('4111 1111 1111 1112')).toBe(false);
  });

  it('merges details found on-device and restores them', () => {
    const original = 'Send it to Priya at 4 Elm Row before Friday.';
    const base = redact(original);
    const merged = redactExtra(base, original, [
      { text: 'Priya', kind: 'NAME' },
      { text: '4 Elm Row', kind: 'ADDRESS' },
      { text: 'Not in text', kind: 'NAME' },
    ]);
    expect(merged.text).not.toContain('Priya');
    expect(merged.text).not.toContain('Elm Row');
    expect(merged.items.every((i) => i.value !== 'Not in text')).toBe(true);
    expect(restore(merged.text, merged.items)).toBe(original);
  });
});

describe('heuristics', () => {
  it('flags a delivery scam', () => {
    const { score, signals } = scanSignals(
      'Your parcel is on hold. Pay the redelivery fee within 24 hours at bit.ly/3xYz or it will be returned to sender.',
      patterns,
    );
    expect(score).toBeGreaterThanOrEqual(50);
    expect(signals.map((s) => s.id)).toEqual(expect.arrayContaining(['urgency', 'small-fee', 'link-shortener']));
  });

  it('stays quiet on an ordinary message', () => {
    expect(scanSignals('Are we still on for dinner at 7? I booked the usual place.', patterns).score).toBe(0);
  });

  it('ignores broken patterns from config', () => {
    expect(compilePatterns([{ id: 'bad', pattern: '(', weight: 10 }, { id: 'ok', pattern: 'x', weight: 5 }])).toHaveLength(1);
  });
});

describe('verdict', () => {
  it('parses fenced JSON and clamps contradictory scores', () => {
    const v = normalizeVerdict(parseModelJson('```json\n{"verdict":"safe","risk":90,"confidence":80,"tactics":[{"type":"bogus","quote":"x","why":"y"}]}\n```'));
    expect(v.verdict).toBe('safe');
    expect(v.risk).toBeLessThanOrEqual(40);
    expect(v.confidence).toBe(0.8);
    expect(v.tactics).toHaveLength(0);
    expect(v.advice.length).toBeGreaterThan(0);
  });

  const cfg = { minConfidence: 0.75, riskLow: 35, riskHigh: 70 };
  const base: Verdict = { verdict: 'scam', risk: 92, confidence: 0.95, category: 'delivery', tactics: [], summary: '', advice: [] };

  it('keeps clear cases on the device', () => {
    expect(decideEscalation({ first: base, signalScore: 60, truncated: false }, cfg)).toEqual([]);
  });

  it('escalates grey-zone and contradictory cases', () => {
    expect(decideEscalation({ first: { ...base, verdict: 'suspicious', risk: 50 }, signalScore: 20, truncated: false }, cfg)).toHaveLength(1);
    expect(decideEscalation({ first: { ...base, verdict: 'safe', risk: 10 }, signalScore: 70, truncated: false }, cfg)).toHaveLength(1);
    expect(decideEscalation({ first: { ...base, confidence: 0.5 }, signalScore: 60, truncated: false }, cfg)).toHaveLength(1);
    expect(decideEscalation({ first: null, signalScore: 0, truncated: false }, cfg)).toHaveLength(1);
  });
});

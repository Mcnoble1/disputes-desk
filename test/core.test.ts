import { describe, expect, it } from 'vitest';
import { daysLeft, deadlinesFor, urgency } from '../src/core/deadlines';
import { evaluateGate, gateMessage, missingEvidence } from '../src/core/gate';
import { formatMoney, parseNotification } from '../src/core/intake';
import { REASONS, findReason } from '../src/core/rules';
import type { Dispute } from '../src/core/types';

const NOW = new Date('2026-12-10T09:00:00.000Z');

const base = (over: Partial<Dispute> = {}): Dispute => ({
  scheme: 'visa',
  reasonCode: '13.1',
  stage: 'chargeback',
  amountMinor: 4_500_000,
  currency: 'NGN',
  arn: '74987506123456789012345',
  cardLast4: '4242',
  merchantId: 'M-1001',
  merchantName: 'Ikeja Gadgets',
  transactionDate: '2026-11-20',
  receivedAt: '2026-12-01T10:00:00.000Z',
  evidence: {},
  ...over,
});

describe('reason catalogue', () => {
  it('has unique scheme and code pairs, each with required evidence', () => {
    const keys = REASONS.map((r) => `${r.scheme}:${r.code}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const r of REASONS) expect(r.required.length).toBeGreaterThan(0);
  });

  it('finds codes per scheme only', () => {
    expect(findReason('visa', '13.1')?.title).toMatch(/not received/);
    expect(findReason('mastercard', '13.1')).toBeUndefined();
    expect(findReason('mastercard', ' 4837 ')?.category).toBe('fraud');
  });
});

describe('deadlines', () => {
  it('uses scheme response windows with merchant and submit buffers', () => {
    const d = deadlinesFor(base());
    expect(d.schemeDue).toBe('2026-12-31T10:00:00.000Z');
    expect(d.merchantEvidenceDue).toBe('2026-12-21T10:00:00.000Z');
    expect(d.submitBy).toBe('2026-12-29T10:00:00.000Z');
    expect(deadlinesFor(base({ scheme: 'mastercard', reasonCode: '4853' })).schemeDue).toBe('2027-01-15T10:00:00.000Z');
  });

  it('rates urgency', () => {
    expect(urgency('2026-12-09T00:00:00.000Z', NOW)).toBe('overdue');
    expect(urgency('2026-12-10T20:00:00.000Z', NOW)).toBe('today');
    expect(urgency('2026-12-13T09:00:00.000Z', NOW)).toBe('soon');
    expect(urgency('2026-12-30T09:00:00.000Z', NOW)).toBe('ok');
    expect(daysLeft('2026-12-13T09:00:00.000Z', NOW)).toBe(3);
  });
});

describe('gate', () => {
  const ready = base({
    evidence: {
      'proof-of-delivery': { status: 'received', source: 'att-1' },
      'delivery-address-match': { status: 'waived', note: 'Digital delivery to account email' },
    },
    preparedBy: 'analyst-a',
    draftedAt: '2026-12-09T12:00:00.000Z',
  });

  it('allows a complete, drafted response approved by a second person', () => {
    const r = evaluateGate(ready, 'lead-b', NOW);
    expect(r.allowed).toBe(true);
    expect(gateMessage(r)).toMatch(/approved/);
  });

  it('blocks self-approval', () => {
    const r = evaluateGate(ready, 'analyst-a', NOW);
    expect(r.allowed).toBe(false);
    expect(r.checks.find((c) => c.id === 'maker-checker')?.ok).toBe(false);
    expect(gateMessage(r)).toMatch(/second person/);
  });

  it('lists missing required evidence', () => {
    const d = base({ evidence: { 'proof-of-delivery': { status: 'received' } }, preparedBy: 'a', draftedAt: 'x' });
    expect(missingEvidence(d)).toEqual(['delivery-address-match']);
    expect(gateMessage(evaluateGate(d, 'b', NOW))).toMatch(/Delivery address/);
  });

  it('blocks after the scheme deadline', () => {
    const r = evaluateGate({ ...ready, receivedAt: '2026-10-01T00:00:00.000Z' }, 'lead-b', NOW);
    expect(r.checks.find((c) => c.id === 'deadline')?.ok).toBe(false);
  });

  it('blocks undrafted responses and unknown codes', () => {
    expect(evaluateGate({ ...ready, draftedAt: undefined }, 'lead-b', NOW).allowed).toBe(false);
    expect(evaluateGate({ ...ready, reasonCode: '99.9' }, 'lead-b', NOW).checks[0]?.ok).toBe(false);
  });
});

describe('intake', () => {
  const body = {
    scheme: 'Visa',
    reasonCode: '13.1',
    amountMinor: 4_500_000,
    currency: 'ngn',
    arn: '74987506123456789012345',
    cardLast4: '4242',
    merchantId: 'M-1001',
    merchantName: 'Ikeja Gadgets',
    transactionDate: '2026-11-20',
  };

  it('parses a valid notification and defaults the stage and received time', () => {
    const r = parseNotification(body, NOW);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.dispute.scheme).toBe('visa');
      expect(r.dispute.currency).toBe('NGN');
      expect(r.dispute.stage).toBe('chargeback');
      expect(r.dispute.receivedAt).toBe(NOW.toISOString());
    }
  });

  it('rejects bad input with every error listed', () => {
    const r = parseNotification({ ...body, scheme: 'amex', cardLast4: '4242424242424242', amountMinor: 12.5 }, NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.length).toBe(3);
    expect(parseNotification('nope', NOW).ok).toBe(false);
    const wrong = parseNotification({ ...body, reasonCode: '4837' }, NOW);
    expect(!wrong.ok && wrong.errors[0]).toMatch(/not in the visa catalogue/);
  });

  it('formats money from minor units', () => {
    expect(formatMoney(4_500_000, 'NGN')).toMatch(/45,000\.00/);
  });
});

describe('merchant email', () => {
  const body = {
    scheme: 'visa', reasonCode: '13.1', amountMinor: 100, currency: 'ngn', arn: 'A', cardLast4: '4242',
    merchantId: 'M', transactionDate: '2026-11-20',
  };
  it('is optional, lower-cased and checked', () => {
    const ok = parseNotification({ ...body, merchantEmail: 'Ops@Shop.NG' }, NOW);
    expect(ok.ok && ok.dispute.merchantEmail).toBe('ops@shop.ng');
    expect(parseNotification({ ...body, merchantEmail: 'nope' }, NOW).ok).toBe(false);
    const none = parseNotification(body, NOW);
    expect(none.ok && none.dispute.merchantEmail).toBeUndefined();
  });
});

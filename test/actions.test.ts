import { describe, expect, it } from 'vitest';
import { markDrafted, markPrepared, setEvidence, setOutcome } from '../src/core/actions';
import { evaluateGate } from '../src/core/gate';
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

const unwrap = (r: ReturnType<typeof setEvidence>): Dispute => {
  if (!r.ok) throw new Error(r.error);
  return r.dispute;
};

describe('panel actions', () => {
  it('records evidence with who and when', () => {
    const d = unwrap(setEvidence(base(), 'proof-of-delivery', 'received', 'ana', NOW));
    expect(d.evidence['proof-of-delivery']).toEqual({ status: 'received', by: 'ana', at: NOW.toISOString() });
  });

  it('needs a reason to waive', () => {
    expect(setEvidence(base(), 'proof-of-delivery', 'waived', 'ana', NOW, '  ').ok).toBe(false);
    const d = unwrap(setEvidence(base(), 'proof-of-delivery', 'waived', 'ana', NOW, 'Collected in store'));
    expect(d.evidence['proof-of-delivery']?.note).toBe('Collected in store');
  });

  it('clears the draft when evidence changes after it was marked ready', () => {
    const ready = unwrap(markPrepared(base(), 'ana', NOW));
    const changed = unwrap(setEvidence(ready, 'proof-of-delivery', 'missing', 'ana', NOW));
    expect(changed.draftedAt).toBeUndefined();
    expect(changed.preparedBy).toBeUndefined();
  });

  it('walks the golden journey: preparer is blocked, a second person passes', () => {
    let d = unwrap(setEvidence(base(), 'proof-of-delivery', 'received', 'ana', NOW));
    d = unwrap(setEvidence(d, 'delivery-address-match', 'received', 'ana', NOW));
    d = unwrap(markPrepared(d, 'ana', NOW));
    expect(evaluateGate(d, 'ana', NOW).allowed).toBe(false);
    expect(evaluateGate(d, 'lead', NOW).allowed).toBe(true);
  });

  it('locks a closed case', () => {
    const closed = unwrap(setOutcome(base(), 'won'));
    expect(setEvidence(closed, 'proof-of-delivery', 'received', 'ana', NOW).ok).toBe(false);
    expect(markPrepared(closed, 'ana', NOW).ok).toBe(false);
  });

  it('an assistant draft never counts as the preparer', () => {
    let d = unwrap(setEvidence(base(), 'proof-of-delivery', 'received', 'ana', NOW));
    d = unwrap(setEvidence(d, 'delivery-address-match', 'received', 'ana', NOW));
    d = unwrap(markDrafted(d, NOW));
    expect(d.preparedBy).toBeUndefined();
    expect(evaluateGate(d, 'lead', NOW).allowed).toBe(false);
  });

  it('records which attachment proves a received item', () => {
    const d = unwrap(setEvidence(base(), 'proof-of-delivery', 'received', 'ana', NOW, undefined, 'courier-receipt.pdf'));
    expect(d.evidence['proof-of-delivery']?.source).toBe('courier-receipt.pdf');
    const reset = unwrap(setEvidence(d, 'proof-of-delivery', 'missing', 'ana', NOW, undefined, 'courier-receipt.pdf'));
    expect(reset.evidence['proof-of-delivery']?.source).toBeUndefined();
  });
});

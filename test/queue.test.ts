import { describe, expect, it } from 'vitest';
import { parseDecision } from '../src/core/intake';
import { summarizeQueue } from '../src/core/queue';
import type { Dispute } from '../src/core/types';

const NOW = new Date('2026-12-12T09:00:00.000Z');

const d = (over: Partial<Dispute>): Dispute => ({
  scheme: 'visa',
  reasonCode: '13.1',
  stage: 'chargeback',
  amountMinor: 1_000_000,
  currency: 'NGN',
  arn: 'A',
  cardLast4: '4242',
  merchantId: 'M',
  merchantName: 'Shop',
  transactionDate: '2026-11-20',
  receivedAt: '2026-12-01T09:00:00.000Z',
  evidence: {},
  ...over,
});

describe('queue summary', () => {
  const s = summarizeQueue(
    [
      { key: 'CB-1', dispute: d({ amountMinor: 4_500_000 }) },
      { key: 'CB-2', dispute: d({ receivedAt: '2026-11-15T09:00:00.000Z' }) }, // due Dec 15
      { key: 'CB-3', dispute: d({ receivedAt: '2026-11-01T09:00:00.000Z' }) }, // overdue
      { key: 'CB-4', dispute: d({ currency: 'USD', amountMinor: 24_000 }) },
      { key: 'CB-5', dispute: d({ outcome: 'won', amountMinor: 700_000 }) },
      { key: 'CB-6', dispute: d({ outcome: 'won' }) },
      { key: 'CB-7', dispute: d({ outcome: 'lost' }) },
      { key: 'CB-8', dispute: d({ outcome: 'accepted' }) },
    ],
    NOW,
  );

  it('adds money at risk per currency, open cases only', () => {
    expect(s.open).toBe(4);
    expect(s.atRisk).toEqual([
      { currency: 'NGN', amountMinor: 6_500_000 },
      { currency: 'USD', amountMinor: 24_000 },
    ]);
    expect(s.recovered).toEqual([{ currency: 'NGN', amountMinor: 1_700_000 }]);
  });

  it('counts deadlines and sorts the most urgent first', () => {
    expect(s.overdue).toBe(1);
    expect(s.dueThisWeek).toBe(1);
    expect(s.rows[0]?.key).toBe('CB-3');
    expect(s.rows[0]?.stage).toBe('needs evidence');
  });

  it('leaves accepted liability out of the win rate', () => {
    expect(s.winRate).toBeCloseTo(2 / 3);
    expect(s.byReason[0]).toMatchObject({ won: 2, lost: 1, accepted: 1 });
  });

  it('parses scheme decisions', () => {
    expect(parseDecision({ type: 'decision', arn: 'X', outcome: 'WON' })).toEqual({
      ok: true,
      decision: { arn: 'X', outcome: 'won' },
    });
    expect(parseDecision({ type: 'decision', outcome: 'maybe' }).ok).toBe(false);
  });
});

describe('queue stage', () => {
  it('shows submitted cases as awaiting the scheme', () => {
    const s = summarizeQueue([{ key: 'CB-2', status: 'Submitted', dispute: d({}) }], NOW);
    expect(s.rows[0]?.stage).toBe('submitted');
  });
});

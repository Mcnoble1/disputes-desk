import { daysLeft, deadlinesFor } from './deadlines';
import { missingEvidence } from './gate';
import { findReason } from './rules';
import type { Dispute } from './types';

/** `status` is the work item's workflow status name, when known. */
export type QueueCase = { key: string; dispute: Dispute; status?: string };

export type OpenRow = {
  key: string;
  merchant: string;
  amountMinor: number;
  currency: string;
  label: string;
  schemeDue: string;
  daysLeft: number;
  missing: number;
  stage: 'needs evidence' | 'ready to draft' | 'drafted' | 'ready to submit' | 'submitted';
};

export type ReasonStats = { label: string; won: number; lost: number; accepted: number; winRate: number | null };

export type QueueSummary = {
  open: number;
  atRisk: { currency: string; amountMinor: number }[];
  dueThisWeek: number;
  overdue: number;
  recovered: { currency: string; amountMinor: number }[];
  winRate: number | null;
  byReason: ReasonStats[];
  rows: OpenRow[];
};

const label = (d: Dispute) => `${d.scheme === 'visa' ? 'Visa' : 'Mastercard'} ${d.reasonCode}`;

const addMoney = (totals: Map<string, number>, d: Dispute) =>
  totals.set(d.currency, (totals.get(d.currency) ?? 0) + d.amountMinor);

const toList = (totals: Map<string, number>) =>
  [...totals.entries()]
    .map(([currency, amountMinor]) => ({ currency, amountMinor }))
    .sort((a, b) => b.amountMinor - a.amountMinor);

const rate = (won: number, lost: number) => (won + lost === 0 ? null : won / (won + lost));

/** Everything the team lead's queue page shows, from the disputes stored on work items. */
export const summarizeQueue = (cases: QueueCase[], now: Date): QueueSummary => {
  const atRisk = new Map<string, number>();
  const recovered = new Map<string, number>();
  const reasons = new Map<string, { won: number; lost: number; accepted: number }>();
  const rows: OpenRow[] = [];

  for (const { key, dispute: d, status } of cases) {
    if (d.outcome) {
      const name = `${label(d)} ${findReason(d.scheme, d.reasonCode)?.title ?? ''}`.trim();
      const r = reasons.get(name) ?? { won: 0, lost: 0, accepted: 0 };
      r[d.outcome] += 1;
      reasons.set(name, r);
      if (d.outcome === 'won') addMoney(recovered, d);
      continue;
    }
    addMoney(atRisk, d);
    const due = deadlinesFor(d).schemeDue;
    const missing = missingEvidence(d).length;
    rows.push({
      key,
      merchant: d.merchantName,
      amountMinor: d.amountMinor,
      currency: d.currency,
      label: label(d),
      schemeDue: due,
      daysLeft: daysLeft(due, now),
      missing,
      stage: status?.toLowerCase() === 'submitted' ? 'submitted' : missing > 0 ? 'needs evidence' : d.preparedBy ? 'ready to submit' : d.draftedAt ? 'drafted' : 'ready to draft',
    });
  }

  rows.sort((a, b) => a.daysLeft - b.daysLeft);
  const byReason = [...reasons.entries()]
    .map(([name, r]) => ({ label: name, ...r, winRate: rate(r.won, r.lost) }))
    .sort((a, b) => b.won + b.lost + b.accepted - (a.won + a.lost + a.accepted));
  const won = byReason.reduce((n, r) => n + r.won, 0);
  const lost = byReason.reduce((n, r) => n + r.lost, 0);

  return {
    open: rows.length,
    atRisk: toList(atRisk),
    dueThisWeek: rows.filter((r) => r.daysLeft >= 0 && r.daysLeft <= 7).length,
    overdue: rows.filter((r) => r.daysLeft < 0).length,
    recovered: toList(recovered),
    winRate: rate(won, lost),
    byReason,
    rows,
  };
};

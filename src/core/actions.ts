import { EVIDENCE_LABELS } from './rules';
import type { Dispute, EvidenceKey, EvidenceState } from './types';

export type EvidenceStatus = EvidenceState['status'];
export type Outcome = NonNullable<Dispute['outcome']>;

export const isEvidenceKey = (v: unknown): v is EvidenceKey => typeof v === 'string' && v in EVIDENCE_LABELS;
export const isEvidenceStatus = (v: unknown): v is EvidenceStatus =>
  v === 'missing' || v === 'received' || v === 'waived';
export const isOutcome = (v: unknown): v is Outcome => v === 'won' || v === 'lost' || v === 'accepted';

export type ActionResult = { ok: true; dispute: Dispute } | { ok: false; error: string };

/**
 * Records an evidence item's status. Changing evidence after a response was marked ready
 * clears the draft and its preparer, so nobody can swap evidence after review.
 */
export const setEvidence = (
  dispute: Dispute,
  key: EvidenceKey,
  status: EvidenceStatus,
  by: string,
  now: Date,
  note?: string,
  source?: string,
): ActionResult => {
  if (dispute.outcome) return { ok: false, error: 'This chargeback is closed.' };
  const trimmed = note?.trim();
  if (status === 'waived' && !trimmed) return { ok: false, error: 'Say why this evidence is waived.' };
  const file = status === 'received' ? source?.trim() : undefined;
  const state: EvidenceState = {
    status,
    by,
    at: now.toISOString(),
    ...(trimmed ? { note: trimmed } : {}),
    ...(file ? { source: file } : {}),
  };
  const { draftedAt: _d, preparedBy: _p, ...rest } = dispute;
  return { ok: true, dispute: { ...rest, evidence: { ...dispute.evidence, [key]: state } } };
};

/** The preparer marks the response ready; someone else must then submit it. */
export const markPrepared = (dispute: Dispute, by: string, now: Date): ActionResult => {
  if (dispute.outcome) return { ok: false, error: 'This chargeback is closed.' };
  return { ok: true, dispute: { ...dispute, preparedBy: by, draftedAt: now.toISOString() } };
};

export const setOutcome = (dispute: Dispute, outcome: Outcome): ActionResult => ({
  ok: true,
  dispute: { ...dispute, outcome },
});

/**
 * The assistant saved a draft summary for review. This records that a draft exists but never
 * who prepared the response: a person still has to mark it ready, and someone else must submit it.
 */
export const markDrafted = (dispute: Dispute, now: Date): ActionResult => {
  if (dispute.outcome) return { ok: false, error: 'This chargeback is closed.' };
  return { ok: true, dispute: { ...dispute, draftedAt: now.toISOString() } };
};

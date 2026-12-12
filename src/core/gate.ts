import { deadlinesFor } from './deadlines';
import { EVIDENCE_LABELS, findReason } from './rules';
import type { Dispute, EvidenceKey, GateCheck, GateResult } from './types';

export const missingEvidence = (dispute: Dispute): EvidenceKey[] => {
  const rule = findReason(dispute.scheme, dispute.reasonCode);
  if (!rule) return [];
  return rule.required.filter((key) => {
    const state = dispute.evidence[key];
    return !state || state.status === 'missing';
  });
};

/**
 * Decides whether a chargeback response may be submitted to the scheme.
 * `approverId` is the person moving the work item to "Submitted".
 */
export const evaluateGate = (dispute: Dispute, approverId: string, now: Date): GateResult => {
  const checks: GateCheck[] = [];
  const rule = findReason(dispute.scheme, dispute.reasonCode);

  const missing = missingEvidence(dispute);
  checks.push(
    !rule
      ? { id: 'evidence', ok: false, message: `Unknown reason code ${dispute.scheme} ${dispute.reasonCode}.` }
      : missing.length === 0
        ? { id: 'evidence', ok: true, message: `All ${rule.required.length} required evidence items are present.` }
        : {
            id: 'evidence',
            ok: false,
            message: `Missing evidence for ${rule.code}: ${missing.map((k) => EVIDENCE_LABELS[k]).join('; ')}.`,
          },
  );

  const { schemeDue } = deadlinesFor(dispute);
  checks.push(
    Date.parse(schemeDue) > now.getTime()
      ? { id: 'deadline', ok: true, message: `Scheme deadline ${schemeDue.slice(0, 10)} has not passed.` }
      : { id: 'deadline', ok: false, message: `The scheme deadline passed on ${schemeDue.slice(0, 10)}. Accept liability instead.` },
  );

  checks.push(
    dispute.draftedAt
      ? { id: 'draft', ok: true, message: 'A response has been drafted.' }
      : { id: 'draft', ok: false, message: 'No response has been drafted yet.' },
  );

  checks.push(
    !dispute.preparedBy
      ? { id: 'maker-checker', ok: false, message: 'Nobody is recorded as preparing this response.' }
      : dispute.preparedBy === approverId
        ? { id: 'maker-checker', ok: false, message: 'You prepared this response, so a second person must approve it.' }
        : { id: 'maker-checker', ok: true, message: 'Approved by someone other than the preparer.' },
  );

  return { allowed: checks.every((c) => c.ok), checks };
};

/** One message for Jira's validator error banner. */
export const gateMessage = (result: GateResult): string =>
  result.allowed
    ? 'Chargeback response approved for submission.'
    : `Disputes Desk blocked this submission. ${result.checks
        .filter((c) => !c.ok)
        .map((c) => c.message)
        .join(' ')}`;

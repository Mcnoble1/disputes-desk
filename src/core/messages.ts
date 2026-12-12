import { deadlinesFor } from './deadlines';
import { formatMoney } from './intake';
import { EVIDENCE_LABELS, findReason } from './rules';
import type { Dispute } from './types';

const day = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const schemeName = (d: Dispute): string => (d.scheme === 'visa' ? 'Visa' : 'Mastercard');

export const requestSummary = (d: Dispute): string => {
  const reason = findReason(d.scheme, d.reasonCode);
  return `${schemeName(d)} ${d.reasonCode} · ${formatMoney(d.amountMinor, d.currency)} · ${d.merchantName}${reason ? ` · ${reason.title}` : ''}`;
};

export const requestDescription = (d: Dispute): string => {
  const reason = findReason(d.scheme, d.reasonCode);
  const due = deadlinesFor(d);
  return [
    `A cardholder has disputed a ${formatMoney(d.amountMinor, d.currency)} card payment to ${d.merchantName} (${d.merchantId}).`,
    '',
    `Scheme: ${schemeName(d)}. Reason: ${d.reasonCode}${reason ? `, ${reason.title}` : ''}. Stage: ${d.stage}.`,
    `Card ending ${d.cardLast4}. Transaction date ${d.transactionDate}. ARN ${d.arn}.`,
    '',
    `Merchant evidence due: ${day(due.merchantEvidenceDue)}. Scheme deadline: ${day(due.schemeDue)}.`,
  ].join('\n');
};

/** Public reply to the merchant: exactly what to upload, and by when. */
export const evidenceRequest = (d: Dispute): string => {
  const reason = findReason(d.scheme, d.reasonCode);
  const due = deadlinesFor(d);
  if (!reason) return 'We have received a chargeback on one of your payments. Our team will contact you about evidence.';
  const lines = [
    `Hello ${d.merchantName},`,
    '',
    `A cardholder has disputed a ${formatMoney(d.amountMinor, d.currency)} payment (card ending ${d.cardLast4}, ${d.transactionDate}). The reason given is "${reason.title}".`,
    '',
    `To fight it, please attach the following to this request by ${day(due.merchantEvidenceDue)}:`,
    ...reason.required.map((k) => `• ${EVIDENCE_LABELS[k]} (required)`),
    ...reason.helpful.map((k) => `• ${EVIDENCE_LABELS[k]} (helps your case)`),
    '',
    'If you agree the cardholder is right, reply "accept" and we will close this without a fight.',
  ];
  return lines.join('\n');
};

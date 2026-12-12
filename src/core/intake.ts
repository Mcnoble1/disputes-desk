import { findReason } from './rules';
import type { Dispute, Scheme, Stage } from './types';

export type IntakeResult = { ok: true; dispute: Dispute } | { ok: false; errors: string[] };

const SCHEMES: Scheme[] = ['visa', 'mastercard'];
const STAGES: Stage[] = ['chargeback', 'pre-arbitration', 'arbitration'];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (o: Record<string, unknown>, k: string): string | undefined => {
  const v = o[k];
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
};
const isScheme = (v: string): v is Scheme => SCHEMES.some((s) => s === v);
const isStage = (v: string): v is Stage => STAGES.some((s) => s === v);

/**
 * Parses the processor's chargeback notification (the web trigger body) into a Dispute.
 * Field names follow a simple, documented JSON contract so any processor can map to it.
 */
export const parseNotification = (body: unknown, now: Date): IntakeResult => {
  if (!isRecord(body)) return { ok: false, errors: ['Body must be a JSON object.'] };
  const errors: string[] = [];

  const scheme = str(body, 'scheme')?.toLowerCase();
  if (!scheme || !isScheme(scheme)) errors.push('scheme must be "visa" or "mastercard".');

  const reasonCode = str(body, 'reasonCode');
  if (!reasonCode) errors.push('reasonCode is required.');
  else if (scheme && isScheme(scheme) && !findReason(scheme, reasonCode))
    errors.push(`reasonCode ${reasonCode} is not in the ${scheme} catalogue.`);

  const stageRaw = str(body, 'stage') ?? 'chargeback';
  if (!isStage(stageRaw)) errors.push('stage must be chargeback, pre-arbitration or arbitration.');

  const amount = body.amountMinor;
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0)
    errors.push('amountMinor must be a positive integer (for example 2500000 for NGN 25,000.00).');

  const currency = str(body, 'currency')?.toUpperCase();
  if (!currency || !/^[A-Z]{3}$/.test(currency)) errors.push('currency must be a 3-letter ISO code.');

  const arn = str(body, 'arn');
  if (!arn) errors.push('arn (acquirer reference number) is required.');

  const cardLast4 = str(body, 'cardLast4');
  if (!cardLast4 || !/^\d{4}$/.test(cardLast4)) errors.push('cardLast4 must be 4 digits. Never send the full card number.');

  const merchantId = str(body, 'merchantId');
  if (!merchantId) errors.push('merchantId is required.');

  const transactionDate = str(body, 'transactionDate');
  if (!transactionDate || Number.isNaN(Date.parse(transactionDate))) errors.push('transactionDate must be an ISO date.');

  const merchantEmail = str(body, 'merchantEmail')?.toLowerCase();
  if (merchantEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(merchantEmail)) errors.push('merchantEmail must be an email address.');

  const receivedRaw = str(body, 'receivedAt');
  if (receivedRaw && Number.isNaN(Date.parse(receivedRaw))) errors.push('receivedAt must be an ISO date-time.');

  if (errors.length > 0 || !scheme || !isScheme(scheme) || !reasonCode || !isStage(stageRaw)) return { ok: false, errors };

  return {
    ok: true,
    dispute: {
      scheme,
      reasonCode,
      stage: stageRaw,
      amountMinor: typeof amount === 'number' ? amount : 0,
      currency: currency ?? 'NGN',
      arn: arn ?? '',
      cardLast4: cardLast4 ?? '',
      merchantId: merchantId ?? '',
      merchantName: str(body, 'merchantName') ?? merchantId ?? '',
      ...(merchantEmail ? { merchantEmail } : {}),
      transactionDate: transactionDate ?? '',
      receivedAt: receivedRaw ? new Date(receivedRaw).toISOString() : now.toISOString(),
      evidence: {},
    },
  };
};

export const formatMoney = (amountMinor: number, currency: string): string =>
  new Intl.NumberFormat('en-NG', { style: 'currency', currency }).format(amountMinor / 100);

export type SchemeDecision = { arn: string; outcome: 'won' | 'lost' | 'accepted' };
export type DecisionResult = { ok: true; decision: SchemeDecision } | { ok: false; errors: string[] };

/** The scheme's decision on a case, sent by the processor as `{"type":"decision","arn":"…","outcome":"won"}`. */
export const isDecision = (body: unknown): boolean => isRecord(body) && body.type === 'decision';

export const parseDecision = (body: unknown): DecisionResult => {
  if (!isRecord(body)) return { ok: false, errors: ['Body must be a JSON object.'] };
  const errors: string[] = [];
  const arn = str(body, 'arn');
  if (!arn) errors.push('arn is required.');
  const outcome = str(body, 'outcome')?.toLowerCase();
  const valid = outcome === 'won' || outcome === 'lost' || outcome === 'accepted';
  if (!valid) errors.push('outcome must be won, lost or accepted.');
  if (!arn || !valid) return { ok: false, errors };
  return { ok: true, decision: { arn, outcome } };
};

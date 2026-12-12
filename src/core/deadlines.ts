import type { Deadlines, Dispute, Scheme, Stage } from './types';

const DAY_MS = 86_400_000;

/**
 * Calendar days the processor has to respond at each stage. Typical published values:
 * Visa allows 30 days for a dispute response and for pre-arbitration; Mastercard allows
 * 45 days for the second presentment and 30 for pre-arbitration. Configurable per processor.
 */
export const RESPONSE_DAYS: Record<Scheme, Record<Stage, number>> = {
  visa: { chargeback: 30, 'pre-arbitration': 30, arbitration: 10 },
  mastercard: { chargeback: 45, 'pre-arbitration': 30, arbitration: 10 },
};

/** Days before the scheme deadline that the merchant's evidence is due. */
export const MERCHANT_BUFFER_DAYS = 10;
/** Days before the scheme deadline that the processor aims to submit. */
export const SUBMIT_BUFFER_DAYS = 2;

const addDays = (iso: string, days: number): string => new Date(Date.parse(iso) + days * DAY_MS).toISOString();

export const deadlinesFor = (dispute: Pick<Dispute, 'scheme' | 'stage' | 'receivedAt'>): Deadlines => {
  const days = RESPONSE_DAYS[dispute.scheme][dispute.stage];
  const schemeDue = addDays(dispute.receivedAt, days);
  const merchantDays = Math.max(1, days - MERCHANT_BUFFER_DAYS);
  return {
    schemeDue,
    merchantEvidenceDue: addDays(dispute.receivedAt, merchantDays),
    submitBy: addDays(schemeDue, -SUBMIT_BUFFER_DAYS),
  };
};

/** Whole days left until `due`, negative once it has passed. */
export const daysLeft = (due: string, now: Date): number => Math.ceil((Date.parse(due) - now.getTime()) / DAY_MS);

export type Urgency = 'overdue' | 'today' | 'soon' | 'ok';

export const urgency = (due: string, now: Date): Urgency => {
  const left = daysLeft(due, now);
  if (Date.parse(due) < now.getTime()) return 'overdue';
  if (left <= 1) return 'today';
  if (left <= 5) return 'soon';
  return 'ok';
};

import type { EvidenceKey, ReasonRule, Scheme } from './types';

/**
 * A representative subset of card-scheme dispute reasons and the evidence a processor
 * typically needs to fight them. Based on public Visa Claims Resolution and Mastercard
 * chargeback guides; each processor should review this catalogue against its own rules.
 */
export const REASONS: ReasonRule[] = [
  {
    scheme: 'visa',
    code: '10.4',
    title: 'Other fraud: card-absent environment',
    category: 'fraud',
    required: ['avs-cvv-result', 'device-and-ip'],
    helpful: ['three-ds-authentication', 'prior-undisputed-transactions', 'delivery-address-match'],
    argument: 'The cardholder took part in the transaction: authentication and device history match earlier undisputed purchases.',
  },
  {
    scheme: 'visa',
    code: '13.1',
    title: 'Merchandise or services not received',
    category: 'consumer-dispute',
    required: ['proof-of-delivery', 'delivery-address-match'],
    helpful: ['customer-communication', 'transaction-receipt'],
    argument: 'The goods were delivered to the address the cardholder gave, on the date shown.',
  },
  {
    scheme: 'visa',
    code: '13.2',
    title: 'Cancelled recurring transaction',
    category: 'consumer-dispute',
    required: ['cancellation-policy', 'usage-after-cancellation'],
    helpful: ['customer-communication'],
    argument: 'The cardholder did not cancel under the agreed policy and kept using the service.',
  },
  {
    scheme: 'visa',
    code: '13.3',
    title: 'Not as described or defective merchandise',
    category: 'consumer-dispute',
    required: ['product-description', 'return-policy'],
    helpful: ['customer-communication', 'proof-of-delivery'],
    argument: 'The item matched its description, and the cardholder did not follow the return policy.',
  },
  {
    scheme: 'visa',
    code: '13.6',
    title: 'Credit not processed',
    category: 'consumer-dispute',
    required: ['refund-issued'],
    helpful: ['return-policy', 'customer-communication'],
    argument: 'The refund was already issued, so the cardholder has been made whole.',
  },
  {
    scheme: 'visa',
    code: '12.6.1',
    title: 'Duplicate processing',
    category: 'processing-error',
    required: ['separate-transactions'],
    helpful: ['transaction-receipt'],
    argument: 'The two charges are separate purchases, each with its own receipt.',
  },
  {
    scheme: 'mastercard',
    code: '4837',
    title: 'No cardholder authorization',
    category: 'fraud',
    required: ['three-ds-authentication', 'avs-cvv-result'],
    helpful: ['device-and-ip', 'prior-undisputed-transactions'],
    argument: 'The transaction was authenticated with 3-D Secure, which shifts fraud liability to the issuer.',
  },
  {
    scheme: 'mastercard',
    code: '4853',
    title: 'Cardholder dispute: not received or not as described',
    category: 'consumer-dispute',
    required: ['proof-of-delivery', 'product-description'],
    helpful: ['customer-communication', 'return-policy'],
    argument: 'The goods were delivered as described, and the cardholder did not try to resolve it with the merchant first.',
  },
  {
    scheme: 'mastercard',
    code: '4834',
    title: 'Point-of-interaction error (duplicate or incorrect amount)',
    category: 'processing-error',
    required: ['separate-transactions', 'transaction-receipt'],
    helpful: [],
    argument: 'Each charge matches a distinct, correctly priced purchase.',
  },
];

export const EVIDENCE_LABELS: Record<EvidenceKey, string> = {
  'proof-of-delivery': 'Proof of delivery (carrier tracking and signature)',
  'delivery-address-match': 'Delivery address matches the billing or account address',
  'avs-cvv-result': 'AVS and CVV match result',
  'three-ds-authentication': '3-D Secure authentication record',
  'device-and-ip': 'Device fingerprint and IP address',
  'prior-undisputed-transactions': 'Earlier undisputed transactions on the same card and device',
  'customer-communication': 'Messages with the cardholder',
  'product-description': 'Product or service description at the time of sale',
  'return-policy': 'Return and refund policy shown to the cardholder',
  'cancellation-policy': 'Cancellation terms the cardholder accepted',
  'usage-after-cancellation': 'Proof the service was used after the claimed cancellation',
  'refund-issued': 'Refund record (date, amount, reference)',
  'separate-transactions': 'Proof the charges are separate purchases',
  'transaction-receipt': 'Transaction receipt or invoice',
};

export const findReason = (scheme: Scheme, code: string): ReasonRule | undefined =>
  REASONS.find((r) => r.scheme === scheme && r.code === code.trim());

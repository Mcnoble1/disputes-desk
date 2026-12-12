export type Scheme = 'visa' | 'mastercard';

export type Stage = 'chargeback' | 'pre-arbitration' | 'arbitration';

export type EvidenceKey =
  | 'proof-of-delivery'
  | 'delivery-address-match'
  | 'avs-cvv-result'
  | 'three-ds-authentication'
  | 'device-and-ip'
  | 'prior-undisputed-transactions'
  | 'customer-communication'
  | 'product-description'
  | 'return-policy'
  | 'cancellation-policy'
  | 'usage-after-cancellation'
  | 'refund-issued'
  | 'separate-transactions'
  | 'transaction-receipt';

export type ReasonCategory = 'fraud' | 'authorization' | 'processing-error' | 'consumer-dispute';

export type ReasonRule = {
  scheme: Scheme;
  code: string;
  title: string;
  category: ReasonCategory;
  /** Evidence that must be present before a response can be submitted. */
  required: EvidenceKey[];
  /** Evidence that strengthens the case but is not mandatory. */
  helpful: EvidenceKey[];
  /** One line the analyst and agent can use to frame the response. */
  argument: string;
};

export type EvidenceState = {
  status: 'missing' | 'received' | 'waived';
  /** Jira attachment id or a short note describing where it came from. */
  source?: string;
  note?: string;
  by?: string;
  at?: string;
};

export type Dispute = {
  scheme: Scheme;
  reasonCode: string;
  stage: Stage;
  /** Minor units (kobo, cents) to avoid floating point money. */
  amountMinor: number;
  currency: string;
  arn: string;
  cardLast4: string;
  merchantId: string;
  merchantName: string;
  /** Merchant contact who gets the evidence request in the customer portal. */
  merchantEmail?: string;
  transactionDate: string;
  /** When the processor received the dispute from the scheme (ISO date-time). */
  receivedAt: string;
  evidence: Partial<Record<EvidenceKey, EvidenceState>>;
  preparedBy?: string;
  draftedAt?: string;
  outcome?: 'won' | 'lost' | 'accepted';
};

export type Deadlines = {
  /** Scheme deadline for the processor's response at this stage. */
  schemeDue: string;
  /** Internal cut-off for the merchant to upload evidence. */
  merchantEvidenceDue: string;
  /** Internal cut-off for submitting to the scheme, leaving a safety margin. */
  submitBy: string;
};

export type GateCheck = {
  id: 'evidence' | 'deadline' | 'maker-checker' | 'draft';
  ok: boolean;
  message: string;
};

export type GateResult = { allowed: boolean; checks: GateCheck[] };

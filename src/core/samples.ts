/**
 * Sample chargebacks for trying the app. Merchants and card data are invented.
 * Dates are relative to `now` so the deadlines always look current.
 */
const DAY_MS = 86_400_000;
const ago = (now: Date, days: number) => new Date(now.getTime() - days * DAY_MS).toISOString();
const date = (now: Date, days: number) => ago(now, days).slice(0, 10);

type Sample = { scheme: string; reasonCode: string; amountMinor: number; currency: string; merchantName: string; daysAgo: number };

const LIVE: Sample[] = [
  { scheme: 'visa', reasonCode: '13.1', amountMinor: 4_500_000, currency: 'NGN', merchantName: 'Ikeja Gadgets', daysAgo: 2 },
  { scheme: 'visa', reasonCode: '10.4', amountMinor: 12_850_000, currency: 'NGN', merchantName: 'Yaba Threads', daysAgo: 1 },
  { scheme: 'mastercard', reasonCode: '4853', amountMinor: 1_875_000, currency: 'NGN', merchantName: 'Lekki Home Bakery', daysAgo: 6 },
  { scheme: 'visa', reasonCode: '13.2', amountMinor: 2_500_000, currency: 'NGN', merchantName: 'Surulere Fitness Club', daysAgo: 27 },
  { scheme: 'mastercard', reasonCode: '4837', amountMinor: 24_000, currency: 'USD', merchantName: 'Victoria Island Travel Desk', daysAgo: 4 },
  { scheme: 'visa', reasonCode: '13.6', amountMinor: 960_000, currency: 'NGN', merchantName: 'Ajah Phone Repairs', daysAgo: 33 },
];

type HistorySample = Sample & { outcome: 'won' | 'lost' | 'accepted' };

const HISTORY: HistorySample[] = [
  { scheme: 'visa', reasonCode: '13.1', amountMinor: 3_200_000, currency: 'NGN', merchantName: 'Ikeja Gadgets', daysAgo: 95, outcome: 'won' },
  { scheme: 'visa', reasonCode: '13.1', amountMinor: 1_550_000, currency: 'NGN', merchantName: 'Allen Avenue Shoes', daysAgo: 88, outcome: 'won' },
  { scheme: 'visa', reasonCode: '13.1', amountMinor: 6_000_000, currency: 'NGN', merchantName: 'Ikeja Gadgets', daysAgo: 80, outcome: 'won' },
  { scheme: 'visa', reasonCode: '13.1', amountMinor: 2_100_000, currency: 'NGN', merchantName: 'Ojota Furniture', daysAgo: 72, outcome: 'lost' },
  { scheme: 'visa', reasonCode: '10.4', amountMinor: 9_900_000, currency: 'NGN', merchantName: 'Yaba Threads', daysAgo: 110, outcome: 'won' },
  { scheme: 'visa', reasonCode: '10.4', amountMinor: 4_300_000, currency: 'NGN', merchantName: 'Ikoyi Electronics', daysAgo: 92, outcome: 'lost' },
  { scheme: 'visa', reasonCode: '10.4', amountMinor: 18_000, currency: 'USD', merchantName: 'Victoria Island Travel Desk', daysAgo: 85, outcome: 'lost' },
  { scheme: 'mastercard', reasonCode: '4853', amountMinor: 1_250_000, currency: 'NGN', merchantName: 'Lekki Home Bakery', daysAgo: 99, outcome: 'won' },
  { scheme: 'mastercard', reasonCode: '4853', amountMinor: 870_000, currency: 'NGN', merchantName: 'Lekki Home Bakery', daysAgo: 77, outcome: 'won' },
  { scheme: 'mastercard', reasonCode: '4853', amountMinor: 2_400_000, currency: 'NGN', merchantName: 'Surulere Fitness Club', daysAgo: 70, outcome: 'accepted' },
  { scheme: 'visa', reasonCode: '13.2', amountMinor: 2_500_000, currency: 'NGN', merchantName: 'Surulere Fitness Club', daysAgo: 104, outcome: 'won' },
  { scheme: 'visa', reasonCode: '13.2', amountMinor: 1_800_000, currency: 'NGN', merchantName: 'Gbagada Streaming', daysAgo: 66, outcome: 'lost' },
];

export const LIVE_COUNT = LIVE.length;
export const HISTORY_COUNT = HISTORY.length;

const pad = (n: number, width: number) => String(n).padStart(width, '0');

/** A unique-enough ARN so repeated loads don't collide with each other. */
const arnFor = (prefix: string, i: number, now: Date) => `${prefix}${pad(now.getTime() % 1e12, 12)}${pad(i, 4)}`.slice(0, 23);

const notification = (s: Sample, i: number, now: Date, arnPrefix: string) => ({
  scheme: s.scheme,
  reasonCode: s.reasonCode,
  amountMinor: s.amountMinor,
  currency: s.currency,
  arn: arnFor(arnPrefix, i, now),
  cardLast4: pad(1000 + i * 37, 4),
  merchantId: `M-${pad(100 + i, 4)}`,
  merchantName: s.merchantName,
  transactionDate: date(now, s.daysAgo + 20),
  receivedAt: ago(now, s.daysAgo),
});

/** The i-th live sample (wraps around), as a processor notification body. */
export const liveSample = (i: number, now: Date) => {
  const s = LIVE[((i % LIVE.length) + LIVE.length) % LIVE.length];
  if (!s) throw new Error('No samples.');
  return notification(s, i, now, '7');
};

/** The i-th decided case: its notification and the scheme's decision. */
export const historySample = (i: number, now: Date) => {
  const s = HISTORY[i];
  if (!s) return null;
  return { body: notification(s, i, now, '8'), outcome: s.outcome };
};

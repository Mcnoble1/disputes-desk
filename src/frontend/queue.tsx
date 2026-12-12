import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  DynamicTable,
  Heading,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Stack,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { formatMoney } from '../core/intake';
import type { OpenRow, QueueSummary } from '../core/queue';

const isSummary = (v: unknown): v is QueueSummary =>
  typeof v === 'object' && v !== null && 'rows' in v && 'atRisk' in v && 'byReason' in v;

const money = (list: { currency: string; amountMinor: number }[]) =>
  list.length === 0 ? '—' : list.map((m) => formatMoney(m.amountMinor, m.currency)).join(' + ');

const pct = (r: number | null) => (r === null ? '—' : `${Math.round(r * 100)}%`);

const Stat = ({ label, value }: { label: string; value: string }) => (
  <Box padding="space.150" backgroundColor="color.background.neutral" xcss={{ borderRadius: 'border.radius', minWidth: '160px' }}>
    <Stack space="space.050">
      <Text>{label}</Text>
      <Heading size="small">{value}</Heading>
    </Stack>
  </Box>
);

const dueLozenge = (r: OpenRow) =>
  r.daysLeft < 0 ? (
    <Lozenge appearance="removed">overdue</Lozenge>
  ) : r.daysLeft <= 5 ? (
    <Lozenge appearance="moved">{r.daysLeft === 1 ? '1 day' : `${r.daysLeft} days`}</Lozenge>
  ) : (
    <Lozenge appearance="success">{r.daysLeft === 1 ? '1 day' : `${r.daysLeft} days`}</Lozenge>
  );

const stageLozenge = (r: OpenRow) => (
  <Lozenge appearance={r.stage === 'needs evidence' ? 'default' : r.stage === 'ready to submit' || r.stage === 'submitted' ? 'success' : 'inprogress'}>
    {r.stage}
  </Lozenge>
);

const App = () => {
  const [data, setData] = useState<QueueSummary | null | undefined>(undefined);
  useEffect(() => {
    void invoke('getQueue').then((res) => setData(isSummary(res) ? res : null));
  }, []);

  if (data === undefined) return <Text>Loading the disputes desk…</Text>;
  if (data === null)
    return (
      <SectionMessage appearance="error">
        <Text>Could not load the chargeback queue.</Text>
      </SectionMessage>
    );

  return (
    <Stack space="space.300">
      <Inline space="space.150" shouldWrap>
        <Stat label="Money at risk" value={money(data.atRisk)} />
        <Stat label="Open chargebacks" value={String(data.open)} />
        <Stat label="Scheme deadline this week" value={String(data.dueThisWeek)} />
        <Stat label="Overdue" value={String(data.overdue)} />
        <Stat label="Win rate" value={pct(data.winRate)} />
        <Stat label="Recovered" value={money(data.recovered)} />
      </Inline>

      <Stack space="space.100">
        <Heading size="small">Open cases, most urgent first</Heading>
        <DynamicTable
          head={{
            cells: [
              { key: 'key', content: 'Case' },
              { key: 'merchant', content: 'Merchant' },
              { key: 'amount', content: 'Amount' },
              { key: 'reason', content: 'Reason' },
              { key: 'due', content: 'Scheme deadline' },
              { key: 'stage', content: 'Stage' },
            ],
          }}
          rows={data.rows.map((r) => ({
            key: r.key,
            cells: [
              { key: 'key', content: <Link href={`/browse/${r.key}`}>{r.key}</Link> },
              { key: 'merchant', content: r.merchant },
              { key: 'amount', content: formatMoney(r.amountMinor, r.currency) },
              { key: 'reason', content: r.label },
              { key: 'due', content: <Inline space="space.100" alignBlock="center"><Text>{r.schemeDue.slice(0, 10)}</Text>{dueLozenge(r)}</Inline> },
              { key: 'stage', content: stageLozenge(r) },
            ],
          }))}
          emptyView={<Text>No open chargebacks.</Text>}
        />
      </Stack>

      <Stack space="space.100">
        <Heading size="small">Win rate by reason code</Heading>
        <DynamicTable
          head={{
            cells: [
              { key: 'reason', content: 'Reason' },
              { key: 'won', content: 'Won' },
              { key: 'lost', content: 'Lost' },
              { key: 'accepted', content: 'Accepted' },
              { key: 'rate', content: 'Win rate' },
            ],
          }}
          rows={data.byReason.map((r) => ({
            key: r.label,
            cells: [
              { key: 'reason', content: r.label },
              { key: 'won', content: String(r.won) },
              { key: 'lost', content: String(r.lost) },
              { key: 'accepted', content: String(r.accepted) },
              { key: 'rate', content: pct(r.winRate) },
            ],
          }))}
          emptyView={<Text>No decided cases yet.</Text>}
        />
        <Text>Win rate counts cases the scheme decided. Cases where liability was accepted are left out.</Text>
      </Stack>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

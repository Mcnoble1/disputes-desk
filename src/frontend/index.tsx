import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Select,
  Stack,
  Strong,
  Text,
  Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import type { EvidenceStatus, Outcome } from '../core/actions';
import { deadlinesFor, daysLeft } from '../core/deadlines';
import { evaluateGate } from '../core/gate';
import { formatMoney } from '../core/intake';
import { EVIDENCE_LABELS, findReason } from '../core/rules';
import type { Dispute, EvidenceKey } from '../core/types';

type View = { dispute: Dispute | null; accountId: string | null; attachments: string[]; error?: string };

const isDispute = (v: unknown): v is Dispute =>
  typeof v === 'object' && v !== null && 'scheme' in v && 'reasonCode' in v && 'evidence' in v;

const pick = (res: unknown, name: string): unknown =>
  typeof res === 'object' && res !== null ? Object.entries(res).find(([k]) => k === name)?.[1] : undefined;

/** Turns any resolver response into a View, keeping the current dispute when a call fails. */
const toView = (res: unknown, previous?: View): View => {
  const dispute = pick(res, 'dispute');
  const accountId = pick(res, 'accountId');
  const error = pick(res, 'error');
  const files = pick(res, 'attachments');
  return {
    dispute: isDispute(dispute) ? dispute : previous?.dispute ?? null,
    accountId: typeof accountId === 'string' ? accountId : previous?.accountId ?? null,
    attachments: Array.isArray(files) ? files.filter((f): f is string => typeof f === 'string') : previous?.attachments ?? [],
    ...(typeof error === 'string' ? { error } : {}),
  };
};

type LozengeAppearance = 'default' | 'success' | 'removed' | 'moved' | 'inprogress' | 'new';

const clock = (label: string, due: string, now: Date) => {
  const left = daysLeft(due, now);
  const appearance: LozengeAppearance = left < 0 ? 'removed' : left <= 5 ? 'moved' : 'success';
  return (
    <Inline space="space.100" alignBlock="center">
      <Text>
        {label}: {due.slice(0, 10)}
      </Text>
      <Lozenge appearance={appearance}>{left < 0 ? 'overdue' : left === 0 ? 'today' : left === 1 ? '1 day' : `${left} days`}</Lozenge>
    </Inline>
  );
};

const statusLozenge = (status: EvidenceStatus, required: boolean) =>
  status === 'received' ? (
    <Lozenge appearance="success">received</Lozenge>
  ) : status === 'waived' ? (
    <Lozenge appearance="inprogress">waived</Lozenge>
  ) : (
    <Lozenge appearance={required ? 'removed' : 'default'}>{required ? 'missing' : 'optional'}</Lozenge>
  );

const App = () => {
  const [view, setView] = useState<View | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [waiving, setWaiving] = useState<EvidenceKey | null>(null);
  const [note, setNote] = useState('');
  const [receiving, setReceiving] = useState<EvidenceKey | null>(null);
  const [file, setFile] = useState('');

  const load = () => invoke('getDispute').then((res) => setView((v) => toView(res, v)));
  useEffect(() => {
    void load();
  }, []);

  const run = async (name: string, payload: Record<string, string> = {}) => {
    setBusy(true);
    try {
      const res = await invoke(name, payload);
      setView((v) => toView(res, v));
    } finally {
      setBusy(false);
    }
  };

  if (view === undefined) return <Text>Loading…</Text>;
  const { dispute, accountId, attachments, error } = view;
  if (!dispute) return <Text>This work item is not a chargeback.</Text>;

  const now = new Date();
  const reason = findReason(dispute.scheme, dispute.reasonCode);
  const due = deadlinesFor(dispute);
  const gate = evaluateGate(dispute, accountId ?? '', now);
  const closed = Boolean(dispute.outcome);
  const youPrepared = Boolean(accountId && dispute.preparedBy === accountId);

  const evidenceRow = (key: EvidenceKey, required: boolean) => {
    const state = dispute.evidence[key];
    const status: EvidenceStatus = state?.status ?? 'missing';
    return (
      <Stack key={key} space="space.050">
        <Inline space="space.100" alignBlock="center" spread="space-between">
          <Inline space="space.100" alignBlock="baseline">
            <Box xcss={{ minWidth: '72px' }}>{statusLozenge(status, required)}</Box>
            <Text>{EVIDENCE_LABELS[key]}</Text>
          </Inline>
          {!closed && (
            <ButtonGroup>
              {status !== 'received' && (
                <Button
                  spacing="compact"
                  isDisabled={busy}
                  onClick={() => {
                    if (attachments.length === 0) void run('setEvidence', { key, status: 'received' });
                    else {
                      setReceiving(key);
                      setFile(attachments[0] ?? '');
                    }
                  }}
                >
                  Received
                </Button>
              )}
              {status !== 'waived' && (
                <Button spacing="compact" appearance="subtle" isDisabled={busy} onClick={() => { setWaiving(key); setNote(''); }}>
                  Waive
                </Button>
              )}
              {status !== 'missing' && (
                <Button spacing="compact" appearance="subtle" isDisabled={busy} onClick={() => void run('setEvidence', { key, status: 'missing' })}>
                  Reset
                </Button>
              )}
            </ButtonGroup>
          )}
        </Inline>
        {state?.note && <Text>Waived: {state.note}</Text>}
        {state?.source && <Text>{`File: ${state.source}`}</Text>}
        {receiving === key && (
          <Inline space="space.100" alignBlock="center">
            <Box xcss={{ minWidth: '280px' }}>
              <Select
                inputId={`file-${key}`}
                options={[...attachments.map((f) => ({ label: f, value: f })), { label: 'No file (checked another way)', value: '' }]}
                value={{ label: file || 'No file (checked another way)', value: file }}
                onChange={(option: unknown) => {
                  const value = pick(option, 'value');
                  setFile(typeof value === 'string' ? value : '');
                }}
              />
            </Box>
            <Button
              appearance="primary"
              spacing="compact"
              isDisabled={busy}
              onClick={() => {
                setReceiving(null);
                void run('setEvidence', { key, status: 'received', source: file });
              }}
            >
              Save
            </Button>
            <Button spacing="compact" appearance="subtle" onClick={() => setReceiving(null)}>
              Cancel
            </Button>
          </Inline>
        )}
        {waiving === key && (
          <Inline space="space.100" alignBlock="center">
            <Textfield
              name="waive-note"
              placeholder="Why is this not needed?"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <Button
              appearance="primary"
              spacing="compact"
              isDisabled={busy || note.trim() === ''}
              onClick={() => {
                setWaiving(null);
                void run('setEvidence', { key, status: 'waived', note });
              }}
            >
              Save
            </Button>
            <Button spacing="compact" appearance="subtle" onClick={() => setWaiving(null)}>
              Cancel
            </Button>
          </Inline>
        )}
      </Stack>
    );
  };

  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Heading size="small">
          {formatMoney(dispute.amountMinor, dispute.currency)} · {dispute.scheme === 'visa' ? 'Visa' : 'Mastercard'}{' '}
          {dispute.reasonCode}
        </Heading>
        <Text>
          {reason?.title ?? 'Unknown reason code'} · {dispute.merchantName} · {dispute.stage}
        </Text>
        {dispute.outcome && <Lozenge appearance="new">{`closed: ${dispute.outcome}`}</Lozenge>}
      </Stack>

      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}

      <Stack space="space.050">
        {clock('Merchant evidence due', due.merchantEvidenceDue, now)}
        {clock('Submit by', due.submitBy, now)}
        {clock('Scheme deadline', due.schemeDue, now)}
      </Stack>

      {reason && (
        <Stack space="space.100">
          <Inline space="space.100" alignBlock="center" spread="space-between">
            <Heading size="xsmall">Evidence</Heading>
            <Button spacing="compact" appearance="subtle" isDisabled={busy} onClick={() => void load()}>
              {attachments.length === 0 ? 'Check for uploads' : `${attachments.length} file${attachments.length === 1 ? '' : 's'} attached · Refresh`}
            </Button>
          </Inline>
          {reason.required.map((k) => evidenceRow(k, true))}
          {reason.helpful.map((k) => evidenceRow(k, false))}
          <Text>
            <Strong>Argument:</Strong> {reason.argument}
          </Text>
        </Stack>
      )}

      {!closed && (
        <Stack space="space.100">
          <Heading size="xsmall">Submission check</Heading>
          {gate.checks.map((c) => (
            <Inline key={c.id} space="space.100" alignBlock="baseline">
              <Box xcss={{ minWidth: '64px' }}>
                <Lozenge appearance={c.ok ? 'success' : 'removed'}>{c.ok ? 'pass' : 'blocked'}</Lozenge>
              </Box>
              <Text>{c.message}</Text>
            </Inline>
          ))}
          <Box>
            {dispute.draftedAt ? (
              <Text>
                Marked ready {dispute.draftedAt.slice(0, 10)}
                {youPrepared ? ' by you. Another team member must submit it.' : '.'}
              </Text>
            ) : (
              <Button appearance="primary" isDisabled={busy} onClick={() => void run('markPrepared')}>
                Mark response ready
              </Button>
            )}
          </Box>
        </Stack>
      )}

      {!closed && (
        <Stack space="space.100">
          <Heading size="xsmall">Outcome</Heading>
          <ButtonGroup>
            {(['won', 'lost', 'accepted'] satisfies Outcome[]).map((o) => (
              <Button key={o} isDisabled={busy} onClick={() => void run('setOutcome', { outcome: o })}>
                {o === 'accepted' ? 'Accept liability' : o === 'won' ? 'Won' : 'Lost'}
              </Button>
            ))}
          </ButtonGroup>
        </Stack>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

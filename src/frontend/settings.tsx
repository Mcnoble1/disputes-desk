import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  ButtonGroup,
  CodeBlock,
  Heading,
  Inline,
  List,
  ListItem,
  Select,
  SectionMessage,
  Stack,
  Strong,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';

type Desk = { id: string; projectKey: string; projectName: string };
type Settings = { desks: Desk[]; projectKey: string; url: string; secret: string; historyCount: number };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isDesk = (v: unknown): v is Desk => isRecord(v) && typeof v.projectKey === 'string' && typeof v.id === 'string';
const isSettings = (v: unknown): v is Settings =>
  isRecord(v) && Array.isArray(v.desks) && v.desks.every(isDesk) && typeof v.url === 'string' && typeof v.secret === 'string';
const text = (v: unknown, k: string): string | undefined => (isRecord(v) && typeof v[k] === 'string' ? v[k] : undefined);

const sampleCurl = (url: string, secret: string) => `curl -X POST '${url}' \\
  -H 'Content-Type: application/json' \\
  -H 'x-disputes-desk-secret: ${secret}' \\
  -d '{"scheme":"visa","reasonCode":"13.1","amountMinor":4500000,"currency":"NGN",
       "arn":"74987506123456789012345","cardLast4":"4242","merchantId":"M-1001",
       "merchantName":"Ikeja Gadgets","transactionDate":"2026-11-20"}'`;

const App = () => {
  const [settings, setSettings] = useState<Settings | null | undefined>(undefined);
  const [showSecret, setShowSecret] = useState(false);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [sampleIndex, setSampleIndex] = useState(0);

  useEffect(() => {
    void invoke('getSettings').then((res) => setSettings(isSettings(res) ? res : null));
  }, []);

  const note = (line: string) => setLog((l) => [line, ...l].slice(0, 20));

  const describe = (res: unknown): string => {
    const error = text(res, 'error');
    if (error) return `Failed: ${error}`;
    const key = text(res, 'issueKey') ?? '?';
    const outcome = text(res, 'outcome');
    return outcome ? `${key} opened and closed as ${outcome}` : `${key} opened`;
  };

  if (settings === undefined) return <Text>Loading settings…</Text>;
  if (settings === null)
    return (
      <SectionMessage appearance="error">
        <Text>Could not load Disputes Desk settings. You need to be a Jira admin.</Text>
      </SectionMessage>
    );

  const current = settings.desks.find((d) => d.projectKey === settings.projectKey);
  const options = settings.desks.map((d) => ({ label: `${d.projectName} (${d.projectKey})`, value: d.projectKey }));

  const saveProject = async (key: string) => {
    setBusy(true);
    try {
      const res = await invoke('saveProject', { projectKey: key });
      const saved = text(res, 'projectKey');
      if (saved) setSettings({ ...settings, projectKey: saved });
      note(saved ? `Chargebacks will open in ${saved}.` : `Failed: ${text(res, 'error') ?? 'unknown error'}`);
    } finally {
      setBusy(false);
    }
  };

  const sendSample = async () => {
    setBusy(true);
    try {
      note(describe(await invoke('sendSample', { index: sampleIndex })));
      setSampleIndex((i) => i + 1);
    } finally {
      setBusy(false);
    }
  };

  const seedHistory = async () => {
    setBusy(true);
    try {
      for (let i = 0; i < settings.historyCount; i += 1) note(describe(await invoke('seedHistory', { index: i })));
      note('Past cases loaded. Open the Disputes desk queue page to see the win rate.');
    } finally {
      setBusy(false);
    }
  };

  const rotate = async () => {
    setBusy(true);
    try {
      const secret = text(await invoke('rotateSecret'), 'secret');
      if (secret) {
        setSettings({ ...settings, secret });
        note('New secret created. The old one no longer works.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.300">
      <Stack space="space.100">
        <Heading size="medium">1. Service space</Heading>
        {settings.desks.length === 0 ? (
          <SectionMessage appearance="warning">
            <Text>
              No service spaces yet. Create one (Spaces → Create space → Service management → General service management),
              then reload this page.
            </Text>
          </SectionMessage>
        ) : (
          <>
            <Text>Chargebacks open as requests in this service space.</Text>
            <Select
              inputId="project"
              options={options}
              value={current ? { label: `${current.projectName} (${current.projectKey})`, value: current.projectKey } : undefined}
              placeholder="Choose a service space"
              isDisabled={busy}
              onChange={(option: unknown) => {
                const value = text(option, 'value');
                if (value) void saveProject(value);
              }}
            />
            {!current && (
              <SectionMessage appearance="warning">
                <Text>{`No service space with key ${settings.projectKey}. Choose one above.`}</Text>
              </SectionMessage>
            )}
          </>
        )}
      </Stack>

      <Stack space="space.100">
        <Heading size="medium">2. Try it with sample cases</Heading>
        <Text>
          These go through the same path as the processor feed. Merchants and card numbers are invented.
        </Text>
        <ButtonGroup>
          <Button appearance="primary" isDisabled={busy || !current} onClick={() => void sendSample()}>
            Send a sample chargeback
          </Button>
          <Button isDisabled={busy || !current} onClick={() => void seedHistory()}>
            {`Load ${settings.historyCount} decided past cases`}
          </Button>
        </ButtonGroup>
        {log.length > 0 && (
          <List type="unordered">
            {log.map((line, i) => (
              <ListItem key={`${i}-${line}`}>
                <Text>{line}</Text>
              </ListItem>
            ))}
          </List>
        )}
      </Stack>

      <Stack space="space.100">
        <Heading size="medium">3. Gate the submission</Heading>
        <Text>In the service space's workflow (Space settings → Workflows → Edit):</Text>
        <List type="ordered">
          <ListItem><Text>Add a status <Strong>Prepare response</Strong> that any status can move to.</Text></ListItem>
          <ListItem><Text>Add a status <Strong>Submitted</Strong> and a transition <Strong>Submit to scheme</Strong> from Prepare response to Submitted.</Text></ListItem>
          <ListItem><Text>On that transition: Rules → Validate details → <Strong>Chargeback submission gate</Strong>.</Text></ListItem>
          <ListItem><Text>Let any status move to <Strong>Done</Strong>, so decided and accepted cases can close.</Text></ListItem>
        </List>
        <Text>
          The gate refuses a submission when required evidence is missing, the scheme deadline has passed, no response is
          ready, or the person submitting is the one who prepared it. To see a submission pass, a second team member submits.
        </Text>
      </Stack>

      <Stack space="space.100">
        <Heading size="medium">4. Connect your processor</Heading>
        <Text>Your processor or a middleware posts each chargeback, and later each scheme decision, to this URL:</Text>
        <CodeBlock language="text" text={settings.url} />
        <Inline space="space.100" alignBlock="center">
          <Text>Secret header x-disputes-desk-secret:</Text>
          <Text>{showSecret ? settings.secret : '••••••••••••'}</Text>
          <Button spacing="compact" appearance="subtle" onClick={() => setShowSecret((s) => !s)}>
            {showSecret ? 'Hide' : 'Show'}
          </Button>
          <Button spacing="compact" appearance="subtle" isDisabled={busy} onClick={() => void rotate()}>
            New secret
          </Button>
        </Inline>
        <CodeBlock language="bash" text={sampleCurl(settings.url, showSecret ? settings.secret : '<secret>')} />
        <Text>
          A decision looks like {'{"type":"decision","arn":"74987506123456789012345","outcome":"won"}'}. It closes the case
          and counts toward the win rate.
        </Text>
      </Stack>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

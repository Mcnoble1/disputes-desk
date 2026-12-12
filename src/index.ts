import Resolver from '@forge/resolver';
import {
  type ActionResult,
  isEvidenceKey,
  isEvidenceStatus,
  isOutcome,
  markDrafted,
  markPrepared,
  setEvidence,
  setOutcome,
} from './core/actions';
import { deadlinesFor } from './core/deadlines';
import { evaluateGate, gateMessage, missingEvidence } from './core/gate';
import { formatMoney, isDecision, parseDecision, parseNotification } from './core/intake';
import { summarizeQueue } from './core/queue';
import { EVIDENCE_LABELS, findReason } from './core/rules';
import { evidenceRequest, requestDescription, requestSummary } from './core/messages';
import { webTrigger } from '@forge/api';
import { HISTORY_COUNT, historySample, liveSample } from './core/samples';
import { addComment, createRequest, deskConfig, ensureCustomer, listServiceDesks } from './jsm';
import { intakeSecret, projectKey, rotateIntakeSecret, secretMatches, setProjectKey } from './settings';
import { closeIssue, listAttachments, listDisputes, readDispute, writeDispute } from './store';
import type { Dispute, EvidenceKey } from './core/types';

type GateArgs = {
  issue: { id: string; key: string };
  user: { accountId: string };
  transition: { from?: { id: string }; to: { id: string } };
};

type WebTriggerRequest = { method?: string; body?: string; headers?: Record<string, string[] | undefined> };

const json = (statusCode: number, data: unknown) => ({
  statusCode,
  headers: { 'Content-Type': ['application/json'] },
  body: JSON.stringify(data),
});

const header = (req: WebTriggerRequest, name: string): string | undefined => {
  const entry = Object.entries(req.headers ?? {}).find(([k]) => k.toLowerCase() === name);
  return entry?.[1]?.[0];
};

const resolverDef = new Resolver();

type ResolverContext = { accountId?: unknown; extension?: { issue?: { id?: unknown } } };

const issueIdOf = (context: ResolverContext): string | null => {
  const id = context.extension?.issue?.id;
  return typeof id === 'string' || typeof id === 'number' ? String(id) : null;
};

const accountIdOf = (context: ResolverContext): string | null =>
  typeof context.accountId === 'string' ? context.accountId : null;

const field = (payload: unknown, name: string): unknown =>
  typeof payload === 'object' && payload !== null && name in payload
    ? Object.entries(payload).find(([k]) => k === name)?.[1]
    : undefined;

/** Reads the dispute, applies one change, saves it, and returns what the panel should show. */
const update = async (
  context: ResolverContext,
  change: (dispute: Dispute, accountId: string, now: Date) => ActionResult,
) => {
  const issueId = issueIdOf(context);
  const accountId = accountIdOf(context);
  if (!issueId || !accountId) return { error: 'Open this from a work item.' };
  const dispute = await readDispute(issueId);
  if (!dispute) return { error: 'This work item is not a chargeback.' };
  const result = change(dispute, accountId, new Date());
  if (!result.ok) return { error: result.error, dispute, accountId };
  await writeDispute(issueId, result.dispute);
  return { dispute: result.dispute, accountId };
};

resolverDef.define('getDispute', async ({ context }) => {
  const issueId = issueIdOf(context);
  if (!issueId) return { dispute: null };
  const [dispute, attachments] = await Promise.all([readDispute(issueId), listAttachments(issueId)]);
  return { dispute, attachments, accountId: accountIdOf(context) };
});

resolverDef.define('setEvidence', async ({ payload, context }) => {
  const key = field(payload, 'key');
  const status = field(payload, 'status');
  const note = field(payload, 'note');
  const source = field(payload, 'source');
  if (!isEvidenceKey(key) || !isEvidenceStatus(status)) return { error: 'Unknown evidence item or status.' };
  return update(context, (d, by, now) =>
    setEvidence(
      d,
      key,
      status,
      by,
      now,
      typeof note === 'string' ? note : undefined,
      typeof source === 'string' ? source : undefined,
    ),
  );
});

resolverDef.define('markPrepared', async ({ context }) => update(context, markPrepared));

resolverDef.define('setOutcome', async ({ payload, context }) => {
  const outcome = field(payload, 'outcome');
  if (!isOutcome(outcome)) return { error: 'Unknown outcome.' };
  const result = await update(context, (d) => setOutcome(d, outcome));
  const issueId = issueIdOf(context);
  if (issueId && !('error' in result)) await closeIssue(issueId);
  return result;
});

resolverDef.define('getQueue', async () => summarizeQueue(
  (await listDisputes(await projectKey())).map(({ key, status, dispute }) => ({ key, status, dispute })),
  new Date(),
));

/** Settings page calls. The page is only shown to Jira admins; the module check stops other pages calling these. */
const SETTINGS_MODULE = 'disputes-settings';
const fromSettings = (context: { moduleKey?: unknown }) => context.moduleKey === SETTINGS_MODULE;

resolverDef.define('getSettings', async ({ context }) => {
  if (!fromSettings(context)) return { error: 'Not allowed.' };
  const [desks, key, url, secret] = await Promise.all([
    listServiceDesks(),
    projectKey(),
    webTrigger.getUrl('chargeback-intake'),
    intakeSecret(),
  ]);
  return { desks, projectKey: key, url, secret, historyCount: HISTORY_COUNT };
});

resolverDef.define('saveProject', async ({ payload, context }) => {
  if (!fromSettings(context)) return { error: 'Not allowed.' };
  const key = field(payload, 'projectKey');
  if (typeof key !== 'string' || !(await listServiceDesks()).some((d) => d.projectKey === key))
    return { error: 'Choose one of the service spaces listed.' };
  await setProjectKey(key);
  return { projectKey: key };
});

resolverDef.define('rotateSecret', async ({ context }) => {
  if (!fromSettings(context)) return { error: 'Not allowed.' };
  return { secret: await rotateIntakeSecret() };
});

/** Sends one sample chargeback through the same path as the processor feed. */
resolverDef.define('sendSample', async ({ payload, context }) => {
  if (!fromSettings(context)) return { error: 'Not allowed.' };
  const index = field(payload, 'index');
  const parsed = parseNotification(liveSample(typeof index === 'number' ? index : 0, new Date()), new Date());
  if (!parsed.ok) return { error: parsed.errors.join(' ') };
  return (await openChargeback(parsed.dispute)).data;
});

/** Opens one past case and applies its scheme decision. The page calls this once per case. */
resolverDef.define('seedHistory', async ({ payload, context }) => {
  if (!fromSettings(context)) return { error: 'Not allowed.' };
  const index = field(payload, 'index');
  const sample = historySample(typeof index === 'number' ? index : -1, new Date());
  if (!sample) return { error: 'No such sample.' };
  const parsed = parseNotification(sample.body, new Date());
  if (!parsed.ok) return { error: parsed.errors.join(' ') };
  const opened = await openChargeback(parsed.dispute);
  if (opened.status !== 201) return opened.data;
  return (await decide(parsed.dispute.arn, sample.outcome)).data;
});

export const resolver = resolverDef.getDefinitions();

/** Workflow validator: only chargeback work items are checked; everything else passes. */
export const gate = async (args: GateArgs) => {
  try {
    const dispute = await readDispute(args.issue.id);
    if (!dispute) return { result: true };
    const result = evaluateGate(dispute, args.user.accountId, new Date());
    return { result: result.allowed, errorMessage: gateMessage(result) };
  } catch (error) {
    console.error('gate failed', error);
    return { result: false, errorMessage: 'Disputes Desk could not check this chargeback. Try again in a moment.' };
  }
};

const OUTCOME_NOTE: Record<'won' | 'lost' | 'accepted', string> = {
  won: 'The scheme decided in our favour. The funds stay with the merchant.',
  lost: 'The scheme decided for the cardholder. The funds go back to the cardholder.',
  accepted: 'Liability was accepted. The funds go back to the cardholder.',
};

type Outcome = 'won' | 'lost' | 'accepted';
type Reply = { status: number; data: Record<string, unknown> };

/** Opens a service request for a parsed chargeback and asks the merchant for evidence. */
const openChargeback = async (dispute: Dispute): Promise<Reply> => {
  try {
    const config = await deskConfig();
    // Prefer the customer's account; otherwise let the site create the customer from the email if it allows that.
    const merchant = dispute.merchantEmail
      ? ((await ensureCustomer(config, dispute.merchantEmail, dispute.merchantName)) ?? dispute.merchantEmail)
      : null;
    const created = await createRequest(config, requestSummary(dispute), requestDescription(dispute), merchant);
    await writeDispute(created.issueId, dispute);
    await addComment(created.issueId, evidenceRequest(dispute), true);
    return { status: 201, data: { issueKey: created.issueKey } };
  } catch (error) {
    console.error('intake failed', error);
    return { status: 502, data: { error: 'Could not open the chargeback in Jira.' } };
  }
};

/** A scheme decision arrives: find the case by ARN, record the outcome and close it. */
const decide = async (arn: string, outcome: Outcome): Promise<Reply> => {
  try {
    const match = (await listDisputes(await projectKey())).find((c) => c.dispute.arn === arn);
    if (!match) return { status: 404, data: { error: `No chargeback with ARN ${arn}.` } };
    if (match.dispute.outcome)
      return { status: 409, data: { error: `${match.key} is already closed as ${match.dispute.outcome}.` } };
    await writeDispute(match.id, { ...match.dispute, outcome });
    await addComment(match.id, `Scheme decision: ${outcome}. ${OUTCOME_NOTE[outcome]}`, false);
    const closed = await closeIssue(match.id);
    return { status: 200, data: { issueKey: match.key, outcome, closed } };
  } catch (error) {
    console.error('decision failed', error);
    return { status: 502, data: { error: 'Could not record the decision in Jira.' } };
  }
};

/** Processor feed: POST a chargeback notification or a scheme decision. */
export const intake = async (req: WebTriggerRequest) => {
  if (req.method && req.method.toUpperCase() !== 'POST') return json(405, { error: 'Use POST.' });
  if (!(await secretMatches(header(req, 'x-disputes-desk-secret'))))
    return json(401, { error: 'Missing or wrong secret.' });

  let body: unknown;
  try {
    body = JSON.parse(req.body ?? '');
  } catch {
    return json(400, { error: 'Body must be JSON.' });
  }
  if (isDecision(body)) {
    const parsed = parseDecision(body);
    if (!parsed.ok) return json(422, { errors: parsed.errors });
    const reply = await decide(parsed.decision.arn, parsed.decision.outcome);
    return json(reply.status, reply.data);
  }
  const parsed = parseNotification(body, new Date());
  if (!parsed.ok) return json(422, { errors: parsed.errors });
  const reply = await openChargeback(parsed.dispute);
  return json(reply.status, reply.data);
};

export const getDispute = async (payload: { issueKey?: string }) => {
  if (!payload.issueKey) return { error: 'issueKey is required.' };
  const dispute = await readDispute(payload.issueKey);
  if (!dispute) return { error: `${payload.issueKey} is not a chargeback.` };
  const reason = findReason(dispute.scheme, dispute.reasonCode);
  const row = (key: EvidenceKey, required: boolean) => {
    const state = dispute.evidence[key];
    return {
      item: EVIDENCE_LABELS[key],
      required,
      status: state?.status ?? 'missing',
      ...(state?.note ? { note: state.note } : {}),
      ...(state?.source ? { file: state.source } : {}),
    };
  };
  return {
    issueKey: payload.issueKey,
    amount: formatMoney(dispute.amountMinor, dispute.currency),
    scheme: dispute.scheme,
    reasonCode: dispute.reasonCode,
    reason: reason?.title ?? 'Unknown reason code',
    suggestedArgument: reason?.argument,
    stage: dispute.stage,
    merchant: dispute.merchantName,
    cardLast4: dispute.cardLast4,
    transactionDate: dispute.transactionDate,
    deadlines: deadlinesFor(dispute),
    evidence: [...(reason?.required ?? []).map((k) => row(k, true)), ...(reason?.helpful ?? []).map((k) => row(k, false))],
    missingRequired: missingEvidence(dispute).map((k) => EVIDENCE_LABELS[k]),
    draftSaved: Boolean(dispute.draftedAt),
    markedReadyByAPerson: Boolean(dispute.preparedBy),
    outcome: dispute.outcome ?? 'open',
  };
};

/**
 * Rovo action: saves the assistant's draft summary as an internal note for the team to review.
 * It records that a draft exists, never who prepared the response.
 */
export const saveDraft = async (payload: { issueKey?: string; draft?: string }) => {
  const key = payload.issueKey?.trim();
  const draft = payload.draft?.trim();
  if (!key || !draft) return { error: 'issueKey and draft are required.' };
  const dispute = await readDispute(key);
  if (!dispute) return { error: `${key} is not a chargeback.` };
  const result = markDrafted(dispute, new Date());
  if (!result.ok) return { error: result.error };
  await addComment(key, `Draft summary from Dispute Evidence Assistant, for review:\n\n${draft}`, false);
  await writeDispute(key, result.dispute);
  return { saved: true, message: `Saved as an internal note on ${key}. A team member must review it and mark the response ready.` };
};

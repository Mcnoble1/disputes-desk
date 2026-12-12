import api, { route } from '@forge/api';
import type { Dispute } from './core/types';

export const PROPERTY_KEY = 'disputes-desk';

const isDispute = (v: unknown): v is Dispute =>
  typeof v === 'object' && v !== null && 'scheme' in v && 'reasonCode' in v && 'evidence' in v;

/** Reads the dispute stored on a work item, or null when the item is not a chargeback. */
export const readDispute = async (issueIdOrKey: string): Promise<Dispute | null> => {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueIdOrKey}/properties/${PROPERTY_KEY}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Reading dispute on ${issueIdOrKey} failed: ${res.status}`);
  const json: unknown = await res.json();
  const value = typeof json === 'object' && json !== null && 'value' in json ? json.value : null;
  return isDispute(value) ? value : null;
};

export const writeDispute = async (issueIdOrKey: string, dispute: Dispute): Promise<void> => {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueIdOrKey}/properties/${PROPERTY_KEY}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dispute),
  });
  if (!res.ok) throw new Error(`Saving dispute on ${issueIdOrKey} failed: ${res.status} ${await res.text()}`);
};

type SearchIssue = { id: string; key: string; fields?: { status?: { name?: string } }; properties?: Record<string, unknown> };
type SearchPage = { issues?: SearchIssue[]; nextPageToken?: string };

/** Every chargeback in the CB space, with its stored dispute. */
export const listDisputes = async (projectKey: string): Promise<{ id: string; key: string; status?: string; dispute: Dispute }[]> => {
  const out: { id: string; key: string; status?: string; dispute: Dispute }[] = [];
  let nextPageToken: string | undefined;
  for (let page = 0; page < 10; page += 1) {
    const res = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        jql: `project = "${projectKey}" ORDER BY created DESC`,
        fields: ['summary', 'status'],
        properties: [PROPERTY_KEY],
        maxResults: 100,
        ...(nextPageToken ? { nextPageToken } : {}),
      }),
    });
    if (!res.ok) throw new Error(`Searching disputes failed: ${res.status} ${await res.text()}`);
    const json: SearchPage = await res.json();
    for (const issue of json.issues ?? []) {
      const value = issue.properties?.[PROPERTY_KEY];
      if (isDispute(value)) out.push({ id: issue.id, key: issue.key, status: issue.fields?.status?.name, dispute: value });
    }
    nextPageToken = json.nextPageToken;
    if (!nextPageToken) break;
  }
  return out;
};

type Transition = { id: string; to?: { statusCategory?: { key?: string } } };

/** Moves a decided case to a Done status if the workflow allows it from where it is. Returns whether it moved. */
export const closeIssue = async (issueIdOrKey: string): Promise<boolean> => {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueIdOrKey}/transitions`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return false;
  const json: { transitions?: Transition[] } = await res.json();
  const done = json.transitions?.find((t) => t.to?.statusCategory?.key === 'done');
  if (!done) return false;
  // Set a resolution so the case leaves "unresolved" queues. Some transitions have no resolution
  // field on their screen, so fall back to a plain transition.
  const post = (body: unknown) =>
    api.asApp().requestJira(route`/rest/api/3/issue/${issueIdOrKey}/transitions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const withResolution = await post({ transition: { id: done.id }, fields: { resolution: { name: 'Done' } } });
  if (withResolution.ok) return true;
  return (await post({ transition: { id: done.id } })).ok;
};

/** File names attached to the work item, newest first, such as the merchant's portal uploads. */
export const listAttachments = async (issueIdOrKey: string): Promise<string[]> => {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueIdOrKey}?fields=attachment`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return [];
  const json: { fields?: { attachment?: { filename?: string; created?: string }[] } } = await res.json();
  return (json.fields?.attachment ?? [])
    .filter((a): a is { filename: string; created?: string } => typeof a.filename === 'string')
    .sort((a, b) => (b.created ?? '').localeCompare(a.created ?? ''))
    .map((a) => a.filename);
};

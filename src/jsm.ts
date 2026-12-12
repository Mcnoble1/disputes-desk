import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { projectKey } from './settings';

export type DeskConfig = { serviceDeskId: string; requestTypeId: string; projectKey: string };

const CONFIG_KEY = 'desk-config';
const PREFERRED_TYPES = ['chargeback', 'dispute', 'submit a request or incident'];

type Page<T> = { values?: T[] };
type ServiceDesk = { id: string; projectKey: string };
type RequestType = { id: string; name: string };

const getJson = async <T>(path: ReturnType<typeof route>, extra: Record<string, string> = {}): Promise<T> => {
  const res = await api.asApp().requestJira(path, { headers: { Accept: 'application/json', ...extra } });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json();
};

/** Lists the site's service spaces for the settings page. */
export const listServiceDesks = async (): Promise<{ id: string; projectKey: string; projectName: string }[]> => {
  const desks = await getJson<Page<ServiceDesk & { projectName?: string }>>(route`/rest/servicedeskapi/servicedesk?limit=50`);
  return (desks.values ?? []).map((d) => ({ id: d.id, projectKey: d.projectKey, projectName: d.projectName ?? d.projectKey }));
};

/** Finds the chosen service desk and the request type chargebacks are raised as, then caches it. */
export const deskConfig = async (): Promise<DeskConfig> => {
  const PROJECT_KEY = await projectKey();
  const cached = await kvs.get<DeskConfig>(CONFIG_KEY);
  if (cached && cached.projectKey === PROJECT_KEY) return cached;
  const desks = await getJson<Page<ServiceDesk>>(route`/rest/servicedeskapi/servicedesk?limit=50`);
  const desk = desks.values?.find((d) => d.projectKey === PROJECT_KEY);
  if (!desk) throw new Error(`No service space with key ${PROJECT_KEY}. Choose one on the Disputes Desk settings page.`);
  const types = await getJson<Page<RequestType>>(route`/rest/servicedeskapi/servicedesk/${desk.id}/requesttype?limit=50`);
  const list = types.values ?? [];
  const pick =
    PREFERRED_TYPES.map((name) => list.find((t) => t.name.toLowerCase() === name)).find(Boolean) ?? list[0];
  if (!pick) throw new Error(`Service space ${PROJECT_KEY} has no request types.`);
  const config = { serviceDeskId: desk.id, requestTypeId: pick.id, projectKey: PROJECT_KEY };
  await kvs.set(CONFIG_KEY, config);
  return config;
};

type Customer = { accountId?: string; emailAddress?: string };

/** Jira Service Management marks its customer endpoints as experimental. */
const EXPERIMENTAL = { 'X-ExperimentalApi': 'opt-in' };

/**
 * Finds or creates the merchant as a customer of the service space, so they can see the request
 * and upload evidence in the portal. Returns null if the site doesn't allow it.
 */
export const ensureCustomer = async (config: DeskConfig, email: string, name: string): Promise<string | null> => {
  try {
    const found = await getJson<Page<Customer>>(
      route`/rest/servicedeskapi/servicedesk/${config.serviceDeskId}/customer?query=${email}&limit=10`,
      EXPERIMENTAL,
    );
    const existing = found.values?.find((c) => c.emailAddress?.toLowerCase() === email)?.accountId;
    if (existing) return existing;

    const created = await api.asApp().requestJira(route`/rest/servicedeskapi/customer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email, displayName: name }),
    });
    if (!created.ok) {
      console.warn('creating customer failed', created.status, await created.text());
      return null;
    }
    const customer: Customer = await created.json();
    if (!customer.accountId) return null;
    await api.asApp().requestJira(route`/rest/servicedeskapi/servicedesk/${config.serviceDeskId}/customer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...EXPERIMENTAL },
      body: JSON.stringify({ accountIds: [customer.accountId] }),
    });
    return customer.accountId;
  } catch (error) {
    console.warn('customer lookup failed', error);
    return null;
  }
};

export const createRequest = async (
  config: DeskConfig,
  summary: string,
  description: string,
  onBehalfOf?: string | null,
): Promise<{ issueId: string; issueKey: string }> => {
  const send = (behalf?: string | null) =>
    api.asApp().requestJira(route`/rest/servicedeskapi/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        serviceDeskId: config.serviceDeskId,
        requestTypeId: config.requestTypeId,
        requestFieldValues: { summary, description },
        ...(behalf ? { raiseOnBehalfOf: behalf } : {}),
      }),
    });
  let res = await send(onBehalfOf);
  if (!res.ok && onBehalfOf) {
    console.warn('raising on behalf of the merchant failed; raising as the app', res.status, await res.text());
    res = await send(null);
  }
  if (!res.ok) throw new Error(`Creating request failed: ${res.status} ${await res.text()}`);
  const json: { issueId: string; issueKey: string } = await res.json();
  return { issueId: json.issueId, issueKey: json.issueKey };
};

export const addComment = async (issueIdOrKey: string, body: string, isPublic: boolean): Promise<void> => {
  const res = await api.asApp().requestJira(route`/rest/servicedeskapi/request/${issueIdOrKey}/comment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ body, public: isPublic }),
  });
  if (!res.ok) throw new Error(`Adding comment failed: ${res.status} ${await res.text()}`);
};

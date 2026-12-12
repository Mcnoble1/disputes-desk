import { randomBytes } from 'node:crypto';
import { kvs } from '@forge/kvs';

const PROJECT_KEY = 'settings:project-key';
const SECRET_KEY = 'intake-secret';
export const DEFAULT_PROJECT = 'CB';

export const projectKey = async (): Promise<string> => (await kvs.get<string>(PROJECT_KEY)) ?? DEFAULT_PROJECT;

export const setProjectKey = async (key: string): Promise<void> => {
  await kvs.set(PROJECT_KEY, key);
  await kvs.delete('desk-config');
};

/** This site's processor secret. Created on first use so every install has its own. */
export const intakeSecret = async (): Promise<string> => {
  const existing = await kvs.getSecret<string>(SECRET_KEY);
  if (existing) return existing;
  return rotateIntakeSecret();
};

export const rotateIntakeSecret = async (): Promise<string> => {
  const secret = randomBytes(24).toString('base64url');
  await kvs.setSecret(SECRET_KEY, secret);
  return secret;
};

/** The secret header must match this site's secret, or the developer's environment variable. */
export const secretMatches = async (given: string | undefined): Promise<boolean> => {
  if (!given) return false;
  const env = process.env.INTAKE_SECRET;
  if (env && given === env) return true;
  const stored = await kvs.getSecret<string>(SECRET_KEY);
  return Boolean(stored && given === stored);
};

import 'server-only';
import { StudentError } from '../student/errors';
import { webinarUrl } from './live-policy';

export type WebinarJoinIdentity = {
  firstName: string;
  lastName: string;
  email: string;
};

function apiToken() {
  const token = process.env.WEBINAR_GG_TOKEN;
  if (!token) throw new StudentError('UNAVAILABLE');
  return token;
}

async function requestWebinarList(fetchImpl: typeof fetch) {
  let response: Response;
  try {
    response = await fetchImpl(
      'https://webinar-api.webinar.gg/api/v1/webinar/?page=1&limit=100',
      {
        headers: {
          Authorization: `Bearer ${apiToken()}`,
          Accept: 'application/json',
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      },
    );
  } catch {
    throw new StudentError('UNAVAILABLE');
  }
  if (!response.ok) throw new StudentError('UNAVAILABLE');
  try {
    return (await response.json()) as {
      data?: { webinars?: unknown };
    };
  } catch {
    throw new StudentError('UNAVAILABLE');
  }
}

/** Verify the saved ID belongs to this account before it can be published. */
export async function verifyWebinarMapping(input: {
  webinarId: string;
  baseUrl: string;
  fetchImpl?: typeof fetch;
}) {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(input.webinarId))
    throw new StudentError('INVALID_INPUT');
  let expectedUrl: string;
  try {
    expectedUrl = webinarUrl(input.baseUrl);
  } catch {
    throw new StudentError('INVALID_INPUT');
  }
  const result = await requestWebinarList(input.fetchImpl || fetch);
  const webinars = result.data?.webinars;
  if (!Array.isArray(webinars)) throw new StudentError('UNAVAILABLE');
  const record = webinars.find(
    (entry) =>
      !!entry &&
      typeof entry === 'object' &&
      (entry as { id?: unknown }).id === input.webinarId,
  ) as { url?: unknown } | undefined;
  if (!record || typeof record.url !== 'string')
    throw new StudentError('INVALID_INPUT');
  try {
    if (webinarUrl(record.url) !== expectedUrl)
      throw new StudentError('INVALID_INPUT');
  } catch (error) {
    if (error instanceof StudentError) throw error;
    throw new StudentError('INVALID_INPUT');
  }
}

type ProviderResponse = {
  success?: boolean;
  data?: unknown;
  token?: unknown;
  expiresAt?: unknown;
  error?: unknown;
};

function tokenFrom(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const body = value as ProviderResponse;
  if (typeof body.token === 'string') return body.token;
  if (body.data && typeof body.data === 'object') {
    const data = body.data as ProviderResponse;
    if (typeof data.token === 'string') return data.token;
    if (data.data && typeof data.data === 'object') {
      const nested = data.data as ProviderResponse;
      if (typeof nested.token === 'string') return nested.token;
    }
  }
  return null;
}

/** Provider credentials and join tokens stay in this server-only adapter. */
export async function createWebinarJoinUrl(input: {
  webinarId: string;
  baseUrl: string;
  identity: WebinarJoinIdentity;
  fetchImpl?: typeof fetch;
  now?: Date;
}) {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(input.webinarId))
    throw new StudentError('UNAVAILABLE');
  const credential = apiToken();
  let base: URL;
  try {
    base = new URL(webinarUrl(input.baseUrl));
  } catch {
    throw new StudentError('UNAVAILABLE');
  }
  if (
    !input.identity.email ||
    input.identity.email.length > 320 ||
    !input.identity.firstName ||
    input.identity.firstName.length > 100 ||
    !input.identity.lastName ||
    input.identity.lastName.length > 100
  )
    throw new StudentError('UNAVAILABLE');

  const fetchImpl = input.fetchImpl || fetch;
  let response: Response;
  try {
    response = await fetchImpl(
      'https://webinar-api.webinar.gg/api/v1/webinar/join-token',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${credential}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          webinarId: input.webinarId,
          firstName: input.identity.firstName,
          lastName: input.identity.lastName,
          email: input.identity.email,
          passcode: '',
        }),
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      },
    );
  } catch {
    throw new StudentError('UNAVAILABLE');
  }
  if (!response.ok) throw new StudentError('UNAVAILABLE');

  let body: ProviderResponse;
  try {
    body = (await response.json()) as ProviderResponse;
  } catch {
    throw new StudentError('UNAVAILABLE');
  }
  if (body.success === false) throw new StudentError('UNAVAILABLE');
  const token = tokenFrom(body);
  if (!token || token.length > 4096 || /[\s&#]/.test(token))
    throw new StudentError('UNAVAILABLE');
  const nestedExpiry =
    body.data && typeof body.data === 'object'
      ? (body.data as ProviderResponse).expiresAt
      : null;
  const expiryValue = body.expiresAt ?? nestedExpiry;
  const expiresAt = typeof expiryValue === 'string' ? expiryValue : null;
  if (
    expiresAt &&
    (!Number.isFinite(Date.parse(expiresAt)) ||
      Date.parse(expiresAt) <= (input.now || new Date()).getTime())
  )
    throw new StudentError('UNAVAILABLE');
  base.searchParams.set('token', token);
  return base.toString();
}

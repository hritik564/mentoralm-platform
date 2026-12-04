import 'server-only';
import { requestBody } from '../student/http';
import { StudentError } from '../student/errors';
import type { MutationLimiter } from '../student/abuse';
import type { SchoolRegistration } from './student';

/** Same-origin, authenticated, idempotent identity claim used only by POST /claim. */
export async function claimSchoolRegistration(
  request: Request,
  registration: SchoolRegistration,
  browser: string | null,
  resolveUserId: () => Promise<string | null>,
  limiter: Pick<MutationLimiter, 'check'>,
) {
  if (!browser) throw new StudentError('NOT_FOUND');
  const body = await requestBody(request);
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).length !== 0
  )
    throw new StudentError('INVALID_INPUT');
  const userId = await resolveUserId();
  if (!userId) throw new StudentError('UNAUTHENTICATED');
  await limiter.check(userId, 'school-registration');
  await registration.claim(browser, userId);
  return registration.read(browser, userId);
}

/** Anonymous abuse is bounded globally and isolated to the invitation being exercised. */
export async function limitSchoolExchange(
  token: string,
  registration: SchoolRegistration,
  limiter: Pick<MutationLimiter, 'check'>,
) {
  await limiter.check('global', 'school-registration-anonymous');
  const scope = await registration.exchangeScope(token);
  await limiter.check(scope, 'school-registration-invitation');
}

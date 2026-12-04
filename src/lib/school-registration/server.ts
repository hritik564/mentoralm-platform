import 'server-only';
import { cookies } from 'next/headers';
import { auth } from '@clerk/nextjs/server';
import { isAuthConfigured } from '../auth/config';
import { provisionUser } from '../student/repository';
import { getDatabase } from '../db/client';
import { isHostedEnvironment, platformEnvironment } from '../production/config';
import { trustedRequestOrigin } from '../platform/domains';
import { deploymentOrigins } from '../platform/domains';
import { StudentError } from '../student/errors';
import { tokenPattern } from './core';
export async function schoolActor() {
  if (!isAuthConfigured()) return null;
  const { userId } = await auth();
  return userId ? provisionUser(getDatabase(), userId) : null;
}
export async function schoolBrowser() {
  const jar = await cookies(),
    name = isHostedEnvironment(platformEnvironment())
      ? '__Host-mentoralm-school'
      : 'mentoralm-school';
  const value = jar.get(name)?.value;
  return value && tokenPattern.test(value) ? value : null;
}
export async function setSchoolBrowser(value: string) {
  const secure = isHostedEnvironment(platformEnvironment());
  (await cookies()).set(
    secure ? '__Host-mentoralm-school' : 'mentoralm-school',
    value,
    { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 30 * 86400 },
  );
}
export function schoolWebsiteOrigin() {
  const origin = deploymentOrigins().website;
  if (!origin) throw new StudentError('UNAVAILABLE');
  return origin;
}
export function requireSchoolWebsite(request: Request) {
  if (
    trustedRequestOrigin(
      request.headers.get('host') || new URL(request.url).host,
    ) !== schoolWebsiteOrigin()
  )
    throw new StudentError('NOT_FOUND');
}
export { schoolHeaders } from './headers';

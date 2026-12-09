import { createHash } from 'node:crypto';

export const WELCOME_EMAIL_FROM = 'MentoraLM <hello@mentoralm.com>';
export const WELCOME_EMAIL_RETRY_WINDOW_MS = 20 * 60 * 60 * 1000;
export const WELCOME_EMAIL_VERIFICATION_RECHECK_MS = 15 * 60 * 1000;

export interface ClerkWelcomeUser {
  firstName?: string | null;
  primaryEmailAddressId: string | null;
  emailAddresses: Array<{
    id: string;
    emailAddress: string;
    verification?: { status?: string | null } | null;
  }>;
}

export function parseWelcomeEmailCutoff(value: string | undefined): Date {
  if (!value) throw new Error('WELCOME_EMAIL_CUTOFF_REQUIRED');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value))
    throw new Error('WELCOME_EMAIL_CUTOFF_INVALID');
  const timestamp = Date.parse(value);
  if (
    !Number.isFinite(timestamp) ||
    new Date(timestamp).toISOString() !== value
  )
    throw new Error('WELCOME_EMAIL_CUTOFF_INVALID');
  return new Date(timestamp);
}

export function isEligibleWelcomeCreation(
  createdAt: number,
  enabledAfter: Date,
): boolean {
  return Number.isFinite(createdAt) && createdAt >= enabledAfter.getTime();
}

export function verifiedPrimaryEmail(user: ClerkWelcomeUser) {
  if (!user.primaryEmailAddressId) return null;
  const primary = user.emailAddresses.find(
    (email) => email.id === user.primaryEmailAddressId,
  );
  if (
    !primary ||
    primary.verification?.status !== 'verified' ||
    !primary.emailAddress.trim()
  )
    return null;
  return {
    email: primary.emailAddress.trim(),
    firstName: sanitizeWelcomeFirstName(user.firstName),
  };
}

export function sanitizeWelcomeFirstName(value: string | null | undefined) {
  const safe = value
    ?.replace(/[^\p{L}\p{M}\p{N} .'-]/gu, '')
    .trim()
    .slice(0, 80);
  return safe || 'there';
}

export function welcomeEmailIdempotencyKey(clerkUserId: string) {
  const digest = createHash('sha256').update(clerkUserId).digest('hex');
  return `welcome-v1-${digest}`;
}

export function welcomeRetryAt(
  attemptCount: number,
  firstAttemptAt: Date,
  now: Date,
) {
  if (now.getTime() - firstAttemptAt.getTime() >= WELCOME_EMAIL_RETRY_WINDOW_MS)
    return null;
  const delay = Math.min(
    15 * 60 * 1000 * 2 ** Math.max(0, attemptCount - 1),
    6 * 60 * 60 * 1000,
  );
  const retryAt = new Date(now.getTime() + delay);
  if (
    retryAt.getTime() - firstAttemptAt.getTime() >=
    WELCOME_EMAIL_RETRY_WINDOW_MS
  )
    return null;
  return retryAt;
}

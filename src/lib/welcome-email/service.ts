import 'server-only';
import { getDatabase } from '@/lib/db/client';
import type { WelcomeEmailJob, WelcomeEmailRepository } from './repository';
import { sendWelcomeTemplate, type WelcomeEmailSendResult } from './resend';
import {
  isEligibleWelcomeCreation,
  parseWelcomeEmailCutoff,
  verifiedPrimaryEmail,
  WELCOME_EMAIL_VERIFICATION_RECHECK_MS,
  welcomeRetryAt,
  type ClerkWelcomeUser,
} from './policy';

export type WelcomeClerkEvent =
  | { type: 'user.created'; data: { id: string; created_at: number } }
  | { type: 'user.updated'; data: { id: string } };

export async function acceptWelcomeClerkEvent(
  event: unknown,
  repository: WelcomeEmailRepository,
  enabledAfterValue: string | undefined,
  now = new Date(),
) {
  if (!event || typeof event !== 'object') return 'ignored' as const;
  const candidate = event as {
    type?: unknown;
    data?: { id?: unknown; created_at?: unknown };
  };
  if (
    (candidate.type !== 'user.created' && candidate.type !== 'user.updated') ||
    typeof candidate.data?.id !== 'string' ||
    !candidate.data.id
  )
    return 'ignored' as const;

  if (candidate.type === 'user.created') {
    if (
      typeof candidate.data.created_at !== 'number' ||
      !Number.isFinite(candidate.data.created_at)
    )
      throw new Error('WELCOME_EVENT_INVALID');
    const cutoff = parseWelcomeEmailCutoff(enabledAfterValue);
    if (!isEligibleWelcomeCreation(candidate.data.created_at, cutoff))
      return 'ignored_existing' as const;
    await repository.enqueue(candidate.data.id, now);
    return 'queued' as const;
  }

  const woken = await repository.wakeForVerification(candidate.data.id, now);
  return woken ? ('woken' as const) : ('ignored' as const);
}

export interface WelcomeEmailRuntimeConfig {
  apiKey: string;
  templateId: string;
}

export function welcomeEmailRuntimeConfig(
  env: Record<string, string | undefined> = process.env,
): WelcomeEmailRuntimeConfig | null {
  const apiKey = env.RESEND_API_KEY?.trim();
  const templateId = env.RESEND_WELCOME_TEMPLATE_ID?.trim();
  return apiKey && templateId ? { apiKey, templateId } : null;
}

export interface WelcomeEmailWorkerResult {
  disabled: boolean;
  processed: number;
  sent: number;
  waiting: number;
  retrying: number;
  review: number;
  suppressed: number;
}

export interface WelcomeEmailWorkerOptions {
  repository: WelcomeEmailRepository;
  config?: WelcomeEmailRuntimeConfig | null;
  clerkAvailable?: boolean;
  loadUser?: (clerkUserId: string) => Promise<ClerkWelcomeUser | null>;
  isStudent?: (clerkUserId: string) => Promise<boolean>;
  send?: (payload: {
    recipientEmail: string;
    firstName: string;
    clerkUserId: string;
    templateId: string;
    apiKey: string;
  }) => Promise<WelcomeEmailSendResult>;
  now?: () => Date;
  limit?: number;
}

export async function runWelcomeEmailWorker(
  options: WelcomeEmailWorkerOptions,
): Promise<WelcomeEmailWorkerResult> {
  const config =
    options.config === undefined ? welcomeEmailRuntimeConfig() : options.config;
  const clerkAvailable =
    options.clerkAvailable ?? Boolean(process.env.CLERK_SECRET_KEY?.trim());
  const result: WelcomeEmailWorkerResult = {
    disabled: !config || !clerkAvailable,
    processed: 0,
    sent: 0,
    waiting: 0,
    retrying: 0,
    review: 0,
    suppressed: 0,
  };
  if (!config || !clerkAvailable) return result;

  const now = options.now || (() => new Date());
  const limit = Math.max(1, Math.min(options.limit || 10, 50));
  const loadUser = options.loadUser || loadCurrentClerkUser;
  const isStudent = options.isStudent || isEligibleStudentAccount;
  const send = options.send || ((payload) => sendWelcomeTemplate(payload));

  for (let index = 0; index < limit; index += 1) {
    const claimedAt = now();
    const job = await options.repository.claimNext(claimedAt);
    if (!job) break;
    result.processed += 1;
    const outcome = await processClaimedJob(
      job,
      options.repository,
      { config, loadUser, isStudent, send },
      now,
    );
    result[outcome] += 1;
  }
  return result;
}

async function processClaimedJob(
  job: WelcomeEmailJob,
  repository: WelcomeEmailRepository,
  dependencies: {
    config: WelcomeEmailRuntimeConfig;
    loadUser: (clerkUserId: string) => Promise<ClerkWelcomeUser | null>;
    isStudent: (clerkUserId: string) => Promise<boolean>;
    send: NonNullable<WelcomeEmailWorkerOptions['send']>;
  },
  now: () => Date,
): Promise<'sent' | 'waiting' | 'retrying' | 'review' | 'suppressed'> {
  let recipientEmail = job.recipientEmail;
  let firstName = job.firstName || 'there';
  if (!recipientEmail) {
    let user: ClerkWelcomeUser | null;
    try {
      user = await dependencies.loadUser(job.clerkUserId);
    } catch {
      await repository.retryLookup(
        job.id,
        new Date(now().getTime() + WELCOME_EMAIL_VERIFICATION_RECHECK_MS),
      );
      return 'retrying';
    }
    if (!user) {
      await repository.suppress(job.id, 'CLERK_USER_UNAVAILABLE');
      return 'suppressed';
    }
    let studentEligible: boolean;
    try {
      studentEligible = await dependencies.isStudent(job.clerkUserId);
    } catch {
      await repository.retryLookup(
        job.id,
        new Date(now().getTime() + WELCOME_EMAIL_VERIFICATION_RECHECK_MS),
      );
      return 'retrying';
    }
    if (!studentEligible) {
      await repository.suppress(job.id, 'NON_STUDENT_ACCOUNT');
      return 'suppressed';
    }
    const verified = verifiedPrimaryEmail(user);
    if (!verified) {
      await repository.waitForVerification(
        job.id,
        new Date(now().getTime() + WELCOME_EMAIL_VERIFICATION_RECHECK_MS),
      );
      return 'waiting';
    }
    const saved = await repository.saveRecipient(
      job.id,
      verified.email,
      verified.firstName,
    );
    recipientEmail = saved.recipientEmail;
    firstName = saved.firstName || 'there';
  }
  if (!recipientEmail) {
    await repository.markReview(job.id, 'RECIPIENT_SNAPSHOT_MISSING');
    return 'review';
  }

  const beforeAttempt = now();
  if (
    job.firstAttemptAt &&
    beforeAttempt.getTime() - job.firstAttemptAt.getTime() >=
      20 * 60 * 60 * 1000
  ) {
    await repository.markReview(job.id, 'IDEMPOTENCY_WINDOW_EXPIRED');
    return 'review';
  }

  const attempt = await repository.startAttempt(job.id, beforeAttempt);
  if (!attempt.firstAttemptAt) {
    await repository.markReview(job.id, 'FIRST_ATTEMPT_TIME_MISSING');
    return 'review';
  }
  const response = await dependencies
    .send({
      recipientEmail,
      firstName,
      clerkUserId: job.clerkUserId,
      templateId: dependencies.config.templateId,
      apiKey: dependencies.config.apiKey,
    })
    .catch(() => ({ kind: 'retry', errorCode: 'RESEND_NETWORK' }) as const);

  if (response.kind === 'sent') {
    await repository.markSent(job.id, response.resendEmailId);
    return 'sent';
  }
  if (response.kind === 'review') {
    await repository.markReview(job.id, response.errorCode);
    return 'review';
  }
  const retryAt = welcomeRetryAt(
    attempt.attemptCount,
    attempt.firstAttemptAt,
    now(),
  );
  if (!retryAt) {
    await repository.markReview(job.id, 'IDEMPOTENCY_WINDOW_EXPIRED');
    return 'review';
  }
  await repository.retrySend(job.id, retryAt, response.errorCode);
  return 'retrying';
}

async function loadCurrentClerkUser(
  clerkUserId: string,
): Promise<ClerkWelcomeUser | null> {
  try {
    const { clerkClient } = await import('@clerk/nextjs/server');
    return (await (
      await clerkClient()
    ).users.getUser(clerkUserId)) as ClerkWelcomeUser;
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'status' in error &&
      error.status === 404
    )
      return null;
    throw error;
  }
}

async function isEligibleStudentAccount(clerkUserId: string) {
  const user = await getDatabase().user.findUnique({
    where: { clerkUserId },
    select: {
      role: true,
      roleAssignments: { select: { role: true } },
    },
  });
  // A missing local profile follows the existing provisionUser() default role,
  // but this check does not create or provision that profile.
  return (
    !user ||
    (user.role === 'STUDENT' &&
      user.roleAssignments.every((assignment) => assignment.role === 'STUDENT'))
  );
}

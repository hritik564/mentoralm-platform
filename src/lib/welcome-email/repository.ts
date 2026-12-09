import 'server-only';
import type { PrismaClient } from '../../generated/prisma/client';

export interface WelcomeEmailJob {
  id: string;
  clerkUserId: string;
  attemptCount: number;
  firstAttemptAt: Date | null;
  recipientEmail: string | null;
  firstName: string | null;
}

export interface WelcomeEmailRepository {
  enqueue(clerkUserId: string, now: Date): Promise<void>;
  wakeForVerification(clerkUserId: string, now: Date): Promise<boolean>;
  claimNext(now: Date): Promise<WelcomeEmailJob | null>;
  saveRecipient(
    id: string,
    recipientEmail: string,
    firstName: string,
  ): Promise<WelcomeEmailJob>;
  startAttempt(id: string, now: Date): Promise<WelcomeEmailJob>;
  waitForVerification(id: string, nextAttemptAt: Date): Promise<void>;
  retryLookup(id: string, nextAttemptAt: Date): Promise<void>;
  retrySend(id: string, nextAttemptAt: Date, errorCode: string): Promise<void>;
  markSent(id: string, resendEmailId: string): Promise<void>;
  markReview(id: string, errorCode: string): Promise<void>;
  suppress(id: string, errorCode: string): Promise<void>;
}

export class PrismaWelcomeEmailRepository implements WelcomeEmailRepository {
  constructor(private readonly db: PrismaClient) {}

  async enqueue(clerkUserId: string, now: Date) {
    await this.db.welcomeEmailOutbox.upsert({
      where: { clerkUserId },
      create: {
        clerkUserId,
        status: 'WAITING_VERIFICATION',
        nextAttemptAt: now,
      },
      update: {},
    });
  }

  async wakeForVerification(clerkUserId: string, now: Date) {
    const result = await this.db.welcomeEmailOutbox.updateMany({
      where: { clerkUserId, status: 'WAITING_VERIFICATION' },
      data: { nextAttemptAt: now },
    });
    return result.count > 0;
  }

  async claimNext(now: Date) {
    const leaseExpiresAt = new Date(now.getTime() + 10 * 60 * 1000);
    return this.db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<WelcomeEmailJob[]>`
        WITH candidate AS (
          SELECT "id"
          FROM "WelcomeEmailOutbox"
          WHERE (
            (
              "status" IN ('WAITING_VERIFICATION', 'RETRY')
              AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" <= ${now})
            )
            OR (
              "status" = 'PROCESSING'
              AND "leaseExpiresAt" <= ${now}
            )
          )
          ORDER BY "createdAt"
          FOR UPDATE SKIP LOCKED
          LIMIT 1
        )
        UPDATE "WelcomeEmailOutbox" AS outbox
        SET "status" = 'PROCESSING',
            "leaseExpiresAt" = ${leaseExpiresAt},
            "updatedAt" = ${now}
        FROM candidate
        WHERE outbox."id" = candidate."id"
        RETURNING outbox."id", outbox."clerkUserId", outbox."attemptCount",
                  outbox."firstAttemptAt", outbox."recipientEmail", outbox."firstName"
      `;
      return rows[0] || null;
    });
  }

  async saveRecipient(id: string, recipientEmail: string, firstName: string) {
    const existing = await this.db.welcomeEmailOutbox.findUniqueOrThrow({
      where: { id },
      select: { status: true, recipientEmail: true },
    });
    if (existing.status !== 'PROCESSING')
      throw new Error('WELCOME_EMAIL_CLAIM_LOST');
    if (!existing.recipientEmail) {
      const saved = await this.db.welcomeEmailOutbox.updateMany({
        where: { id, status: 'PROCESSING', recipientEmail: null },
        data: { recipientEmail, firstName },
      });
      if (saved.count !== 1) throw new Error('WELCOME_EMAIL_CLAIM_LOST');
    }
    return this.readJob(id);
  }

  async startAttempt(id: string, now: Date) {
    return this.db.$transaction(async (tx) => {
      const existing = await tx.welcomeEmailOutbox.findUniqueOrThrow({
        where: { id },
        select: { status: true, firstAttemptAt: true },
      });
      if (existing.status !== 'PROCESSING')
        throw new Error('WELCOME_EMAIL_CLAIM_LOST');
      const updated = await tx.welcomeEmailOutbox.updateMany({
        where: { id, status: 'PROCESSING' },
        data: {
          attemptCount: { increment: 1 },
          firstAttemptAt: existing.firstAttemptAt || now,
        },
      });
      if (updated.count !== 1) throw new Error('WELCOME_EMAIL_CLAIM_LOST');
      return tx.welcomeEmailOutbox.findUniqueOrThrow({
        where: { id },
        select: {
          id: true,
          clerkUserId: true,
          attemptCount: true,
          firstAttemptAt: true,
          recipientEmail: true,
          firstName: true,
        },
      });
    });
  }

  async waitForVerification(id: string, nextAttemptAt: Date) {
    await this.updateClaimed(id, {
      status: 'WAITING_VERIFICATION',
      nextAttemptAt,
      leaseExpiresAt: null,
    });
  }

  async retryLookup(id: string, nextAttemptAt: Date) {
    await this.updateClaimed(id, {
      status: 'RETRY',
      nextAttemptAt,
      leaseExpiresAt: null,
      lastErrorCode: 'CLERK_LOOKUP_FAILED',
    });
  }

  async retrySend(id: string, nextAttemptAt: Date, errorCode: string) {
    await this.updateClaimed(id, {
      status: 'RETRY',
      nextAttemptAt,
      leaseExpiresAt: null,
      lastErrorCode: errorCode,
    });
  }

  async markSent(id: string, resendEmailId: string) {
    await this.updateClaimed(id, {
      status: 'SENT',
      resendEmailId,
      recipientEmail: null,
      firstName: null,
      nextAttemptAt: null,
      leaseExpiresAt: null,
      lastErrorCode: null,
    });
  }

  async markReview(id: string, errorCode: string) {
    await this.updateClaimed(id, {
      status: 'REVIEW',
      recipientEmail: null,
      firstName: null,
      nextAttemptAt: null,
      leaseExpiresAt: null,
      lastErrorCode: errorCode,
    });
  }

  async suppress(id: string, errorCode: string) {
    await this.updateClaimed(id, {
      status: 'SUPPRESSED',
      recipientEmail: null,
      firstName: null,
      nextAttemptAt: null,
      leaseExpiresAt: null,
      lastErrorCode: errorCode,
    });
  }

  private async updateClaimed(
    id: string,
    data: Parameters<
      PrismaClient['welcomeEmailOutbox']['updateMany']
    >[0]['data'],
  ) {
    const result = await this.db.welcomeEmailOutbox.updateMany({
      where: { id, status: 'PROCESSING' },
      data,
    });
    if (result.count !== 1) throw new Error('WELCOME_EMAIL_CLAIM_LOST');
  }

  private async readJob(id: string) {
    return this.db.welcomeEmailOutbox.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        clerkUserId: true,
        attemptCount: true,
        firstAttemptAt: true,
        recipientEmail: true,
        firstName: true,
      },
    });
  }
}

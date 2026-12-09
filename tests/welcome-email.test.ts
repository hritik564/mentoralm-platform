import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import type {
  WelcomeEmailJob,
  WelcomeEmailRepository,
} from '../src/lib/welcome-email/repository';
import {
  acceptWelcomeClerkEvent,
  runWelcomeEmailWorker,
} from '../src/lib/welcome-email/service';
import {
  isEligibleWelcomeCreation,
  parseWelcomeEmailCutoff,
  sanitizeWelcomeFirstName,
  verifiedPrimaryEmail,
  welcomeEmailIdempotencyKey,
  welcomeRetryAt,
} from '../src/lib/welcome-email/policy';
import { sendWelcomeTemplate } from '../src/lib/welcome-email/resend';
import { verifyClerkWebhookRequest } from '../src/lib/welcome-email/webhook';

const cutoff = '2026-12-09T12:00:00.000Z';
const now = new Date('2026-12-09T12:30:00.000Z');

interface MemoryJob extends WelcomeEmailJob {
  status:
    | 'WAITING_VERIFICATION'
    | 'PROCESSING'
    | 'RETRY'
    | 'SENT'
    | 'REVIEW'
    | 'SUPPRESSED';
  nextAttemptAt: Date | null;
  leaseExpiresAt: Date | null;
  resendEmailId: string | null;
  lastErrorCode: string | null;
}

class MemoryRepository implements WelcomeEmailRepository {
  jobs: MemoryJob[] = [];
  private nextId = 1;

  async enqueue(clerkUserId: string, at: Date) {
    if (this.jobs.some((job) => job.clerkUserId === clerkUserId)) return;
    this.jobs.push({
      id: `job-${this.nextId++}`,
      clerkUserId,
      attemptCount: 0,
      firstAttemptAt: null,
      recipientEmail: null,
      firstName: null,
      status: 'WAITING_VERIFICATION',
      nextAttemptAt: at,
      leaseExpiresAt: null,
      resendEmailId: null,
      lastErrorCode: null,
    });
  }

  async wakeForVerification(clerkUserId: string, at: Date) {
    const job = this.jobs.find(
      (candidate) =>
        candidate.clerkUserId === clerkUserId &&
        candidate.status === 'WAITING_VERIFICATION',
    );
    if (!job) return false;
    job.nextAttemptAt = at;
    return true;
  }

  async claimNext(at: Date) {
    const job = this.jobs.find(
      (candidate) =>
        (['WAITING_VERIFICATION', 'RETRY'].includes(candidate.status) &&
          (!candidate.nextAttemptAt || candidate.nextAttemptAt <= at)) ||
        (candidate.status === 'PROCESSING' &&
          Boolean(candidate.leaseExpiresAt && candidate.leaseExpiresAt <= at)),
    );
    if (!job) return null;
    job.status = 'PROCESSING';
    job.leaseExpiresAt = new Date(at.getTime() + 10 * 60_000);
    return this.view(job);
  }

  async saveRecipient(id: string, recipientEmail: string, firstName: string) {
    const job = this.require(id);
    if (!job.recipientEmail) {
      job.recipientEmail = recipientEmail;
      job.firstName = firstName;
    }
    return this.view(job);
  }

  async startAttempt(id: string, at: Date) {
    const job = this.require(id);
    job.attemptCount += 1;
    job.firstAttemptAt ||= at;
    return this.view(job);
  }

  async waitForVerification(id: string, nextAttemptAt: Date) {
    const job = this.require(id);
    job.status = 'WAITING_VERIFICATION';
    job.nextAttemptAt = nextAttemptAt;
    job.leaseExpiresAt = null;
  }

  async retryLookup(id: string, nextAttemptAt: Date) {
    const job = this.require(id);
    job.status = 'RETRY';
    job.nextAttemptAt = nextAttemptAt;
    job.leaseExpiresAt = null;
    job.lastErrorCode = 'CLERK_LOOKUP_FAILED';
  }

  async retrySend(id: string, nextAttemptAt: Date, errorCode: string) {
    const job = this.require(id);
    job.status = 'RETRY';
    job.nextAttemptAt = nextAttemptAt;
    job.leaseExpiresAt = null;
    job.lastErrorCode = errorCode;
  }

  async markSent(id: string, resendEmailId: string) {
    const job = this.require(id);
    job.status = 'SENT';
    job.resendEmailId = resendEmailId;
    job.recipientEmail = null;
    job.firstName = null;
    job.nextAttemptAt = null;
    job.leaseExpiresAt = null;
    job.lastErrorCode = null;
  }

  async markReview(id: string, errorCode: string) {
    const job = this.require(id);
    job.status = 'REVIEW';
    job.recipientEmail = null;
    job.firstName = null;
    job.nextAttemptAt = null;
    job.leaseExpiresAt = null;
    job.lastErrorCode = errorCode;
  }

  async suppress(id: string, errorCode: string) {
    const job = this.require(id);
    job.status = 'SUPPRESSED';
    job.recipientEmail = null;
    job.firstName = null;
    job.nextAttemptAt = null;
    job.leaseExpiresAt = null;
    job.lastErrorCode = errorCode;
  }

  private require(id: string) {
    const job = this.jobs.find((candidate) => candidate.id === id);
    assert.ok(job);
    return job;
  }

  private view(job: MemoryJob): WelcomeEmailJob {
    return {
      id: job.id,
      clerkUserId: job.clerkUserId,
      attemptCount: job.attemptCount,
      firstAttemptAt: job.firstAttemptAt,
      recipientEmail: job.recipientEmail,
      firstName: job.firstName,
    };
  }
}

test('creation cutoff rejects existing users and includes users created at cutoff', () => {
  const parsed = parseWelcomeEmailCutoff(cutoff);
  assert.equal(isEligibleWelcomeCreation(parsed.getTime() - 1, parsed), false);
  assert.equal(isEligibleWelcomeCreation(parsed.getTime(), parsed), true);
  assert.throws(() => parseWelcomeEmailCutoff(undefined));
  assert.throws(() => parseWelcomeEmailCutoff('not-a-date'));
});

test('only a verified primary email is eligible; missing first name uses fallback', () => {
  assert.equal(
    verifiedPrimaryEmail({
      primaryEmailAddressId: 'primary',
      firstName: '  ',
      emailAddresses: [
        {
          id: 'primary',
          emailAddress: 'primary@example.test',
          verification: { status: 'unverified' },
        },
        {
          id: 'secondary',
          emailAddress: 'secondary@example.test',
          verification: { status: 'verified' },
        },
      ],
    }),
    null,
  );
  assert.deepEqual(
    verifiedPrimaryEmail({
      primaryEmailAddressId: 'primary',
      firstName: null,
      emailAddresses: [
        {
          id: 'primary',
          emailAddress: 'primary@example.test',
          verification: { status: 'verified' },
        },
      ],
    }),
    { email: 'primary@example.test', firstName: 'there' },
  );
  assert.equal(sanitizeWelcomeFirstName('<img src=x> Ada'), 'img srcx Ada');
});

test('duplicate and out-of-order Clerk events do not create duplicate welcome rows', async () => {
  const repository = new MemoryRepository();
  const userCreated = {
    type: 'user.created',
    data: {
      id: 'user_synthetic',
      created_at: Date.parse(cutoff),
    },
  };
  assert.equal(
    await acceptWelcomeClerkEvent(
      { type: 'user.updated', data: { id: 'user_synthetic' } },
      repository,
      cutoff,
      now,
    ),
    'ignored',
  );
  assert.equal(
    await acceptWelcomeClerkEvent(userCreated, repository, cutoff, now),
    'queued',
  );
  assert.equal(
    await acceptWelcomeClerkEvent(userCreated, repository, cutoff, now),
    'queued',
  );
  assert.equal(repository.jobs.length, 1);
  assert.equal(
    await acceptWelcomeClerkEvent(
      {
        type: 'user.created',
        data: {
          id: 'user_before_cutoff',
          created_at: Date.parse(cutoff) - 1,
        },
      },
      repository,
      cutoff,
      now,
    ),
    'ignored_existing',
  );
  assert.equal(repository.jobs.length, 1);
  assert.equal(
    await acceptWelcomeClerkEvent(
      { type: 'user.updated', data: { id: 'user_synthetic' } },
      repository,
      cutoff,
      now,
    ),
    'woken',
  );
  let sendCount = 0;
  const workerOptions = {
    repository,
    config: { apiKey: 'synthetic-key', templateId: 'template_test' },
    clerkAvailable: true,
    isStudent: async () => true,
    loadUser: async () => ({
      primaryEmailAddressId: 'primary',
      firstName: 'Ada',
      emailAddresses: [
        {
          id: 'primary',
          emailAddress: 'ada@example.test',
          verification: { status: 'verified' },
        },
      ],
    }),
    send: async () => {
      sendCount += 1;
      return { kind: 'sent', resendEmailId: 'email_synthetic' } as const;
    },
    now: () => now,
  };
  assert.equal(
    (await runWelcomeEmailWorker({ ...workerOptions, limit: 1 })).sent,
    1,
  );
  await acceptWelcomeClerkEvent(userCreated, repository, cutoff, now);
  await acceptWelcomeClerkEvent(userCreated, repository, cutoff, now);
  assert.equal(
    (await runWelcomeEmailWorker({ ...workerOptions, limit: 1 })).processed,
    0,
  );
  assert.equal(sendCount, 1);
});

test('worker sends once after verification and retains identical recipient snapshot on retry', async () => {
  const repository = new MemoryRepository();
  await repository.enqueue('user_synthetic', now);
  const payloads: Array<{ recipientEmail: string; firstName: string }> = [];
  let calls = 0;
  const base = {
    repository,
    config: { apiKey: 'synthetic-key', templateId: 'template_test' },
    clerkAvailable: true,
    isStudent: async () => true,
    loadUser: async () => ({
      primaryEmailAddressId: 'primary',
      firstName: 'Ada',
      emailAddresses: [
        {
          id: 'primary',
          emailAddress: 'ada@example.test',
          verification: { status: 'verified' },
        },
      ],
    }),
    send: async (payload: {
      recipientEmail: string;
      firstName: string;
      clerkUserId: string;
      templateId: string;
      apiKey: string;
    }) => {
      calls += 1;
      payloads.push({
        recipientEmail: payload.recipientEmail,
        firstName: payload.firstName,
      });
      return calls === 1
        ? ({ kind: 'retry', errorCode: 'RESEND_HTTP_503' } as const)
        : ({ kind: 'sent', resendEmailId: 'email_synthetic' } as const);
    },
  };
  const first = await runWelcomeEmailWorker({
    ...base,
    now: () => now,
    limit: 1,
  });
  assert.equal(first.retrying, 1);
  assert.equal(repository.jobs[0].status, 'RETRY');

  const retryTime = new Date(now.getTime() + 15 * 60_000);
  const second = await runWelcomeEmailWorker({
    ...base,
    isStudent: async () => {
      throw new Error('A retry must use its persisted recipient snapshot.');
    },
    loadUser: async () => {
      throw new Error('A retry must use its persisted recipient snapshot.');
    },
    now: () => retryTime,
    limit: 1,
  });
  assert.equal(second.sent, 1);
  assert.equal(repository.jobs[0].status, 'SENT');
  assert.equal(repository.jobs[0].recipientEmail, null);
  assert.deepEqual(payloads, [
    { recipientEmail: 'ada@example.test', firstName: 'Ada' },
    { recipientEmail: 'ada@example.test', firstName: 'Ada' },
  ]);
  assert.equal(calls, 2);
});

test('unverified accounts wait without sending and provider absence fails closed', async () => {
  const repository = new MemoryRepository();
  await repository.enqueue('user_unverified', now);
  const outcome = await runWelcomeEmailWorker({
    repository,
    config: { apiKey: 'synthetic-key', templateId: 'template_test' },
    clerkAvailable: true,
    isStudent: async () => true,
    loadUser: async () => ({
      primaryEmailAddressId: 'primary',
      emailAddresses: [
        {
          id: 'primary',
          emailAddress: 'student@example.test',
          verification: { status: 'unverified' },
        },
      ],
    }),
    send: async () => {
      assert.fail('Unverified primary email must never be sent.');
    },
    now: () => now,
  });
  assert.equal(outcome.waiting, 1);
  assert.equal(repository.jobs[0].status, 'WAITING_VERIFICATION');

  const disabled = await runWelcomeEmailWorker({
    repository,
    config: null,
    clerkAvailable: true,
    send: async () => {
      assert.fail('Missing provider configuration must not send.');
    },
  });
  assert.equal(disabled.disabled, true);
  assert.equal(disabled.processed, 0);
});

test('non-student and staff identities are suppressed without sending', async () => {
  for (const role of ['ADMIN', 'INSTRUCTOR'] as const) {
    const repository = new MemoryRepository();
    await repository.enqueue(`user_${role}`, now);
    const outcome = await runWelcomeEmailWorker({
      repository,
      config: { apiKey: 'synthetic-key', templateId: 'template_test' },
      clerkAvailable: true,
      isStudent: async () => false,
      loadUser: async () => ({
        primaryEmailAddressId: 'primary',
        firstName: role,
        emailAddresses: [
          {
            id: 'primary',
            emailAddress: `${role.toLowerCase()}@example.test`,
            verification: { status: 'verified' },
          },
        ],
      }),
      send: async () => {
        assert.fail(`${role} must not receive student welcome mail.`);
      },
      now: () => now,
    });
    assert.equal(outcome.suppressed, 1);
    assert.equal(repository.jobs[0].status, 'SUPPRESSED');
  }
});

test('uncertain sends stop before Resend idempotency expires', () => {
  assert.equal(
    welcomeRetryAt(1, new Date(now.getTime() - 20 * 60 * 60_000), now),
    null,
  );
  assert.equal(
    welcomeRetryAt(1, new Date(now.getTime() - (19 * 60 + 50) * 60_000), now),
    null,
  );
  assert.equal(
    welcomeRetryAt(1, now, now)?.getTime(),
    now.getTime() + 15 * 60_000,
  );
  const key = welcomeEmailIdempotencyKey('user_synthetic');
  assert.equal(key, welcomeEmailIdempotencyKey('user_synthetic'));
  assert.equal(key.includes('user_synthetic'), false);
});

test('Resend template request uses the approved sender and variable without exposing key in body', async () => {
  let requestBody = '';
  let requestHeaders: Headers | undefined;
  const result = await sendWelcomeTemplate(
    {
      recipientEmail: 'student@example.test',
      firstName: 'Ada',
      clerkUserId: 'user_synthetic',
      templateId: 'template_test',
      apiKey: 'synthetic-key',
    },
    async (_input, init) => {
      requestBody = String(init?.body || '');
      requestHeaders = new Headers(init?.headers);
      return Response.json({ id: 'email_synthetic' });
    },
  );
  assert.deepEqual(result, { kind: 'sent', resendEmailId: 'email_synthetic' });
  assert.equal(JSON.parse(requestBody).from, 'MentoraLM <hello@mentoralm.com>');
  assert.deepEqual(JSON.parse(requestBody).template.variables, {
    USER_FIRST_NAME: 'Ada',
  });
  assert.equal(requestBody.includes('synthetic-key'), false);
  assert.equal(
    requestHeaders?.get('Idempotency-Key'),
    welcomeEmailIdempotencyKey('user_synthetic'),
  );
  assert.equal(requestHeaders?.get('Authorization'), 'Bearer synthetic-key');
});

test('Clerk webhook signature verification rejects invalid signatures and accepts valid ones', async () => {
  const secretBytes = Buffer.from('synthetic-signing-secret');
  const signingSecret = `whsec_${secretBytes.toString('base64')}`;
  const id = 'msg_synthetic';
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const payload = JSON.stringify({
    type: 'user.created',
    data: { id: 'user_synthetic', created_at: Date.now() },
  });
  const signature = createHmac('sha256', secretBytes)
    .update(`${id}.${timestamp}.${payload}`)
    .digest('base64');
  const headers = {
    'svix-id': id,
    'svix-timestamp': timestamp,
    'svix-signature': `v1,${signature}`,
    'content-type': 'application/json',
  };
  const valid = await verifyClerkWebhookRequest(
    new Request('https://example.test/api/webhooks/clerk', {
      method: 'POST',
      headers,
      body: payload,
    }),
    signingSecret,
  );
  assert.equal(valid.type, 'user.created');
  await assert.rejects(
    verifyClerkWebhookRequest(
      new Request('https://example.test/api/webhooks/clerk', {
        method: 'POST',
        headers: { ...headers, 'svix-signature': 'v1,invalid' },
        body: payload,
      }),
      signingSecret,
    ),
  );
  await assert.rejects(
    verifyClerkWebhookRequest(
      new Request('https://example.test/api/webhooks/clerk', {
        method: 'POST',
        body: payload,
      }),
      '',
    ),
  );
});

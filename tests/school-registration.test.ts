import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import {
  registrationFixture,
  acknowledgement,
} from './helpers/school-registration';
import { RegistrationAdmin } from '../src/lib/school-registration/admin';
import { SchoolRegistration } from '../src/lib/school-registration/student';
import {
  claimSchoolRegistration,
  limitSchoolExchange,
} from '../src/lib/school-registration/requests';
import { LocalMutationLimiter } from '../src/lib/student/abuse';
import { trustedRequestOrigin } from '../src/lib/platform/domains';
import { digest } from '../src/lib/school-registration/core';
import { safeRoute, logRecord } from '../src/lib/production/log-record';
import { dashboardDestination } from '../src/lib/auth/redirects';
import { LearningRepository } from '../src/lib/lms/learning';
import { entitledStudentWhere } from '../src/lib/lms/entitlement';
import { m5Purchase } from './helpers/marketplace-m5';
import { MarketplaceDeliveryService } from '../src/lib/marketplace/delivery/service';
import { AdminOperations } from '../src/lib/admin/operations';
import { adminId } from '../src/lib/admin/handles';
import { lockBatch } from '../src/lib/admin/operations';
import { enrollmentAccessWhere } from '../src/lib/lms/enrollment-access';
import { isolatedDatabase } from './helpers/d4-database';
import { migrationManifest } from '../src/lib/production/migrations';
const denies = (p: Promise<unknown>, code: string) =>
  assert.rejects(p, (e: unknown) => (e as { code?: string }).code === code);

function claimRequest(origin?: string, body = '{}') {
  const host = new URL(
    process.env.NEXT_PUBLIC_SITE_URL || 'http://127.0.0.1:3000',
  ).host;
  return new Request(
    `${trustedRequestOrigin(host)}/api/school-registration/claim`,
    {
      method: 'POST',
      headers: {
        host,
        origin: origin || trustedRequestOrigin(host),
        'content-type': 'application/json',
      },
      body,
    },
  );
}

test('registration status is read-only; identity claim requires authenticated same-origin POST', async () => {
  const f = await registrationFixture();
  try {
    const i = await f.invite(),
      browser = await f.registration.exchange(i.token),
      appBefore = await f.application(browser),
      auditBefore = await f.db.academicAudit.count();
    const status = await f.registration.read(browser, f.student.id);
    assert.equal(status.canClaim, true);
    assert.equal(status.canSubmit, false);
    const appAfter = await f.application(browser);
    assert.equal(appAfter.userId, appBefore.userId);
    assert.equal(appAfter.claimedAt, appBefore.claimedAt);
    assert.equal(appAfter.revision, appBefore.revision);
    assert.equal(await f.db.academicAudit.count(), auditBefore);

    let actorResolutions = 0,
      limited = 0;
    await denies(
      claimSchoolRegistration(
        claimRequest('https://attacker.example'),
        f.registration,
        browser,
        async () => {
          actorResolutions++;
          return f.student.id;
        },
        { check: async () => void limited++ },
      ),
      'FORBIDDEN',
    );
    assert.equal(actorResolutions, 0);
    assert.equal(limited, 0);
    await denies(
      claimSchoolRegistration(
        claimRequest(),
        f.registration,
        browser,
        async () => null,
        { check: async () => void limited++ },
      ),
      'UNAUTHENTICATED',
    );
    assert.equal(limited, 0);

    const request = claimRequest();
    const views = await Promise.all(
      Array.from({ length: 2 }, () =>
        claimSchoolRegistration(
          request.clone(),
          f.registration,
          browser,
          async () => f.student.id,
          {
            check: async (id, policy) => {
              assert.equal(id, f.student.id);
              assert.equal(policy, 'school-registration');
              limited++;
            },
          },
        ),
      ),
    );
    assert.equal(
      views.every((v) => v.canSubmit),
      true,
    );
    const claimed = await f.application(browser);
    assert.equal(claimed.userId, f.student.id);
    assert.ok(claimed.claimedAt);
    assert.equal(
      await f.db.academicAudit.count({
        where: { action: 'SchoolRegistrationClaimed' },
      }),
      1,
    );
    assert.equal(limited, 2);
  } finally {
    await f.cleanup();
  }
});

test('pending school status is owner-scoped and never grants enrollment or LMS access', async () => {
  const f = await registrationFixture();
  try {
    const invite = await f.invite(),
      browser = await f.registration.exchange(invite.token);
    await f.verify(browser);
    await f.submit(browser, f.student.id);
    const another = await f.db.user.create({
      data: { clerkUserId: 'school_pending_status_other_student' },
    });
    assert.equal(
      await f.registration.hasPendingStudentApplication(f.student.id),
      true,
    );
    assert.equal(
      await f.registration.hasPendingStudentApplication(another.id),
      false,
    );
    assert.equal(
      await f.db.enrollment.count({ where: { userId: f.student.id } }),
      0,
    );
    assert.equal(
      await f.db.batchMembership.count({ where: { userId: f.student.id } }),
      0,
    );
    assert.equal(
      await f.db.user.findFirst({
        where: entitledStudentWhere(f.student.id, f.now()),
        select: { id: true },
      }),
      null,
    );
  } finally {
    await f.cleanup();
  }
});

test('anonymous exchange limits isolate invitations and retain a high global circuit breaker', async () => {
  const f = await registrationFixture();
  try {
    const first = await f.invite(),
      second = await f.invite(),
      limiter = new LocalMutationLimiter(),
      asyncLimiter = {
        check: async (
          id: string,
          policy: Parameters<typeof limiter.check>[1],
        ) => limiter.check(id, policy),
      };
    for (let n = 0; n < 60; n++)
      await limitSchoolExchange(first.token, f.registration, asyncLimiter);
    await denies(
      limitSchoolExchange(first.token, f.registration, asyncLimiter),
      'RATE_LIMITED',
    );
    await limitSchoolExchange(second.token, f.registration, asyncLimiter);
    for (let n = 62; n < 12000; n++)
      limiter.check('global', 'school-registration-anonymous');
    await denies(
      Promise.resolve().then(() =>
        limiter.check('global', 'school-registration-anonymous'),
      ),
      'RATE_LIMITED',
    );
    assert.equal(
      (await f.registration.exchangeScope(first.token)) !==
        (await f.registration.exchangeScope(second.token)),
      true,
    );
  } finally {
    await f.cleanup();
  }
});
test('School invitation lifecycle, minimal onboarding and manual authorization', async (t) => {
  const f = await registrationFixture(),
    { db, registrationAdmin: admin, registration: r } = f;
  try {
    const issued = await f.invite(),
      browser = await r.exchange(issued.token);
    let sponsor = '';
    await t.test(
      'digest-only secure issuance; aggregate listings never expose token/digest/applicants',
      async () => {
        const row = await db.schoolRegistrationInvitation.findFirstOrThrow();
        assert.equal(row.tokenDigest, digest('invitation', issued.token));
        assert.notEqual(row.tokenDigest, issued.token);
        const listing = JSON.stringify(await admin.view(f.course, f.batch));
        assert.ok(!listing.includes(issued.token));
        assert.ok(!listing.includes(row.tokenDigest));
        assert.ok(!listing.includes(f.student.clerkUserId));
        assert.equal((await r.read(browser)).canSignup, false);
        assert.equal(await r.exchange(issued.token, browser), browser);
        assert.equal(await db.schoolRegistrationApplication.count(), 1);
      },
    );
    await t.test(
      'invalid, expired and revoked invitations fail without details',
      async () => {
        await denies(r.exchange('invalid'), 'NOT_FOUND');
        await denies(
          new SchoolRegistration(db, () => new Date('2031-01-01')).exchange(
            issued.token,
          ),
          'NOT_FOUND',
        );
        const other = await f.invite();
        const inv = await db.schoolRegistrationInvitation.findUniqueOrThrow({
          where: { tokenDigest: digest('invitation', other.token) },
        });
        await admin.revoke(f.course, f.batch, inv.id);
        await denies(r.exchange(other.token), 'NOT_FOUND');
      },
    );
    await t.test(
      'existing account submits pending; no commercial, membership, profile or enrollment grant',
      async () => {
        const id = (
          await db.user.findUniqueOrThrow({ where: { id: f.student.id } })
        ).studentId;
        await denies(
          r.submit(browser, f.student.id, acknowledgement),
          'FORBIDDEN',
        );
        assert.equal((await f.application(browser)).claimedAt, null);
        assert.equal((await f.application(browser)).userId, null);
        await denies(
          f.submit(browser, f.student.id, {
            ...acknowledgement,
            role: 'ADMIN',
          }),
          'INVALID_INPUT',
        );
        await denies(
          f.submit(browser, f.student.id, {
            ...acknowledgement,
            acknowledged: false,
          }),
          'INVALID_INPUT',
        );
        const view = await f.submit(browser, f.student.id, acknowledgement);
        assert.equal(view.state, 'PENDING_APPROVAL');
        assert.equal(view.access, 'UNAVAILABLE');
        assert.equal(view.consent, 'REQUIRED');
        assert.equal(await db.enrollment.count(), 0);
        assert.equal(await db.batchMembership.count(), 0);
        assert.equal(await db.marketplaceEntitlement.count(), 0);
        assert.equal(await db.marketplaceDelivery.count(), 0);
        assert.equal(await db.studentProfile.count(), 0);
        assert.equal(
          (await db.user.findUniqueOrThrow({ where: { id: f.student.id } }))
            .studentId,
          id,
        );
      },
    );
    await t.test(
      'replay and another invitation do not consume another seat/application',
      async () => {
        await f.submit(browser, f.student.id, acknowledgement);
        const another = await f.invite(),
          b = await r.exchange(another.token);
        await f.submit(b, f.student.id, acknowledgement);
        assert.equal(
          await db.schoolRegistrationApplication.count({
            where: { userId: f.student.id },
          }),
          1,
        );
        const counts = await db.schoolRegistrationInvitation.aggregate({
          _sum: { usedCount: true },
        });
        assert.equal(counts._sum.usedCount, 1);
        await denies(r.read(browser, f.instructor.id), 'FORBIDDEN');
      },
    );
    await t.test(
      'sponsorship and consent are independent mandatory approval gates',
      async () => {
        let a = await f.application(browser);
        await denies(
          admin.review(f.course, f.batch, a.id, {
            action: 'APPROVE',
            revision: a.revision,
            sponsorshipId: 'missing',
          }),
          'CONFLICT',
        );
        sponsor = await f.sponsor();
        await denies(
          admin.review(f.course, f.batch, a.id, {
            action: 'APPROVE',
            revision: a.revision,
            sponsorshipId: sponsor,
          }),
          'CONFLICT',
        );
        await f.verify(browser);
        a = await f.application(browser);
        assert.equal(a.consentBoundUserId, f.student.id);
        await denies(
          admin.review(f.course, f.batch, a.id, {
            action: 'APPROVE',
            revision: a.revision,
            sponsorshipId: 'missing',
          }),
          'CONFLICT',
        );
        await admin.review(f.course, f.batch, a.id, {
          action: 'APPROVE',
          revision: a.revision,
          sponsorshipId: sponsor,
        });
        const view = await r.read(browser, f.student.id);
        assert.equal(view.state, 'APPROVED');
        assert.equal(view.access, 'ENROLLED');
        assert.equal(await db.batchMembership.count(), 1);
        assert.equal(await db.enrollment.count(), 1);
      },
    );
    await t.test(
      'existing LMS settings and explicit DISABLED remain independently authoritative',
      async () => {
        assert.equal(
          (await db.batch.findUniqueOrThrow({ where: { id: f.batch } }))
            .lmsAccessEnabled,
          false,
        );
        await db.batch.update({
          where: { id: f.batch },
          data: { lmsAccessEnabled: true },
        });
        assert.equal((await r.read(browser, f.student.id)).access, 'ACTIVE');
        await db.user.update({
          where: { id: f.student.id },
          data: { lmsAccessOverride: 'DISABLED' },
        });
        assert.equal((await r.read(browser, f.student.id)).access, 'ENROLLED');
        assert.equal(
          await db.user.findFirst({
            where: entitledStudentWhere(f.student.id, f.now()),
          }),
          null,
        );
        await db.user.update({
          where: { id: f.student.id },
          data: { lmsAccessOverride: null },
        });
      },
    );
    await t.test(
      'logged-out status never reveals approved outcome or permits new signup on a bound context',
      async () => {
        const v = await r.read(browser);
        assert.equal(v.state, 'INVITED');
        assert.equal(v.access, 'UNAVAILABLE');
        assert.equal(v.canSignup, false);
      },
    );
    await t.test(
      'pre-account consent permits signup only, then requires authenticated identity binding',
      async () => {
        const i = await f.invite(),
          b = await r.exchange(i.token);
        await f.verify(b);
        assert.equal((await r.read(b)).canSignup, true);
        const realAccountBoundary = await db.user.create({
          data: { clerkUserId: 'fixture_new_clerk_boundary' },
        });
        await f.submit(b, realAccountBoundary.id, acknowledgement);
        let a = await f.application(b);
        await denies(
          admin.review(f.course, f.batch, a.id, {
            action: 'APPROVE',
            revision: a.revision,
            sponsorshipId: sponsor,
          }),
          'CONFLICT',
        );
        await f.verify(b);
        a = await f.application(b);
        await admin.review(f.course, f.batch, a.id, {
          action: 'APPROVE',
          revision: a.revision,
          sponsorshipId: sponsor,
        });
        assert.equal(
          await db.enrollment.count({
            where: { userId: realAccountBoundary.id },
          }),
          1,
        );
      },
    );
    await t.test(
      'primary Instructor/Admin eligibility is never changed to make onboarding succeed',
      async () => {
        const i = await f.invite(),
          b = await r.exchange(i.token);
        await denies(
          f.submit(b, f.instructor.id, acknowledgement),
          'FORBIDDEN',
        );
        assert.equal(
          (await db.user.findUniqueOrThrow({ where: { id: f.instructor.id } }))
            .role,
          'INSTRUCTOR',
        );
      },
    );
    await t.test(
      'personal review and sponsor authorization require Students plus Batches; revocation applies',
      async () => {
        await db.adminAuthorization.update({
          where: { userId: f.staff.id },
          data: { permissions: ['BATCHES_MANAGE'] },
        });
        const staff = new RegistrationAdmin(db, f.staff.id, f.now);
        assert.equal((await staff.view(f.course, f.batch)).personal, false);
        assert.ok(
          (await staff.view(f.course, f.batch)).sponsors.rows.every(
            (s) => s.reference === null,
          ),
        );
        assert.match(
          (await admin.view(f.course, f.batch)).sponsors.rows[0].reference!,
          /^APPROVAL_/,
        );
        await denies(staff.applications(f.course, f.batch), 'FORBIDDEN');
        await denies(
          staff.sponsor(f.course, f.batch, {
            reference: 'TEST_ONLY',
            verified: true,
            maximum: 1,
            expiresAt: f.expiresAt,
          }),
          'FORBIDDEN',
        );
        await db.adminAuthorization.update({
          where: { userId: f.staff.id },
          data: { permissions: ['STUDENTS_MANAGE'] },
        });
        await denies(staff.view(f.course, f.batch), 'FORBIDDEN');
      },
    );
    await t.test(
      'close takes effect for existing contexts and never deletes existing academic access',
      async () => {
        await admin.revoke(f.course, f.batch, null);
        await denies(r.read(browser, f.student.id), 'NOT_FOUND');
        await denies(
          f.submit(browser, f.student.id, acknowledgement),
          'NOT_FOUND',
        );
        assert.equal(
          await db.enrollment.count({ where: { userId: f.student.id } }),
          1,
        );
        const audit = JSON.stringify(await db.academicAudit.findMany());
        assert.ok(!audit.includes(issued.token));
        assert.ok(!audit.includes(browser));
        assert.ok(!audit.includes('CONSENT_'));
      },
    );
  } finally {
    await f.cleanup();
  }
});
test('Invitation capacity and approval seats are PostgreSQL-authoritative under concurrent submissions', async () => {
  const f = await registrationFixture();
  try {
    const i = await f.invite(1),
      a = await f.registration.exchange(i.token),
      b = await f.registration.exchange(i.token),
      other = await f.db.user.create({
        data: { clerkUserId: 'capacity_second' },
      });
    const results = await Promise.allSettled([
      f.submit(a, f.student.id, acknowledgement),
      f.submit(b, other.id, acknowledgement),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(
      (
        await f.db.schoolRegistrationInvitation.findUniqueOrThrow({
          where: { tokenDigest: digest('invitation', i.token) },
        })
      ).usedCount,
      1,
    );
    assert.equal(
      await f.db.schoolRegistrationApplication.count({
        where: { state: 'PENDING_APPROVAL' },
      }),
      1,
    );
    const capacity = await f.sponsor(1),
      second = await f.invite(2),
      c = await f.registration.exchange(second.token),
      d = await f.registration.exchange(second.token),
      s1 = await f.db.user.create({ data: { clerkUserId: 'seat_one' } }),
      s2 = await f.db.user.create({ data: { clerkUserId: 'seat_two' } });
    await f.submit(c, s1.id, acknowledgement);
    await f.submit(d, s2.id, acknowledgement);
    await f.verify(c);
    await f.verify(d);
    const apps = await Promise.all([f.application(c), f.application(d)]);
    const approved = await Promise.allSettled(
      apps.map((x) =>
        f.registrationAdmin.review(f.course, f.batch, x.id, {
          action: 'APPROVE',
          revision: x.revision,
          sponsorshipId: capacity,
        }),
      ),
    );
    assert.equal(approved.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(await f.db.enrollment.count(), 1);
    assert.equal(await f.db.batchMembership.count(), 1);
  } finally {
    await f.cleanup();
  }
});
test('School consent, sponsorship revocation, exact scope and existing histories fail closed', async () => {
  const f = await registrationFixture();
  try {
    const i = await f.invite(),
      b = await f.registration.exchange(i.token);
    await f.submit(b, f.student.id, acknowledgement);
    await f.verify(b);
    const a = await f.application(b),
      s = await f.sponsor();
    await denies(
      f.registrationAdmin.review(f.other, f.batch, a.id, {
        action: 'APPROVE',
        revision: a.revision,
        sponsorshipId: s,
      }),
      'NOT_FOUND',
    );
    const rawSponsor =
      await f.db.schoolSponsorshipAuthorization.findUniqueOrThrow({
        where: { id: s },
      });
    await f.registrationAdmin.revokeSponsor(f.course, f.batch, s, {
      revision: rawSponsor.revision,
    });
    await denies(
      f.registrationAdmin.review(f.course, f.batch, a.id, {
        action: 'APPROVE',
        revision: a.revision,
        sponsorshipId: s,
      }),
      'CONFLICT',
    );
    const valid = await f.sponsor();
    await f.db.user.update({
      where: { id: f.student.id },
      data: { lmsAccessOverride: 'DISABLED' },
    });
    await denies(
      f.registrationAdmin.review(f.course, f.batch, a.id, {
        action: 'APPROVE',
        revision: a.revision,
        sponsorshipId: valid,
      }),
      'CONFLICT',
    );
    await f.db.user.update({
      where: { id: f.student.id },
      data: { lmsAccessOverride: null },
    });
    const enrollment = await f.db.enrollment.create({
      data: {
        userId: f.student.id,
        courseId: f.course,
        status: 'COMPLETED',
        completedAt: new Date('2029-01-01'),
      },
    });
    const membership = await f.db.batchMembership.create({
      data: {
        userId: f.student.id,
        batchId: f.batch,
        status: 'INACTIVE',
        leftAt: new Date('2029-01-01'),
      },
    });
    await denies(
      f.registrationAdmin.review(f.course, f.batch, a.id, {
        action: 'APPROVE',
        revision: a.revision,
        sponsorshipId: valid,
      }),
      'CONFLICT',
    );
    assert.deepEqual(
      await f.db.enrollment.findUniqueOrThrow({ where: { id: enrollment.id } }),
      enrollment,
    );
    assert.deepEqual(
      await f.db.batchMembership.findUniqueOrThrow({
        where: { id: membership.id },
      }),
      membership,
    );
    await f.db.batchMembership.update({
      where: { id: membership.id },
      data: { status: 'ACTIVE', leftAt: null },
    });
    await f.registrationAdmin.review(f.course, f.batch, a.id, {
      action: 'APPROVE',
      revision: a.revision,
      sponsorshipId: valid,
    });
    assert.deepEqual(
      await f.db.enrollment.findUniqueOrThrow({ where: { id: enrollment.id } }),
      enrollment,
    );
    assert.equal((await f.application(b)).enrollmentProvenance, 'REUSED');
  } finally {
    await f.cleanup();
  }
});
test('Safe token/redirect/log boundaries and manual policy never infer parental consent', () => {
  const value = 'A'.repeat(43);
  assert.equal(digest('invitation', value).length, 64);
  assert.notEqual(digest('browser', value), digest('invitation', value));
  assert.equal(
    dashboardDestination('/school-registration'),
    '/school-registration',
  );
  assert.equal(
    dashboardDestination('/school-registration#invite=' + value),
    '/dashboard',
  );
  assert.equal(
    dashboardDestination('//evil.example/school-registration'),
    '/dashboard',
  );
  assert.equal(
    safeRoute('/api/school-registration/status?token=' + value),
    '/api/school-registration/*',
  );
  assert.ok(
    !JSON.stringify(
      logRecord('info', 'request', { route: '/school-invite#invite=' + value }),
    ).includes(value),
  );
});
test('Populated 27-migration baseline upgrades to the current manifest without losing Batch/Student/Enrollment', async () => {
  const f = await isolatedDatabase(
    undefined,
    '20261203160000_guided_school_batches',
  );
  try {
    const student = await f.db.user.create({
        data: { clerkUserId: 'prior_school_upgrade' },
      }),
      course = await f.db.course.create({
        data: {
          title: 'Prior',
          description: 'Prior',
          thumbnailPath: '/x',
          thumbnailAlt: 'x',
          publicPath: '/x',
        },
      }),
      enrollment = await f.db.enrollment.create({
        data: { userId: student.id, courseId: course.id },
      }),
      batchId = 'prior_school_upgrade_batch';
    assert.equal(
      await f.db.course.count({ where: { id: course.id } }),
      1,
      'historical Course fixture must exist in the isolated baseline schema',
    );
    // Seed through the 27-migration schema. The current generated Prisma
    // client includes Admin 2.0 Batch.description, which does not exist yet
    // at this intentionally historical migration checkpoint.
    const schema = f.schema;
    assert.match(schema, /^d4_[a-f0-9]{24}$/);
    assert.equal(
      await f.db.$executeRawUnsafe(
        `INSERT INTO "${schema}"."Batch" ("id", "code", "name", "courseId", "schoolName", "timezone", "managementRevision", "updatedAt")
         VALUES ($1, 'PRIOR-SCHOOL', 'Prior', $2, 'Prior School', 'Asia/Kolkata', NULL, CURRENT_TIMESTAMP)`,
        batchId,
        course.id,
      ),
      1,
    );
    const batchBefore = await f.db.$queryRawUnsafe<
      {
        id: string;
        code: string;
        name: string;
        courseId: string | null;
        schoolName: string | null;
        timezone: string | null;
      }[]
    >(
      `SELECT "id", "code", "name", "courseId", "schoolName", "timezone" FROM "${schema}"."Batch" WHERE "id" = $1`,
      batchId,
    );
    execFileSync(
      process.execPath,
      ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
      { env: { ...process.env, DATABASE_URL: f.url }, stdio: 'pipe' },
    );
    assert.deepEqual(
      await f.db.user.findUniqueOrThrow({ where: { id: student.id } }),
      student,
    );
    assert.deepEqual(
      await f.db.enrollment.findUniqueOrThrow({ where: { id: enrollment.id } }),
      enrollment,
    );
    assert.deepEqual(
      await f.db.$queryRawUnsafe<
        {
          id: string;
          code: string;
          name: string;
          courseId: string | null;
          schoolName: string | null;
          timezone: string | null;
        }[]
      >(
        `SELECT "id", "code", "name", "courseId", "schoolName", "timezone" FROM "${schema}"."Batch" WHERE "id" = $1`,
        batchId,
      ),
      batchBefore,
    );
    assert.equal(await f.db.schoolRegistrationInvitation.count(), 0);
    const m = migrationManifest.find(
      (entry) => entry.name === '20261203190000_school_registration',
    );
    assert.ok(m, 'school-registration migration must remain in the manifest');
    assert.equal(m.name, '20261203190000_school_registration');
    const sql = readFileSync(
      `prisma/migrations/${m.name}/migration.sql`,
      'utf8',
    );
    assert.ok(!/^\s*(DROP|DELETE|UPDATE|TRUNCATE)\s/im.test(sql));
    assert.equal(createHash('sha256').update(sql).digest('hex'), m.checksum);
    const applied = await f.db.$queryRawUnsafe<{ migration_name: string }[]>(
      `SELECT migration_name FROM "${schema}"."_prisma_migrations"
      WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
       ORDER BY migration_name`,
    );
    assert.deepEqual(
      applied.map(({ migration_name }) => migration_name),
      migrationManifest.map(({ name }) => name).sort(),
    );
    const diff = execFileSync(
      process.execPath,
      [
        'node_modules/prisma/build/index.js',
        'migrate',
        'diff',
        '--from-config-datasource',
        '--to-schema',
        'prisma/schema.prisma',
      ],
      { env: { ...process.env, DATABASE_URL: f.url }, stdio: 'pipe' },
    ).toString();
    assert.match(diff, /No difference/);
  } finally {
    await f.cleanup();
  }
});

test('School-approved independent Enrollment provenance survives commercial refund without changing Marketplace authority', async () => {
  const f = await registrationFixture();
  try {
    const p = await m5Purchase(f.db, {
      userId: f.student.id,
      courseId: f.course,
      lms: true,
    });
    await new MarketplaceDeliveryService(f.db).run(
      p.delivery.publicRef,
      p.authority,
    );
    const enrollment = await f.db.enrollment.findUniqueOrThrow({
      where: { userId_courseId: { userId: f.student.id, courseId: f.course } },
    });
    const i = await f.invite(),
      browser = await f.registration.exchange(i.token);
    await f.submit(browser, f.student.id, acknowledgement);
    await f.verify(browser);
    const a = await f.application(browser),
      s = await f.sponsor();
    const counts = {
      entitlements: await f.db.marketplaceEntitlement.count(),
      deliveries: await f.db.marketplaceDelivery.count(),
      orders: await f.db.marketplaceOrder.count(),
    };
    await f.registrationAdmin.review(f.course, f.batch, a.id, {
      action: 'APPROVE',
      revision: a.revision,
      sponsorshipId: s,
    });
    assert.deepEqual(
      {
        entitlements: await f.db.marketplaceEntitlement.count(),
        deliveries: await f.db.marketplaceDelivery.count(),
        orders: await f.db.marketplaceOrder.count(),
      },
      counts,
    );
    assert.equal((await f.application(browser)).enrollmentId, enrollment.id);
    assert.equal((await f.application(browser)).enrollmentProvenance, 'REUSED');
    p.provider.payment(p.providerOrder, {
      status: 'refunded',
      amount_refunded: p.intent.quote.priceMinor,
    });
    await p.payments.reconcile(p.order.ref, f.student.id);
    assert.ok(
      await f.db.enrollment.findFirst({
        where: { id: enrollment.id, ...enrollmentAccessWhere() },
      }),
    );
    const maker = await f.db.marketplaceDelivery.findFirstOrThrow({
      where: { createdEnrollmentId: enrollment.id },
    });
    assert.equal(maker.createdEnrollmentId, enrollment.id);
    assert.notEqual(maker.status, 'ACTIVE');
    await f.db.batch.update({
      where: { id: f.batch },
      data: { lmsAccessEnabled: true },
    });
    assert.equal(
      (await f.registration.read(browser, f.student.id)).access,
      'ACTIVE',
    );
    // Authorized canonical Enrollment deletion clears the new reference, retaining the decision history.
    // Commercial delivery history deliberately prevents deletion here; no cleanup changes its provenance.
    assert.equal(
      await f.db.enrollment.count({ where: { id: enrollment.id } }),
      1,
    );
  } finally {
    await f.cleanup();
  }
});
test('A revoke committed while approval waits cannot be bypassed through an old serializable snapshot', async () => {
  const f = await registrationFixture();
  try {
    const i = await f.invite(),
      browser = await f.registration.exchange(i.token);
    await f.submit(browser, f.student.id, acknowledgement);
    await f.verify(browser);
    const a = await f.application(browser),
      s = await f.sponsor();
    let ready!: () => void, release!: () => void;
    const locked = new Promise<void>((r) => (ready = r)),
      go = new Promise<void>((r) => (release = r));
    const blocker = f.db.$transaction(
      async (tx) => {
        await lockBatch(tx, f.batch);
        ready();
        await go;
        await tx.schoolRegistrationInvitation.update({
          where: { id: a.invitationId },
          data: { revokedAt: f.now() },
        });
      },
      { timeout: 10000 },
    );
    await locked;
    const attempt = Promise.allSettled([
      f.registrationAdmin.review(f.course, f.batch, a.id, {
        action: 'APPROVE',
        revision: a.revision,
        sponsorshipId: s,
      }),
    ]);
    let waiting = false;
    const key = `batch-schedule:${f.batch}`;
    try {
      for (let n = 0; n < 100; n++) {
        const rows = await f.db.$queryRaw<
          { count: number }[]
        >`SELECT COUNT(*)::int AS count FROM pg_locks WHERE locktype='advisory' AND NOT granted AND classid::bigint=((hashtextextended(${key},0)>>32)&4294967295) AND objid::bigint=(hashtextextended(${key},0)&4294967295)`;
        if (rows[0].count) {
          waiting = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 10));
      }
    } finally {
      release();
    }
    await blocker;
    const [result] = await attempt;
    assert.equal(waiting, true);
    assert.equal(result.status, 'rejected');
    if (result.status === 'rejected')
      assert.equal(result.reason.code, 'NOT_FOUND');
    assert.equal(await f.db.enrollment.count(), 0);
    assert.equal(await f.db.batchMembership.count(), 0);
  } finally {
    await f.cleanup();
  }
});
test('Rejection, stale review, row invariants, scoped roster and paginated listings retain privacy', async () => {
  const f = await registrationFixture();
  try {
    const i = await f.invite(),
      browser = await f.registration.exchange(i.token);
    await f.submit(browser, f.student.id, acknowledgement);
    const a = await f.application(browser);
    await assert.rejects(
      f.db.schoolRegistrationApplication.update({
        where: { id: a.id },
        data: {
          state: 'APPROVED',
          reviewerId: f.admin.id,
          reviewedAt: f.now(),
        },
      }),
    );
    await assert.rejects(
      f.db.schoolRegistrationInvitation.update({
        where: { id: a.invitationId },
        data: { usedCount: 99999 },
      }),
    );
    await f.registrationAdmin.review(f.course, f.batch, a.id, {
      action: 'REJECT',
      revision: a.revision,
    });
    assert.equal(
      (await f.registration.read(browser, f.student.id)).state,
      'REJECTED',
    );
    await denies(
      f.registrationAdmin.review(f.course, f.batch, a.id, {
        action: 'REJECT',
        revision: a.revision,
      }),
      'CONFLICT',
    );
    assert.equal(await f.db.enrollment.count(), 0);
    for (let n = 0; n < 21; n++) await f.invite();
    const page = await f.registrationAdmin.view(f.course, f.batch, {
      page: '2',
    });
    assert.equal(page.total, 22);
    assert.equal(page.invitations.length, 2);
    await denies(f.registrationAdmin.view(f.other, f.batch), 'NOT_FOUND');
    const other = await f.db.user.create({
      data: { clerkUserId: 'privacy_other_student' },
    });
    await denies(f.registration.read(browser, other.id), 'FORBIDDEN');
    assert.equal(
      (
        await f.registrationAdmin.applications(f.course, f.batch, {
          state: 'REJECTED',
        })
      ).total,
      1,
    );
  } finally {
    await f.cleanup();
  }
});

test('Consent context is claimed once without grants; a shared browser cannot reassign identity', async () => {
  const f = await registrationFixture();
  try {
    const i = await f.invite(1),
      browser = await f.registration.exchange(i.token);
    await f.verify(browser);
    assert.equal((await f.registration.read(browser)).canSignup, true);
    await f.registration.claim(browser, f.student.id);
    await f.registration.claim(browser, f.student.id);
    const a = await f.application(browser);
    assert.equal(a.userId, f.student.id);
    assert.ok(a.claimedAt);
    assert.equal((await f.registration.read(browser)).canSignup, false);
    assert.equal(await f.db.enrollment.count(), 0);
    const other = await f.db.user.create({
      data: { clerkUserId: 'shared_browser_student' },
    });
    await denies(f.registration.claim(browser, other.id), 'FORBIDDEN');
    await f.submit(browser, f.student.id, acknowledgement);
    const same = await f.registration.exchange(i.token, browser, f.student.id);
    assert.equal(same, browser);
    const reopened = await f.registration.exchange(
      i.token,
      undefined,
      f.student.id,
    );
    assert.equal(
      (await f.registration.read(reopened, f.student.id)).state,
      'PENDING_APPROVAL',
    );
    await denies(
      f.registration.exchange(i.token, undefined, other.id),
      'NOT_FOUND',
    );
  } finally {
    await f.cleanup();
  }
});
test('Explicit renewal under a new valid invitation keeps one pending application and invalidates consent binding', async () => {
  const f = await registrationFixture();
  try {
    const i = await f.invite(),
      browser = await f.registration.exchange(i.token);
    await f.submit(browser, f.student.id, acknowledgement);
    await f.verify(browser);
    const original = await f.application(browser);
    await f.registrationAdmin.revoke(f.course, f.batch, original.invitationId);
    const newer = await f.invite(1),
      newBrowser = await f.registration.exchange(newer.token);
    await f.registration.claim(newBrowser, f.student.id);
    assert.equal(
      (await f.registration.read(newBrowser, f.student.id)).canSubmit,
      true,
    );
    await f.submit(newBrowser, f.student.id, acknowledgement);
    const same = await f.db.schoolRegistrationApplication.findUniqueOrThrow({
      where: { id: original.id },
    });
    assert.equal(same.userId, f.student.id);
    assert.notEqual(same.invitationId, original.invitationId);
    assert.equal(same.consentBoundUserId, null);
    assert.equal(
      await f.db.schoolRegistrationApplication.count({
        where: { userId: f.student.id },
      }),
      1,
    );
    assert.equal(await f.db.enrollment.count(), 0);
    const s = await f.sponsor();
    await denies(
      f.registrationAdmin.review(f.course, f.batch, same.id, {
        action: 'APPROVE',
        revision: same.revision,
        sponsorshipId: s,
      }),
      'CONFLICT',
    );
  } finally {
    await f.cleanup();
  }
});

test('Approved school admission reaches canonical LMS at the current clock without rewriting identity', async () => {
  const f = await registrationFixture();
  try {
    const admin = new RegistrationAdmin(f.db, f.admin.id),
      student = new SchoolRegistration(f.db),
      expiry = new Date(Date.now() + 7 * 86400000).toISOString(),
      before = await f.db.user.findUniqueOrThrow({
        where: { id: f.student.id },
      });
    const i = await admin.issue(f.course, f.batch, {
        expiresAt: expiry,
        maximum: 1,
        sponsorshipId: null,
      }),
      browser = await student.exchange(i.token);
    await student.claim(browser, f.student.id);
    await student.submit(browser, f.student.id, acknowledgement);
    let a = await f.application(browser);
    await admin.review(f.course, f.batch, a.id, {
      action: 'VERIFY_CONSENT',
      revision: a.revision,
      reference: 'CURRENT_CONSENT_CASE',
      kind: 'GUARDIAN',
      verified: true,
    });
    a = await f.application(browser);
    const sponsor = adminId(
      'school-sponsor',
      await admin.sponsor(f.course, f.batch, {
        expiresAt: expiry,
        maximum: 1,
        reference: 'CURRENT_SPONSOR_CASE',
        verified: true,
      }),
    );
    await admin.review(f.course, f.batch, a.id, {
      action: 'APPROVE',
      revision: a.revision,
      sponsorshipId: sponsor,
    });
    await new AdminOperations(f.db, f.admin.id).batchAccess(f.batch, true);
    await f.db.course.update({
      where: { id: f.other },
      data: { published: true },
    });
    const lms = new LearningRepository(f.db, {
      id: f.student.id,
      role: 'STUDENT',
    });
    assert.ok(await lms.course(f.course));
    await denies(lms.course(f.other), 'NOT_FOUND');
    assert.equal((await student.read(browser, f.student.id)).access, 'ACTIVE');
    assert.deepEqual(
      await f.db.user.findUniqueOrThrow({ where: { id: f.student.id } }),
      before,
    );
    assert.equal(await f.db.marketplaceEntitlement.count(), 0);
    assert.equal(await f.db.studentProfile.count(), 0);
  } finally {
    await f.cleanup();
  }
});

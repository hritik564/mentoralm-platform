import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { isolatedDatabase } from './helpers/d4-database';
import { legacyAdminPermissions } from '../src/lib/admin/permissions';
import {
  AdminBatchEnrollment,
  normalizedEmailDigest,
} from '../src/lib/admin/batch-enrollment';
import { adminHandle, adminId } from '../src/lib/admin/handles';
import { entitledStudentWhere } from '../src/lib/lms/entitlement';
import { enrollmentAccessWhere } from '../src/lib/lms/enrollment-access';
import type { Directory } from '../src/lib/admin/directory';

const deny = (promise: Promise<unknown>, code: string) =>
  assert.rejects(
    promise,
    (error: unknown) => (error as { code?: string }).code === code,
  );

async function setup() {
  const f = await isolatedDatabase();
  try {
    const admin = await f.db.user.create({
      data: { clerkUserId: `admin_${Date.now()}_${Math.random()}` },
    });
    await f.db.userRoleAssignment.create({
      data: { userId: admin.id, role: 'ADMIN' },
    });
    await f.db.adminAuthorization.create({
      data: { userId: admin.id, permissions: legacyAdminPermissions },
    });
    const course = await f.db.course.create({
      data: {
        title: 'Enrollment test course',
        description: 'Synthetic',
        thumbnailPath: '/images/campus.webp',
        thumbnailAlt: 'Campus',
        publicPath: '/#programs',
        published: true,
      },
    });
    const batch = await f.db.batch.create({
      data: {
        code: `ML-${randomBytes(9).toString('hex').toUpperCase()}`,
        name: 'Enrollment Batch A',
        schoolName: 'Synthetic Learning School',
        courseId: course.id,
        status: 'ACTIVE',
        lmsAccessEnabled: true,
      },
    });
    const identities = new Map<
      string,
      { clerkUserId: string; email: string; verified: boolean; active: boolean }
    >();
    const directory: Directory = {
      search: async () => [],
      lookup: async (ids) =>
        new Map(
          ids.map((id) => [
            id,
            {
              name: 'Synthetic Student',
              email: `${id}@example.test`,
              emailVerified: true,
              phone: null,
              status: 'Active' as const,
            },
          ]),
        ),
      matchVerifiedEmails: async (emails) =>
        new Map(
          emails.flatMap((email) =>
            identities.has(email)
              ? [[email, identities.get(email)!] as const]
              : [],
          ),
        ),
    };
    const service = (actorId = admin.id) =>
      new AdminBatchEnrollment(
        f.db,
        actorId,
        directory,
        () => new Date('2027-01-01T12:00:00.000Z'),
      );
    return { ...f, admin, course, batch, identities, directory, service };
  } catch (error) {
    await f.cleanup();
    throw error;
  }
}

test('Admin Batch enrollment validates existing users, is idempotent, capacity-aware and preserves Marketplace gates', async () => {
  const f = await setup();
  try {
    const student = await f.db.user.create({
      data: { clerkUserId: 'enrollment_existing_student' },
    });
    const batchRef = adminHandle('batch', f.batch.id),
      studentRef = adminHandle('student', student.id);
    assert.equal(
      (await f.service().addExisting(batchRef, [studentRef])).enrolled,
      1,
    );
    assert.equal(
      (await f.service().addExisting(batchRef, [studentRef])).results[0]
        ?.membership,
      'REUSED',
    );
    assert.equal(
      await f.db.enrollment.count({
        where: { userId: student.id, courseId: f.course.id },
      }),
      1,
    );
    assert.equal(
      await f.db.batchMembership.count({
        where: { userId: student.id, batchId: f.batch.id },
      }),
      1,
    );

    const disabled = await f.db.user.create({
      data: {
        clerkUserId: 'enrollment_disabled_student',
        lmsAccessOverride: 'DISABLED',
      },
    });
    await deny(
      f.service().addExisting(batchRef, [adminHandle('student', disabled.id)]),
      'NOT_FOUND',
    );
    assert.equal(
      await f.db.batchMembership.count({ where: { userId: disabled.id } }),
      0,
    );

    await f.db.batch.update({
      where: { id: f.batch.id },
      data: { seatLimit: 1 },
    });
    const next = await f.db.user.create({
      data: { clerkUserId: 'enrollment_capacity_student' },
    });
    await deny(
      f.service().addExisting(batchRef, [adminHandle('student', next.id)]),
      'CONFLICT',
    );
    assert.equal(
      await f.db.batchMembership.count({ where: { userId: next.id } }),
      0,
    );

    await f.db.batch.update({
      where: { id: f.batch.id },
      data: { seatLimit: null },
    });
    await f.db.marketplaceOffering.create({
      data: {
        slug: `enrollment-test-${Date.now()}`,
        title: 'Commercial course',
        shortDescription: 'Synthetic',
        category: 'education',
        durationLabel: '1 week',
        lmsEnabled: true,
        courseId: f.course.id,
      },
    });
    const marketplaceStudent = await f.db.user.create({
      data: { clerkUserId: 'enrollment_marketplace_student' },
    });
    await deny(
      f
        .service()
        .addExisting(batchRef, [adminHandle('student', marketplaceStudent.id)]),
      'CONFLICT',
    );
    assert.equal(
      await f.db.enrollment.count({
        where: { userId: marketplaceStudent.id, courseId: f.course.id },
      }),
      0,
    );
  } finally {
    await f.cleanup();
  }
});

test('CSV import stores only keyed email digests and leaves unverified identities pending', async () => {
  const f = await setup();
  try {
    await f.service().authorizeSchoolBatch(adminHandle('batch', f.batch.id), {
      representativeName: 'Synthetic School Contact',
      representativeRole: 'Program Coordinator',
      externalReference: `AUTH-${randomBytes(8).toString('hex')}`,
      policyVersion: 'synthetic-school-policy-test-v1',
      expiresAt: '2027-02-01T00:00:00.000Z',
      representativeVerified: true,
      guardianRecordsConfirmed: true,
    });
    const verified = await f.db.user.create({
      data: { clerkUserId: 'csv_verified_student' },
    });
    f.identities.set('verified@example.test', {
      clerkUserId: verified.clerkUserId,
      email: 'verified@example.test',
      verified: true,
      active: true,
    });
    f.identities.set('unverified@example.test', {
      clerkUserId: 'clerk_unverified',
      email: 'unverified@example.test',
      verified: false,
      active: true,
    });
    const csv = 'email\nverified@example.test\nunverified@example.test\n';
    const rows = await f
      .service()
      .previewCsv(adminHandle('batch', f.batch.id), csv);
    assert.deepEqual(
      rows.map((row) => row.disposition),
      ['EXISTING_VERIFIED_STUDENT', 'PENDING_CLAIM'],
    );
    const result = await f
      .service()
      .confirmCsv(adminHandle('batch', f.batch.id), csv);
    assert.equal(result.enrolled, 1);
    assert.equal(result.pending, 1);
    const entries = await f.db.batchRosterEntry.findMany({
      where: { batchId: f.batch.id },
    });
    assert.equal(entries.length, 2);
    assert.ok(
      entries.every((entry) => /^[a-f0-9]{64}$/.test(entry.emailDigest)),
    );
    assert.ok(
      entries.every(
        (entry) => !JSON.stringify(entry).includes('@example.test'),
      ),
    );
    assert.equal(
      entries.find((entry) => entry.status === 'PENDING_CLAIM')?.userId,
      null,
    );
    assert.equal(
      await f.db.user.count({ where: { clerkUserId: 'clerk_unverified' } }),
      0,
    );
    assert.equal(
      normalizedEmailDigest(' VERIFIED@example.test '),
      normalizedEmailDigest('verified@example.test'),
    );
    await f.service().confirmCsv(adminHandle('batch', f.batch.id), csv);
    assert.equal(
      await f.db.batchRosterEntry.count({ where: { batchId: f.batch.id } }),
      2,
    );
  } finally {
    await f.cleanup();
  }
});

test('School-managed Batch registration requires verified authorization and exact roster eligibility before provisioning', async () => {
  const f = await setup();
  try {
    const service = f.service();
    const batchRef = adminHandle('batch', f.batch.id);
    await deny(
      service.createLink(batchRef, 'ROSTER_MATCH', '2026-12-31T12:00:00.000Z'),
      'INVALID_INPUT',
    );
    await deny(
      service.createLink(batchRef, 'ROSTER_MATCH', '2027-01-02T12:00:00.000Z'),
      'CONFLICT',
    );
    await deny(
      service.createLink(
        batchRef,
        'ENROLLMENT_CODE',
        '2027-01-02T12:00:00.000Z',
      ),
      'CONFLICT',
    );
    const authorization = await service.authorizeSchoolBatch(batchRef, {
      representativeName: 'Synthetic School Contact',
      representativeRole: 'Program Coordinator',
      externalReference: `AUTH-${randomBytes(8).toString('hex')}`,
      policyVersion: 'synthetic-school-policy-test-v1',
      expiresAt: '2027-02-01T00:00:00.000Z',
      representativeVerified: true,
      guardianRecordsConfirmed: true,
    });
    await deny(
      service.authorizeSchoolBatch(batchRef, {
        representativeName: 'Synthetic School Contact',
        representativeRole: 'Program Coordinator',
        externalReference: `AUTH-${randomBytes(8).toString('hex')}`,
        policyVersion: 'synthetic-school-policy-test-v1',
        expiresAt: '2027-02-01T00:00:00.000Z',
        representativeVerified: false,
        guardianRecordsConfirmed: true,
      }),
      'INVALID_INPUT',
    );
    await service.confirmCsv(batchRef, 'email\nstudent@example.test\n');
    const link = await service.createLink(
      batchRef,
      'ROSTER_MATCH',
      '2027-01-02T12:00:00.000Z',
    );
    const token = link.path.split('/').pop()!;
    await deny(
      service.claim(token, {
        clerkUserId: 'clerk_unverified',
        email: 'student@example.test',
        emailVerified: false,
      }),
      'FORBIDDEN',
    );
    assert.equal(
      await f.db.user.count({ where: { clerkUserId: 'clerk_unverified' } }),
      0,
    );
    await deny(
      service.claim(token, {
        clerkUserId: 'clerk_wrong_roster',
        email: 'wrong@example.test',
        emailVerified: true,
      }),
      'NOT_FOUND',
    );
    assert.equal(
      await f.db.user.count({ where: { clerkUserId: 'clerk_wrong_roster' } }),
      0,
    );
    const claimed = await service.claim(token, {
      clerkUserId: 'clerk_valid_roster',
      email: 'student@example.test',
      emailVerified: true,
    });
    assert.deepEqual(claimed, { enrolled: true, reused: false });
    const user = await f.db.user.findUniqueOrThrow({
      where: { clerkUserId: 'clerk_valid_roster' },
    });
    assert.equal(user.role, 'STUDENT');
    assert.match(user.studentId || '', /^ST-/);
    assert.ok(
      await f.db.user.findFirst({
        where: entitledStudentWhere(user.id, new Date('2027-01-01T12:00:00Z')),
      }),
      'active Batch membership grants the independent LMS entitlement path',
    );
    assert.ok(
      await f.db.enrollment.findFirst({
        where: {
          userId: user.id,
          courseId: f.course.id,
          ...enrollmentAccessWhere(),
        },
      }),
      'the exact assigned Course enrollment is authorized',
    );
    assert.equal(
      await f.db.enrollment.count({ where: { userId: user.id } }),
      1,
    );
    assert.deepEqual(
      await service.claim(token, {
        clerkUserId: 'clerk_valid_roster',
        email: 'student@example.test',
        emailVerified: true,
      }),
      { enrolled: true, reused: true },
    );
    assert.equal(
      await f.db.batchMembership.count({
        where: { batchId: f.batch.id, userId: user.id },
      }),
      1,
    );
    const otherBatch = await f.db.batch.create({
      data: {
        code: `ML-${randomBytes(9).toString('hex').toUpperCase()}`,
        name: 'Enrollment Batch B',
        courseId: f.course.id,
        status: 'ACTIVE',
        lmsAccessEnabled: true,
      },
    });
    assert.equal(
      await f.db.batchMembership.count({
        where: { batchId: otherBatch.id, userId: user.id },
      }),
      0,
    );

    // A roster scoped to another Batch cannot be substituted into this token.
    await f.db.batch.update({
      where: { id: otherBatch.id },
      data: { schoolName: 'Other Synthetic School' },
    });
    const otherBatchRef = adminHandle('batch', otherBatch.id);
    await service.authorizeSchoolBatch(otherBatchRef, {
      representativeName: 'Other School Contact',
      representativeRole: 'Coordinator',
      externalReference: `AUTH-${randomBytes(8).toString('hex')}`,
      policyVersion: 'synthetic-school-policy-test-v1',
      expiresAt: '2027-02-01T00:00:00.000Z',
      representativeVerified: true,
      guardianRecordsConfirmed: true,
    });
    await service.confirmCsv(
      otherBatchRef,
      'email\nother-batch@example.test\n',
    );
    const otherBatchLink = await service.createLink(
      otherBatchRef,
      'ROSTER_MATCH',
      '2027-01-02T12:00:00.000Z',
    );
    await deny(
      service.claim(otherBatchLink.path.split('/').pop()!, {
        clerkUserId: 'clerk_cross_batch',
        email: 'student@example.test',
        emailVerified: true,
      }),
      'NOT_FOUND',
    );
    assert.equal(
      await f.db.user.count({ where: { clerkUserId: 'clerk_cross_batch' } }),
      0,
    );

    // Existing disabled identities remain denied and are not rewritten.
    await service.confirmCsv(batchRef, 'email\ndisabled@example.test\n');
    const disabled = await f.db.user.create({
      data: {
        clerkUserId: 'clerk_disabled_roster',
        lmsAccessOverride: 'DISABLED',
      },
    });
    f.identities.set('disabled@example.test', {
      clerkUserId: disabled.clerkUserId,
      email: 'disabled@example.test',
      verified: true,
      active: true,
    });
    await service.confirmCsv(batchRef, 'email\ndisabled@example.test\n');
    const disabledLink = await service.createLink(
      batchRef,
      'ROSTER_MATCH',
      '2027-01-02T12:00:00.000Z',
    );
    await deny(
      service.claim(disabledLink.path.split('/').pop()!, {
        clerkUserId: disabled.clerkUserId,
        email: 'disabled@example.test',
        emailVerified: true,
      }),
      'FORBIDDEN',
    );
    assert.equal(
      (await f.db.user.findUniqueOrThrow({ where: { id: disabled.id } }))
        .lmsAccessOverride,
      'DISABLED',
    );
    assert.equal(
      await f.db.batchMembership.count({ where: { userId: disabled.id } }),
      0,
    );

    // Link expiry is enforced at claim time, not merely at link creation.
    await service.confirmCsv(batchRef, 'email\nexpired-link@example.test\n');
    const shortLink = await service.createLink(
      batchRef,
      'ROSTER_MATCH',
      '2027-01-02T12:00:00.000Z',
    );
    const afterExpiry = new AdminBatchEnrollment(
      f.db,
      f.admin.id,
      f.directory,
      () => new Date('2027-01-03T12:00:00.000Z'),
    );
    await deny(
      afterExpiry.claim(shortLink.path.split('/').pop()!, {
        clerkUserId: 'clerk_expired_link',
        email: 'expired-link@example.test',
        emailVerified: true,
      }),
      'NOT_FOUND',
    );
    assert.equal(
      await f.db.user.count({ where: { clerkUserId: 'clerk_expired_link' } }),
      0,
    );

    await service.confirmCsv(batchRef, 'email\nroster@example.test\n');
    const revoked = await service.createLink(
      batchRef,
      'ROSTER_MATCH',
      '2027-01-02T12:00:00.000Z',
    );
    const revokedToken = revoked.path.split('/').pop()!;
    await service.revokeLink(batchRef);
    await deny(
      service.claim(revokedToken, {
        clerkUserId: 'clerk_revoked_link',
        email: 'revoked@example.test',
        emailVerified: true,
      }),
      'NOT_FOUND',
    );
    assert.equal(
      await f.db.user.count({ where: { clerkUserId: 'clerk_revoked_link' } }),
      0,
    );

    assert.equal(authorization.ref.length > 35, true);
    const revokedAuthorization = await service.authorizeSchoolBatch(batchRef, {
      representativeName: 'Replacement Contact',
      representativeRole: 'School Principal',
      externalReference: `AUTH-${randomBytes(8).toString('hex')}`,
      policyVersion: 'synthetic-school-policy-test-v1',
      expiresAt: '2027-02-01T00:00:00.000Z',
      representativeVerified: true,
      guardianRecordsConfirmed: true,
    });
    assert.ok(revokedAuthorization.ref);
    await service.confirmCsv(batchRef, 'email\nrevoked-auth@example.test\n');
    const authorizationLink = await service.createLink(
      batchRef,
      'ROSTER_MATCH',
      '2027-01-02T12:00:00.000Z',
    );
    const authorizationToken = authorizationLink.path.split('/').pop()!;
    await service.revokeSchoolBatchAuthorization(
      batchRef,
      adminId('school-admission', revokedAuthorization.ref),
      revokedAuthorization.revision,
    );
    await deny(
      service.claim(authorizationToken, {
        clerkUserId: 'clerk_revoked_school_auth',
        email: 'revoked-auth@example.test',
        emailVerified: true,
      }),
      'NOT_FOUND',
    );
    assert.equal(
      await f.db.user.count({
        where: { clerkUserId: 'clerk_revoked_school_auth' },
      }),
      0,
    );
    assert.equal(
      await f.db.user.count({ where: { clerkUserId: 'clerk_valid_roster' } }),
      1,
    );
  } finally {
    await f.cleanup();
  }
});

test('Existing verified roster students reuse their identity; concurrent claims respect Batch capacity', async () => {
  const f = await setup();
  try {
    const batchRef = adminHandle('batch', f.batch.id);
    const service = f.service();
    await service.authorizeSchoolBatch(batchRef, {
      representativeName: 'Synthetic School Contact',
      representativeRole: 'Program Coordinator',
      externalReference: `AUTH-${randomBytes(8).toString('hex')}`,
      policyVersion: 'synthetic-school-policy-test-v1',
      expiresAt: '2027-02-01T00:00:00.000Z',
      representativeVerified: true,
      guardianRecordsConfirmed: true,
    });
    const existing = await f.db.user.create({
      data: {
        clerkUserId: 'clerk_existing_rostered_student',
      },
    });
    f.identities.set('existing@example.test', {
      clerkUserId: existing.clerkUserId,
      email: 'existing@example.test',
      verified: true,
      active: true,
    });
    const rosterCsv =
      'email\nexisting@example.test\nnew-a@example.test\nnew-b@example.test\n';
    await service.confirmCsv(batchRef, rosterCsv);
    const link = await service.createLink(
      batchRef,
      'ROSTER_MATCH',
      '2027-01-02T12:00:00.000Z',
    );
    const token = link.path.split('/').pop()!;
    assert.deepEqual(
      await service.claim(token, {
        clerkUserId: existing.clerkUserId,
        email: 'existing@example.test',
        emailVerified: true,
      }),
      { enrolled: true, reused: true },
    );
    assert.equal(
      await f.db.user.count({ where: { clerkUserId: existing.clerkUserId } }),
      1,
    );

    await f.db.batch.update({
      where: { id: f.batch.id },
      data: { seatLimit: 2 },
    });
    const outcomes = await Promise.allSettled([
      service.claim(token, {
        clerkUserId: 'clerk_capacity_a',
        email: 'new-a@example.test',
        emailVerified: true,
      }),
      service.claim(token, {
        clerkUserId: 'clerk_capacity_b',
        email: 'new-b@example.test',
        emailVerified: true,
      }),
    ]);
    assert.equal(
      outcomes.filter((result) => result.status === 'fulfilled').length,
      1,
    );
    for (const result of outcomes)
      if (result.status === 'rejected')
        assert.equal((result.reason as { code?: string }).code, 'CONFLICT');
    assert.equal(
      await f.db.batchMembership.count({ where: { batchId: f.batch.id } }),
      2,
    );
  } finally {
    await f.cleanup();
  }
});

test('Admin Batch enrollment requires both Batch and Student management permissions', async () => {
  const f = await setup();
  try {
    const restricted = await f.db.user.create({
      data: { clerkUserId: 'enrollment_restricted_admin' },
    });
    await f.db.userRoleAssignment.create({
      data: { userId: restricted.id, role: 'ADMIN' },
    });
    await f.db.adminAuthorization.create({
      data: { userId: restricted.id, permissions: ['BATCHES_MANAGE'] },
    });
    const student = await f.db.user.create({
      data: { clerkUserId: 'restricted_target_student' },
    });
    await deny(
      f
        .service(restricted.id)
        .addExisting(adminHandle('batch', f.batch.id), [
          adminHandle('student', student.id),
        ]),
      'FORBIDDEN',
    );
    await deny(
      f
        .service(restricted.id)
        .authorizeSchoolBatch(adminHandle('batch', f.batch.id), {
          representativeName: 'Synthetic Contact',
          representativeRole: 'Coordinator',
          externalReference: `AUTH-${randomBytes(8).toString('hex')}`,
          policyVersion: 'synthetic-school-policy-test-v1',
          expiresAt: '2027-02-01T00:00:00.000Z',
          representativeVerified: true,
          guardianRecordsConfirmed: true,
        }),
      'FORBIDDEN',
    );
    assert.equal(
      await f.db.batchMembership.count({ where: { userId: student.id } }),
      0,
    );
  } finally {
    await f.cleanup();
  }
});

test('School-managed admission remains closed in Production and staging at every service boundary', async () => {
  const f = await setup();
  const originalEnv = process.env.MENTORALM_ENV;
  const originalNodeEnv = process.env.NODE_ENV;
  try {
    const service = f.service();
    const batchRef = adminHandle('batch', f.batch.id);
    const authorization = {
      representativeName: 'Synthetic Contact',
      representativeRole: 'Coordinator',
      externalReference: `AUTH-${randomBytes(8).toString('hex')}`,
      policyVersion: 'synthetic-school-policy-test-v1',
      expiresAt: '2027-02-01T00:00:00.000Z',
      representativeVerified: true,
      guardianRecordsConfirmed: true,
    };
    for (const [mentoralmEnv, nodeEnv] of [
      ['production', 'production'],
      ['staging', 'development'],
      ['local', 'production'],
    ]) {
      process.env.MENTORALM_ENV = mentoralmEnv;
      Reflect.set(process.env, 'NODE_ENV', nodeEnv);
      await deny(
        service.authorizeSchoolBatch(batchRef, authorization),
        'UNAVAILABLE',
      );
      await deny(
        service.previewCsv(batchRef, 'email\nstudent@example.test\n'),
        'UNAVAILABLE',
      );
      await deny(
        service.confirmCsv(batchRef, 'email\nstudent@example.test\n'),
        'UNAVAILABLE',
      );
      await deny(
        service.createLink(
          batchRef,
          'ROSTER_MATCH',
          '2027-01-02T12:00:00.000Z',
        ),
        'UNAVAILABLE',
      );
      await deny(
        service.claim('A'.repeat(43), {
          clerkUserId: 'clerk_hosted_denied',
          email: 'student@example.test',
          emailVerified: true,
        }),
        'UNAVAILABLE',
      );
    }
    assert.equal(await f.db.schoolBatchAdmissionAuthorization.count(), 0);
    assert.equal(await f.db.batchRosterEntry.count(), 0);
    assert.equal(
      await f.db.user.count({ where: { clerkUserId: 'clerk_hosted_denied' } }),
      0,
    );
  } finally {
    if (originalEnv === undefined) delete process.env.MENTORALM_ENV;
    else process.env.MENTORALM_ENV = originalEnv;
    if (originalNodeEnv === undefined)
      Reflect.deleteProperty(process.env, 'NODE_ENV');
    else Reflect.set(process.env, 'NODE_ENV', originalNodeEnv);
    await f.cleanup();
  }
});

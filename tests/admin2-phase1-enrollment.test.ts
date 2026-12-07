import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { isolatedDatabase } from './helpers/d4-database';
import { legacyAdminPermissions } from '../src/lib/admin/permissions';
import {
  AdminBatchEnrollment,
  normalizedEmailDigest,
} from '../src/lib/admin/batch-enrollment';
import { adminHandle } from '../src/lib/admin/handles';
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

test('Batch registration checks code/roster eligibility before provisioning and claims idempotently', async () => {
  const f = await setup();
  try {
    const service = f.service();
    const batchRef = adminHandle('batch', f.batch.id);
    const codeLink = await service.createLink(
      batchRef,
      'ENROLLMENT_CODE',
      '2027-01-02T12:00:00.000Z',
    );
    const token = codeLink.path.split('/').pop()!;
    await deny(
      service.claim(token, {
        clerkUserId: 'clerk_bad_code',
        email: 'bad@example.test',
        emailVerified: true,
        code: 'wrong-code-long-enough',
      }),
      'FORBIDDEN',
    );
    assert.equal(
      await f.db.user.count({ where: { clerkUserId: 'clerk_bad_code' } }),
      0,
    );
    await deny(
      service.claim(token, {
        clerkUserId: 'clerk_unverified',
        email: 'student@example.test',
        emailVerified: false,
        code: codeLink.code!,
      }),
      'FORBIDDEN',
    );
    assert.equal(
      await f.db.user.count({ where: { clerkUserId: 'clerk_unverified' } }),
      0,
    );
    const claimed = await service.claim(token, {
      clerkUserId: 'clerk_valid_code',
      email: 'student@example.test',
      emailVerified: true,
      code: codeLink.code!,
    });
    assert.deepEqual(claimed, { enrolled: true, reused: false });
    const user = await f.db.user.findUniqueOrThrow({
      where: { clerkUserId: 'clerk_valid_code' },
    });
    assert.equal(user.role, 'STUDENT');
    assert.match(user.studentId || '', /^ST-/);
    assert.deepEqual(
      await service.claim(token, {
        clerkUserId: 'clerk_valid_code',
        email: 'student@example.test',
        emailVerified: true,
        code: codeLink.code!,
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

    const revoked = await service.createLink(
      batchRef,
      'ENROLLMENT_CODE',
      '2027-01-02T12:00:00.000Z',
    );
    const revokedToken = revoked.path.split('/').pop()!;
    await service.revokeLink(batchRef);
    await deny(
      service.claim(revokedToken, {
        clerkUserId: 'clerk_revoked_link',
        email: 'revoked@example.test',
        emailVerified: true,
        code: revoked.code!,
      }),
      'NOT_FOUND',
    );
    assert.equal(
      await f.db.user.count({ where: { clerkUserId: 'clerk_revoked_link' } }),
      0,
    );

    await service.confirmCsv(batchRef, 'email\nroster@example.test\n');
    const rosterLink = await service.createLink(
      batchRef,
      'ROSTER_MATCH',
      '2027-01-02T12:00:00.000Z',
    );
    const rosterToken = rosterLink.path.split('/').pop()!;
    await deny(
      service.claim(rosterToken, {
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
    assert.deepEqual(
      await service.claim(rosterToken, {
        clerkUserId: 'clerk_valid_roster',
        email: 'roster@example.test',
        emailVerified: true,
      }),
      { enrolled: true, reused: false },
    );
    assert.equal(
      await f.db.user.count({ where: { clerkUserId: 'clerk_valid_roster' } }),
      1,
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
    assert.equal(
      await f.db.batchMembership.count({ where: { userId: student.id } }),
      0,
    );
  } finally {
    await f.cleanup();
  }
});

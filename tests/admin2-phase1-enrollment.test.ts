import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { isolatedDatabase } from './helpers/d4-database';
import { legacyAdminPermissions } from '../src/lib/admin/permissions';
import { AdminBatchEnrollment } from '../src/lib/admin/batch-enrollment';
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
      matchVerifiedEmails: async () => new Map(),
    };
    const service = (actorId = admin.id) =>
      new AdminBatchEnrollment(
        f.db,
        actorId,
        directory,
        () => new Date('2027-01-01T12:00:00.000Z'),
      );
    return { ...f, admin, course, batch, service };
  } catch (error) {
    await f.cleanup();
    throw error;
  }
}

test('Admin Batch enrollment is idempotent and preserves Marketplace access gates', async () => {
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
  } finally {
    await f.cleanup();
  }
});

test('Admin Batch enrollment requires Batch and Student management permissions', async () => {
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

import 'server-only';
import { z } from 'zod';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { requireAdminPermission } from '../auth/admin-policy';
import { academicTransaction } from '../lms/completion';
import { applyLmsAccessChange } from '../lms/access-admin';
import { enrollmentAccessWhere } from '../lms/enrollment-access';
import { StudentError } from '../student/errors';
import { adminId } from './handles';
import { lockBatch } from './operations';
import type { Directory } from './directory';

const ref = z.string().regex(/^[a-zA-Z0-9_-]{35,500}$/);

async function requireBatchAccess(
  tx: Prisma.TransactionClient,
  batchId: string,
  now: Date,
) {
  const batch = await tx.batch.findUnique({
    where: { id: batchId },
    include: { course: { select: { id: true, published: true } } },
  });
  if (
    !batch ||
    !batch.course ||
    !batch.course.published ||
    batch.status !== 'ACTIVE' ||
    !batch.lmsAccessEnabled ||
    (batch.startsAt && batch.startsAt > now) ||
    (batch.endsAt && batch.endsAt <= now)
  )
    throw new StudentError('CONFLICT');
  return batch;
}

async function enrollOne(
  tx: Prisma.TransactionClient,
  actorId: string,
  batchId: string,
  userId: string,
  now: Date,
) {
  const batch = await requireBatchAccess(tx, batchId, now);
  const user = await tx.user.findFirst({
    where: { id: userId, role: 'STUDENT', studentId: { not: null } },
    select: { id: true, lmsAccessOverride: true },
  });
  if (!user || user.lmsAccessOverride === 'DISABLED')
    throw new StudentError('NOT_FOUND');

  const membership = await tx.batchMembership.findUnique({
    where: { userId_batchId: { userId, batchId } },
  });
  if (
    membership &&
    (membership.status !== 'ACTIVE' ||
      membership.joinedAt > now ||
      (membership.leftAt && membership.leftAt <= now))
  )
    throw new StudentError('CONFLICT');

  const currentEnrollment = await tx.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId: batch.courseId! } },
  });
  const hasMarketplaceLmsOffering = await tx.marketplaceOffering.findFirst({
    where: { courseId: batch.courseId, lmsEnabled: true },
    select: { id: true },
  });
  let enrollmentDisposition: 'CREATED' | 'REUSED';
  if (currentEnrollment) {
    const authorizedEnrollment = await tx.enrollment.findFirst({
      where: {
        id: currentEnrollment.id,
        ...(hasMarketplaceLmsOffering
          ? {
              OR: [
                { schoolApplications: { some: { state: 'APPROVED' } } },
                {
                  marketplaceDeliveries: {
                    some: {
                      status: 'ACTIVE',
                      entitlement: { status: 'ACTIVE' },
                    },
                  },
                },
              ],
            }
          : enrollmentAccessWhere()),
      },
      select: { id: true },
    });
    if (!authorizedEnrollment) throw new StudentError('CONFLICT');
    enrollmentDisposition = 'REUSED';
  } else {
    if (hasMarketplaceLmsOffering) throw new StudentError('CONFLICT');
    await applyLmsAccessChange(tx, actorId, {
      kind: 'ENROLLMENT',
      userId,
      courseId: batch.courseId!,
      value: 'ENROLLED',
    });
    enrollmentDisposition = 'CREATED';
  }

  let membershipDisposition: 'CREATED' | 'REUSED';
  if (membership) membershipDisposition = 'REUSED';
  else {
    await tx.batchMembership.create({
      data: { batchId, userId, joinedAt: now },
    });
    membershipDisposition = 'CREATED';
  }
  if (!membership || enrollmentDisposition === 'CREATED')
    await tx.academicAudit.create({
      data: {
        actorId,
        action: 'BatchEnrollmentProvisioned',
        targetId: userId,
        details: {
          batchId,
          courseId: batch.courseId,
          enrollment: enrollmentDisposition,
          membership: membershipDisposition,
        },
      },
    });
  return {
    enrollment: enrollmentDisposition,
    membership: membershipDisposition,
  };
}

export class AdminBatchEnrollment {
  constructor(
    private readonly db: PrismaClient,
    private readonly actorId: string,
    private readonly directory: Directory,
    private readonly now = () => new Date(),
  ) {}

  private async authorize(tx: Prisma.TransactionClient, batchId: string) {
    await requireAdminPermission(tx, this.actorId, 'BATCHES_MANAGE');
    await requireAdminPermission(tx, this.actorId, 'STUDENTS_MANAGE');
    await lockBatch(tx, batchId);
    return requireBatchAccess(tx, batchId, this.now());
  }

  async addExisting(batchRef: string, userRefs: unknown) {
    const batchId = adminId('batch', batchRef);
    const refs = z.array(ref).min(1).max(100).parse(userRefs);
    const userIds = [
      ...new Set(refs.map((value) => adminId('student', value))),
    ];
    if (userIds.length !== refs.length) throw new StudentError('INVALID_INPUT');
    const identities = await this.db.user.findMany({
      where: { id: { in: userIds }, role: 'STUDENT' },
      select: { id: true, clerkUserId: true },
    });
    if (identities.length !== userIds.length)
      throw new StudentError('NOT_FOUND');
    const directory = await this.directory.lookup(
      identities.map((identity) => identity.clerkUserId),
    );
    if (
      identities.some(
        (identity) => directory.get(identity.clerkUserId)?.status !== 'Active',
      )
    )
      throw new StudentError('CONFLICT');

    return academicTransaction(this.db, async (tx) => {
      await this.authorize(tx, batchId);
      const results = [];
      for (const userId of userIds)
        results.push(
          await enrollOne(tx, this.actorId, batchId, userId, this.now()),
        );
      return { enrolled: results.length, results };
    });
  }

  async summary(batchRef: string) {
    const batchId = adminId('batch', batchRef);
    await requireAdminPermission(this.db, this.actorId, 'BATCHES_MANAGE');
    await requireAdminPermission(this.db, this.actorId, 'STUDENTS_MANAGE');
    const batch = await this.db.batch.findUniqueOrThrow({
      where: { id: batchId },
      select: {
        status: true,
        startsAt: true,
        endsAt: true,
        lmsAccessEnabled: true,
        course: { select: { published: true } },
        _count: { select: { memberships: { where: { status: 'ACTIVE' } } } },
      },
    });
    const now = this.now();
    const coursePublished = batch.course?.published || false;
    return {
      membershipCount: batch._count.memberships,
      lmsAccessEnabled: batch.lmsAccessEnabled,
      coursePublished,
      admissionReady:
        batch.status === 'ACTIVE' &&
        batch.lmsAccessEnabled &&
        coursePublished &&
        (!batch.startsAt || batch.startsAt <= now) &&
        (!batch.endsAt || batch.endsAt > now),
    };
  }
}

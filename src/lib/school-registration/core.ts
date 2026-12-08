import 'server-only';
import { randomBytes, createHash } from 'node:crypto';
import { z } from 'zod';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { requireAdminPermission } from '../auth/admin-policy';
import { StudentError } from '../student/errors';
import { lockBatch } from '../admin/operations';
import { academicTransaction } from '../lms/completion';
import { SCHOOL_POLICY } from './policy';
export type Tx = Prisma.TransactionClient;
export const opaqueReference = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{2,119}$/);
export const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
export const secret = () => randomBytes(32).toString('base64url');
export function digest(kind: 'invitation' | 'browser', value: string) {
  if (!tokenPattern.test(value)) throw new StudentError('NOT_FOUND');
  return createHash('sha256')
    .update(`mentoralm-school:${kind}:v1:${value}`)
    .digest('hex');
}
export async function schoolAdmin(
  tx: Tx | PrismaClient,
  actorId: string,
  personal = false,
) {
  await requireAdminPermission(tx, actorId, 'BATCHES_MANAGE');
  if (personal) await requireAdminPermission(tx, actorId, 'STUDENTS_MANAGE');
}
export async function schoolBatch(
  tx: Tx | PrismaClient,
  courseId: string,
  batchId: string,
) {
  const b = await tx.batch.findFirst({
    where: { id: batchId, courseId, programId: null },
    include: { course: { include: { program: true } } },
  });
  if (!b) throw new StudentError('NOT_FOUND');
  return b;
}
export function registrationReadiness(
  b: {
    schoolName: string | null;
    timezone: string | null;
    status: string;
    endsAt: Date | null;
    course: { published: boolean; programId: string | null } | null;
  },
  now: Date,
) {
  const reasons: string[] = [];
  if (!b.schoolName || !b.timezone)
    reasons.push('Record the school name and Batch timezone.');
  if (!b.course?.programId)
    reasons.push('Associate the Course with its Program.');
  if (!b.course?.published)
    reasons.push('Publish the Course before opening registration.');
  if (
    !['PLANNED', 'ACTIVE'].includes(b.status) ||
    (b.endsAt && b.endsAt <= now)
  )
    reasons.push(
      'Use an active or planned Batch whose end date has not passed.',
    );
  return reasons;
}
export async function eligibleBatch(
  tx: Tx | PrismaClient,
  courseId: string,
  batchId: string,
  now = new Date(),
) {
  const b = await schoolBatch(tx, courseId, batchId);
  if (registrationReadiness(b, now).length) throw new StudentError('CONFLICT');
  return b;
}
export async function schoolAudit(
  tx: Tx,
  actorId: string,
  action: string,
  targetId: string,
  details: Prisma.InputJsonObject = {},
) {
  await tx.academicAudit.create({
    data: { actorId, action, targetId, details },
  });
}
export async function registrationTransaction<T>(
  db: PrismaClient,
  work: (tx: Tx) => Promise<T>,
) {
  for (let n = 0; n < 5; n++)
    try {
      return await academicTransaction(db, work);
    } catch (e) {
      const x = e as { cause?: { originalCode?: string } };
      if (n < 4 && ['40001', '40P01'].includes(String(x?.cause?.originalCode)))
        continue;
      throw e;
    }
  throw new StudentError('CONFLICT');
}
export async function invitation(tx: Tx | PrismaClient, id: string, now: Date) {
  const i = await tx.schoolRegistrationInvitation.findUnique({ where: { id } });
  if (
    !i ||
    i.revokedAt ||
    i.expiresAt <= now ||
    i.policyVersion !== SCHOOL_POLICY
  )
    throw new StudentError('NOT_FOUND');
  await eligibleBatch(tx, i.courseId, i.batchId, now);
  return i;
}
export async function registrationLock(tx: Tx, batchId: string) {
  await lockBatch(tx, batchId);
}
export function pages(q: Record<string, string | undefined>) {
  if (Object.keys(q).some((k) => !['page', 'state'].includes(k)))
    throw new StudentError('INVALID_INPUT');
  const page = Number(q.page || 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000)
    throw new StudentError('INVALID_INPUT');
  return { page, skip: (page - 1) * 20 };
}
/** Force a PostgreSQL write conflict with concurrent revoke/close, not just a stale serializable read. */
export async function invitationForUse(tx: Tx, id: string, now: Date) {
  const i = await invitation(tx, id, now);
  const result = await tx.schoolRegistrationInvitation.updateMany({
    where: {
      id,
      revokedAt: null,
      expiresAt: { gt: now },
      policyVersion: SCHOOL_POLICY,
    },
    data: { updatedAt: now },
  });
  if (result.count !== 1) throw new StudentError('NOT_FOUND');
  return i;
}
export async function sponsorForUse(
  tx: Tx,
  id: string,
  batchId: string,
  now: Date,
) {
  const s = await tx.schoolSponsorshipAuthorization.findFirst({
    where: {
      id,
      batchId,
      revokedAt: null,
      expiresAt: { gt: now },
      policyVersion: SCHOOL_POLICY,
    },
  });
  if (!s) throw new StudentError('CONFLICT');
  if (
    (
      await tx.schoolSponsorshipAuthorization.updateMany({
        where: { id, batchId, revokedAt: null, expiresAt: { gt: now } },
        data: { updatedAt: now },
      })
    ).count !== 1
  )
    throw new StudentError('CONFLICT');
  return s;
}

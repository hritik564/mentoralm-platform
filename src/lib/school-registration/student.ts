import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client';
import { StudentError } from '../student/errors';
import { entitledStudentWhere } from '../lms/entitlement';
import { enrollmentAccessWhere } from '../lms/enrollment-access';
import { NOTICE_VERSION, SCHOOL_NOTICE } from './policy';
import {
  digest,
  secret,
  invitation,
  invitationForUse,
  registrationTransaction,
  registrationLock,
  schoolBatch,
  schoolAudit,
} from './core';
export class SchoolRegistration {
  constructor(
    private db: PrismaClient,
    private now = () => new Date(),
  ) {}
  /** A bounded, owner-scoped status hint; this is never an access grant. */
  async hasPendingStudentApplication(userId: string) {
    const student = await this.db.user.findFirst({
      where: { id: userId, role: 'STUDENT' },
      select: {
        schoolApplications: {
          where: { state: 'PENDING_APPROVAL', submittedAt: { not: null } },
          take: 1,
          select: { id: true },
        },
      },
    });
    return Boolean(student?.schoolApplications.length);
  }
  /** Resolve a valid token to a bounded tenant scope before applying its isolated exchange limit. */
  async exchangeScope(token: string) {
    const found = await this.db.schoolRegistrationInvitation.findUnique({
      where: { tokenDigest: digest('invitation', token) },
      select: { id: true },
    });
    if (!found) throw new StudentError('NOT_FOUND');
    return `invitation:${found.id}`;
  }
  async exchange(token: string, browser?: string, actorId?: string) {
    const hash = digest('invitation', token);
    const prior = browser
      ? await this.db.schoolRegistrationApplication.findFirst({
          where: {
            browserDigest: digest('browser', browser),
            invitation: { tokenDigest: hash },
          },
          select: { id: true, userId: true },
        })
      : null;
    const owner =
        prior && (!prior.userId || prior.userId === actorId)
          ? browser!
          : secret(),
      browserDigest = digest('browser', owner);
    await registrationTransaction(this.db, async (tx) => {
      const found = await tx.schoolRegistrationInvitation.findUnique({
        where: { tokenDigest: hash },
      });
      if (!found) throw new StudentError('NOT_FOUND');
      await registrationLock(tx, found.batchId);
      const i = await invitationForUse(tx, found.id, this.now());
      const existing = await tx.schoolRegistrationApplication.findUnique({
        where: { browserDigest },
      });
      if (existing) {
        if (existing.invitationId !== i.id) throw new StudentError('CONFLICT');
        return;
      }
      const owned = actorId
        ? await tx.schoolRegistrationApplication.findUnique({
            where: { batchId_userId: { batchId: i.batchId, userId: actorId } },
            select: { submittedAt: true },
          })
        : null;
      if (i.usedCount >= i.maxRegistrations && !owned?.submittedAt)
        throw new StudentError('NOT_FOUND');
      if (
        (await tx.schoolRegistrationApplication.count({
          where: { invitationId: i.id },
        })) >=
        i.maxRegistrations * 3 + 20
      )
        throw new StudentError('RATE_LIMITED');
      await tx.schoolRegistrationApplication.create({
        data: {
          invitationId: i.id,
          batchId: i.batchId,
          browserDigest,
          createdAt: this.now(),
        },
      });
    });
    return owner;
  }
  private async context(browser: string) {
    const a = await this.db.schoolRegistrationApplication.findUnique({
      where: { browserDigest: digest('browser', browser) },
    });
    if (!a) throw new StudentError('NOT_FOUND');
    return a;
  }
  async read(browser: string, userId?: string) {
    const browserApplication = await this.context(browser);
    let a = browserApplication;
    const i = await invitation(this.db, a.invitationId, this.now()),
      b = await schoolBatch(this.db, i.courseId, i.batchId);
    if (a.userId && userId && a.userId !== userId)
      throw new StudentError('FORBIDDEN');
    if (userId) {
      const u = await this.db.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });
      if (u?.role !== 'STUDENT') throw new StudentError('FORBIDDEN');
      const existing = await this.db.schoolRegistrationApplication.findUnique({
        where: { batchId_userId: { batchId: i.batchId, userId } },
      });
      if (existing) a = existing;
    }
    const previous =
      a.invitationId !== i.id && a.state === 'PENDING_APPROVAL' && userId
        ? await this.db.schoolRegistrationInvitation.findUnique({
            where: { id: a.invitationId },
            select: { revokedAt: true, expiresAt: true, courseId: true },
          })
        : null;
    const renewal =
      !!previous &&
      previous.courseId === i.courseId &&
      (!!previous.revokedAt || previous.expiresAt <= this.now());
    // Report existing independent/commercial Course access accurately; a pending application is never its authority.
    const validEnrollment = userId
      ? await this.db.enrollment.findFirst({
          where: { userId, courseId: i.courseId, ...enrollmentAccessWhere() },
          select: { id: true },
        })
      : null;
    const now = this.now(),
      active =
        validEnrollment && userId
          ? await this.db.user.findFirst({
              where: {
                ...entitledStudentWhere(userId, now),
                enrollments: { some: { id: validEnrollment.id } },
                memberships: {
                  some: {
                    batchId: i.batchId,
                    status: 'ACTIVE',
                    joinedAt: { lte: now },
                    OR: [{ leftAt: null }, { leftAt: { gt: now } }],
                    batch: {
                      status: 'ACTIVE',
                      AND: [
                        {
                          OR: [{ startsAt: null }, { startsAt: { lte: now } }],
                        },
                        { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
                      ],
                    },
                  },
                },
              },
              select: { id: true },
            })
          : null;
    return {
      program: b.course?.program?.title || '',
      course: b.course!.title,
      school: b.schoolName!,
      batch: b.name,
      reference: a.publicRef,
      notice: SCHOOL_NOTICE,
      noticeVersion: NOTICE_VERSION,
      state: !userId
        ? 'INVITED'
        : a.state === 'INVITED'
          ? userId
            ? 'REGISTERED'
            : 'INVITED'
          : a.state,
      access: active ? 'ACTIVE' : validEnrollment ? 'ENROLLED' : 'UNAVAILABLE',
      canSignup:
        !userId &&
        !a.userId &&
        !a.claimedAt &&
        i.usedCount < i.maxRegistrations &&
        !!a.consentVerifiedAt &&
        !a.consentBoundUserId,
      canClaim:
        !!userId && !browserApplication.claimedAt && !browserApplication.userId,
      consent:
        !userId && a.userId
          ? 'REQUIRED'
          : a.consentVerifiedAt
            ? a.consentBoundUserId && a.consentBoundUserId === a.userId
              ? 'ATTESTED'
              : 'BINDING_REQUIRED'
            : 'REQUIRED',
      signedIn: !!userId,
      expiresAt: i.expiresAt.toISOString(),
      renewal,
      canSubmit:
        !!userId &&
        browserApplication.claimedAt !== null &&
        (!browserApplication.userId || browserApplication.userId === userId) &&
        a.userId === userId &&
        (a.state === 'INVITED' || renewal),
    };
  }
  async claim(browser: string, userId: string) {
    const hash = digest('browser', browser);
    await registrationTransaction(this.db, async (tx) => {
      const a = await tx.schoolRegistrationApplication.findUnique({
        where: { browserDigest: hash },
      });
      if (!a) throw new StudentError('NOT_FOUND');
      await registrationLock(tx, a.batchId);
      await invitationForUse(tx, a.invitationId, this.now());
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });
      if (user?.role !== 'STUDENT') throw new StudentError('FORBIDDEN');
      if (a.userId) {
        if (a.userId !== userId) throw new StudentError('FORBIDDEN');
        return;
      }
      const existing = await tx.schoolRegistrationApplication.findUnique({
        where: { batchId_userId: { batchId: a.batchId, userId } },
      });
      if (existing && a.claimedAt) return;
      await tx.schoolRegistrationApplication.update({
        where: { id: a.id },
        data: {
          ...(existing ? {} : { userId }),
          claimedAt: a.claimedAt || this.now(),
          revision: randomUUID(),
        },
      });
      await schoolAudit(tx, userId, 'SchoolRegistrationClaimed', a.batchId, {
        applicationId: a.id,
        duplicate: !!existing,
      });
    });
  }
  async submit(browser: string, userId: string, input: unknown) {
    if (
      !z
        .object({
          acknowledged: z.literal(true),
          noticeVersion: z.literal(NOTICE_VERSION),
        })
        .strict()
        .safeParse(input).success
    )
      throw new StudentError('INVALID_INPUT');
    const hash = digest('browser', browser);
    await registrationTransaction(this.db, async (tx) => {
      const a = await tx.schoolRegistrationApplication.findUnique({
        where: { browserDigest: hash },
      });
      if (!a) throw new StudentError('NOT_FOUND');
      await registrationLock(tx, a.batchId);
      const i = await invitationForUse(tx, a.invitationId, this.now());
      if (a.userId && userId && a.userId !== userId)
        throw new StudentError('FORBIDDEN');
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (user?.role !== 'STUDENT' || !user.studentId)
        throw new StudentError('FORBIDDEN');
      const old = await tx.schoolRegistrationApplication.findUnique({
        where: { batchId_userId: { batchId: a.batchId, userId } },
      });
      if (!a.claimedAt || (!a.userId && !old))
        throw new StudentError('FORBIDDEN');
      let renewal = false;
      if (old && old.state !== 'INVITED') {
        const prior =
          old.state === 'PENDING_APPROVAL' && old.invitationId !== i.id
            ? await tx.schoolRegistrationInvitation.findUnique({
                where: { id: old.invitationId },
              })
            : null;
        renewal =
          !!prior &&
          prior.courseId === i.courseId &&
          (!!prior.revokedAt || prior.expiresAt <= this.now());
        if (!renewal) return;
      }

      if (i.usedCount >= i.maxRegistrations) throw new StudentError('CONFLICT');
      const target = old || a;
      await tx.schoolRegistrationApplication.update({
        where: { id: target.id },
        data: {
          userId,
          invitationId: i.id,
          claimedAt: target.claimedAt || this.now(),
          state: 'PENDING_APPROVAL',
          acknowledgedVersion: NOTICE_VERSION,
          submittedAt: this.now(),
          revision: randomUUID(),
          ...(!renewal && target.userId === userId
            ? {}
            : { consentBoundUserId: null }),
        },
      });
      await tx.schoolRegistrationInvitation.update({
        where: { id: i.id },
        data: { usedCount: { increment: 1 } },
      });
      await schoolAudit(
        tx,
        userId,
        renewal ? 'SchoolRegistrationRenewed' : 'SchoolRegistrationSubmitted',
        a.batchId,
        {
          applicationId: target.id,
        },
      );
    });
    return this.read(browser, userId);
  }
}

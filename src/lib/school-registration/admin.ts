import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client';
import { adminHandle as h } from '../admin/handles';
import { parseInput } from '../admin/validation';
import { adminCapabilities } from '../auth/admin-policy';
import { StudentError } from '../student/errors';
import { applyLmsAccessChange } from '../lms/access-admin';
import { SCHOOL_POLICY } from './policy';
import {
  digest,
  secret,
  opaqueReference,
  schoolAdmin,
  schoolBatch,
  registrationReadiness,
  eligibleBatch,
  registrationLock,
  schoolAudit,
  registrationTransaction,
  pages,
  invitationForUse,
  sponsorForUse,
} from './core';
const date = z.string().datetime({ offset: true });
export class RegistrationAdmin {
  constructor(
    private db: PrismaClient,
    private actorId: string,
    private now = () => new Date(),
  ) {}
  async view(
    courseId: string,
    batchId: string,
    q: Record<string, string | undefined> = {},
  ) {
    await schoolAdmin(this.db, this.actorId);
    const batch = await schoolBatch(this.db, courseId, batchId);
    const p = pages(q),
      personal = (
        await adminCapabilities(this.db, this.actorId)
      ).permissions.includes('STUDENTS_MANAGE');
    const [invitations, total, sponsors, pending, enrolled] = await Promise.all(
      [
        this.db.schoolRegistrationInvitation.findMany({
          where: { batchId, courseId },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip: p.skip,
          take: 20,
          select: {
            id: true,
            expiresAt: true,
            revokedAt: true,
            maxRegistrations: true,
            usedCount: true,
            createdAt: true,
            policyVersion: true,
            sponsorshipId: true,
          },
        }),
        this.db.schoolRegistrationInvitation.count({
          where: { batchId, courseId },
        }),
        this.db.schoolSponsorshipAuthorization.findMany({
          where: { batchId },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip: p.skip,
          take: 20,
          select: {
            id: true,
            expiresAt: true,
            revokedAt: true,
            maxSeats: true,
            policyVersion: true,
            revision: true,
            externalReference: true,
          },
        }),
        this.db.schoolRegistrationApplication.count({
          where: { batchId, state: 'PENDING_APPROVAL' },
        }),
        this.db.schoolRegistrationApplication.count({
          where: { batchId, state: 'APPROVED', enrollmentId: { not: null } },
        }),
      ],
    );
    const sponsorTotal = await this.db.schoolSponsorshipAuthorization.count({
      where: { batchId },
    });
    await schoolAdmin(this.db, this.actorId, personal);
    return {
      page: p.page,
      total,
      personal,
      pending,
      enrolled,
      policy: SCHOOL_POLICY,
      readiness: registrationReadiness(batch, this.now()),
      invitations: invitations.map((i) => ({
        ref: h('school-invitation', i.id),
        expiresAt: i.expiresAt.toISOString(),
        status: i.revokedAt
          ? 'REVOKED'
          : i.expiresAt <= this.now()
            ? 'EXPIRED'
            : i.usedCount >= i.maxRegistrations
              ? 'FULL'
              : 'ACTIVE',
        maximum: i.maxRegistrations,
        accepted: i.usedCount,
        policy: i.policyVersion,
      })),
      sponsors: {
        total: sponsorTotal,
        rows: sponsors.map((s) => ({
          ref: h('school-sponsor', s.id),
          reference: personal ? s.externalReference : null,
          revision: s.revision,
          expiresAt: s.expiresAt.toISOString(),
          maximum: s.maxSeats,
          status: s.revokedAt
            ? 'REVOKED'
            : s.expiresAt <= this.now()
              ? 'EXPIRED'
              : 'ACTIVE',
        })),
      },
    };
  }
  async issue(courseId: string, batchId: string, input: unknown) {
    const c = parseInput(
        z
          .object({
            expiresAt: date,
            maximum: z.number().int().min(1).max(2000),
            sponsorshipId: z.string().nullable(),
          })
          .strict(),
        input,
      ),
      now = this.now(),
      token = secret();
    if (
      new Date(c.expiresAt) <= now ||
      Date.parse(c.expiresAt) - now.getTime() > 30 * 86400000
    )
      throw new StudentError('INVALID_INPUT');
    const id = await registrationTransaction(this.db, async (tx) => {
      await schoolAdmin(tx, this.actorId);
      await registrationLock(tx, batchId);
      await eligibleBatch(tx, courseId, batchId, this.now());
      if (c.sponsorshipId) {
        await schoolAdmin(tx, this.actorId, true);
        await sponsorForUse(tx, c.sponsorshipId, batchId, now);
      }
      const row = await tx.schoolRegistrationInvitation.create({
        data: {
          batchId,
          courseId,
          creatorId: this.actorId,
          tokenDigest: digest('invitation', token),
          policyVersion: SCHOOL_POLICY,
          maxRegistrations: c.maximum,
          expiresAt: new Date(c.expiresAt),
          sponsorshipId: c.sponsorshipId,
          createdAt: now,
        },
      });
      await schoolAudit(tx, this.actorId, 'SchoolInvitationIssued', batchId, {
        invitationId: row.id,
        maximum: c.maximum,
      });
      return row.id;
    });
    return { ref: h('school-invitation', id), token }; // Caller returns fragment URL exactly once; no listing returns token/digest.
  }
  async revoke(courseId: string, batchId: string, invitationId: string | null) {
    return registrationTransaction(this.db, async (tx) => {
      await schoolAdmin(tx, this.actorId);
      await registrationLock(tx, batchId);
      await schoolBatch(tx, courseId, batchId);
      if (
        invitationId &&
        !(await tx.schoolRegistrationInvitation.findFirst({
          where: { id: invitationId, batchId, courseId },
        }))
      )
        throw new StudentError('NOT_FOUND');
      await tx.schoolRegistrationInvitation.updateMany({
        where: {
          batchId,
          courseId,
          revokedAt: null,
          ...(invitationId ? { id: invitationId } : {}),
        },
        data: { revokedAt: this.now() },
      });
      await schoolAudit(
        tx,
        this.actorId,
        invitationId ? 'SchoolInvitationRevoked' : 'SchoolRegistrationClosed',
        batchId,
        { ...(invitationId ? { invitationId } : {}) },
      );
    });
  }
  async sponsor(courseId: string, batchId: string, input: unknown) {
    const c = parseInput(
        z
          .object({
            reference: opaqueReference,
            verified: z.literal(true),
            maximum: z.number().int().min(1).max(10000),
            expiresAt: date,
          })
          .strict(),
        input,
      ),
      now = this.now();
    if (
      new Date(c.expiresAt) <= now ||
      Date.parse(c.expiresAt) - now.getTime() > 366 * 86400000
    )
      throw new StudentError('INVALID_INPUT');
    return registrationTransaction(this.db, async (tx) => {
      await schoolAdmin(tx, this.actorId, true);
      await registrationLock(tx, batchId);
      await eligibleBatch(tx, courseId, batchId, this.now());
      if (
        await tx.schoolSponsorshipAuthorization.findUnique({
          where: { externalReference: c.reference },
        })
      )
        throw new StudentError('CONFLICT');
      const s = await tx.schoolSponsorshipAuthorization.create({
        data: {
          batchId,
          approvedById: this.actorId,
          externalReference: c.reference,
          maxSeats: c.maximum,
          expiresAt: new Date(c.expiresAt),
          policyVersion: SCHOOL_POLICY,
          createdAt: now,
        },
      });
      await schoolAudit(
        tx,
        this.actorId,
        'SchoolSponsorshipVerified',
        batchId,
        { sponsorshipId: s.id, maximum: c.maximum },
      );
      return h('school-sponsor', s.id);
    });
  }
  async revokeSponsor(
    courseId: string,
    batchId: string,
    sponsorId: string,
    input: unknown,
  ) {
    const c = parseInput(z.object({ revision: z.uuid() }).strict(), input);
    return registrationTransaction(this.db, async (tx) => {
      await schoolAdmin(tx, this.actorId, true);
      await registrationLock(tx, batchId);
      await schoolBatch(tx, courseId, batchId);
      const s = await tx.schoolSponsorshipAuthorization.findFirst({
        where: { id: sponsorId, batchId, revision: c.revision },
      });
      if (!s) throw new StudentError('CONFLICT');
      await tx.schoolSponsorshipAuthorization.update({
        where: { id: s.id },
        data: { revokedAt: this.now(), revision: randomUUID() },
      });
      await schoolAudit(tx, this.actorId, 'SchoolSponsorshipRevoked', batchId, {
        sponsorshipId: s.id,
      });
    });
  }
  async applications(
    courseId: string,
    batchId: string,
    q: Record<string, string | undefined> = {},
  ) {
    await schoolAdmin(this.db, this.actorId, true);
    const batch = await schoolBatch(this.db, courseId, batchId);
    const p = pages(q);
    if (
      q.state &&
      !['INVITED', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED'].includes(q.state)
    )
      throw new StudentError('INVALID_INPUT');
    const where = { batchId, ...(q.state ? { state: q.state } : {}) };
    const [rows, total] = await Promise.all([
      this.db.schoolRegistrationApplication.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: 20,
        skip: p.skip,
        include: {
          user: { select: { studentId: true } },
          invitation: { select: { expiresAt: true, revokedAt: true } },
          enrollment: { select: { status: true } },
        },
      }),
      this.db.schoolRegistrationApplication.count({ where }),
    ]);
    await schoolAdmin(this.db, this.actorId, true);
    return {
      page: p.page,
      total,
      rows: rows.map((r) => ({
        ref: h('school-application', r.id),
        reference: r.publicRef,
        revision: r.revision,
        state: r.state,
        invitationState: r.invitation.revokedAt
          ? 'REVOKED'
          : r.invitation.expiresAt <= this.now()
            ? 'EXPIRED'
            : 'ACTIVE',
        canReview:
          !r.invitation.revokedAt &&
          r.invitation.expiresAt > this.now() &&
          !registrationReadiness(batch, this.now()).length,
        studentId: r.user?.studentId || null,
        registered: !!r.userId,
        consent: r.consentVerifiedAt
          ? r.consentBoundUserId === r.userId && r.userId
            ? 'VERIFIED'
            : 'SIGNUP_VERIFIED'
          : 'REQUIRED',
        submittedAt: r.submittedAt?.toISOString() || null,
        enrollment: r.enrollment?.status || null,
      })),
    };
  }
  async review(
    courseId: string,
    batchId: string,
    applicationId: string,
    input: unknown,
  ) {
    const c = parseInput(
      z.discriminatedUnion('action', [
        z
          .object({
            action: z.literal('VERIFY_CONSENT'),
            revision: z.uuid(),
            reference: opaqueReference,
            kind: z.enum(['GUARDIAN', 'ADULT']),
            verified: z.literal(true),
          })
          .strict(),
        z.object({ action: z.literal('REJECT'), revision: z.uuid() }).strict(),
        z
          .object({
            action: z.literal('APPROVE'),
            revision: z.uuid(),
            sponsorshipId: z.string(),
          })
          .strict(),
      ]),
      input,
    );
    return registrationTransaction(this.db, async (tx) => {
      await schoolAdmin(tx, this.actorId, true);
      await registrationLock(tx, batchId);
      await schoolBatch(tx, courseId, batchId);
      const a = await tx.schoolRegistrationApplication.findFirst({
        where: { id: applicationId, batchId, invitation: { courseId } },
        include: { user: true },
      });
      if (!a) throw new StudentError('NOT_FOUND');
      if (
        a.revision !== c.revision ||
        ['APPROVED', 'REJECTED'].includes(a.state)
      )
        throw new StudentError('CONFLICT');
      if (c.action === 'VERIFY_CONSENT') {
        await invitationForUse(tx, a.invitationId, this.now());
        await tx.schoolRegistrationApplication.update({
          where: { id: a.id },
          data: {
            consentReference: c.reference,
            consentKind: c.kind,
            consentVerifiedAt: this.now(),
            consentVerifiedById: this.actorId,
            consentBoundUserId: a.userId,
            revision: randomUUID(),
          },
        });
        await schoolAudit(tx, this.actorId, 'SchoolConsentVerified', batchId, {
          applicationId: a.id,
          bound: !!a.userId,
        });
        return;
      }
      if (a.state !== 'PENDING_APPROVAL' || !a.user)
        throw new StudentError('CONFLICT');
      if (c.action === 'REJECT') {
        await tx.schoolRegistrationApplication.update({
          where: { id: a.id },
          data: {
            state: 'REJECTED',
            reviewerId: this.actorId,
            reviewedAt: this.now(),
            revision: randomUUID(),
          },
        });
        await schoolAudit(
          tx,
          this.actorId,
          'SchoolApplicationRejected',
          batchId,
          { applicationId: a.id },
        );
        return;
      }
      await invitationForUse(tx, a.invitationId, this.now());
      await eligibleBatch(tx, courseId, batchId, this.now());
      if (
        a.user.role !== 'STUDENT' ||
        !a.user.studentId ||
        a.user.lmsAccessOverride === 'DISABLED' ||
        !a.consentVerifiedAt ||
        !a.consentReference ||
        a.consentBoundUserId !== a.userId
      )
        throw new StudentError('CONFLICT');
      const s = await sponsorForUse(tx, c.sponsorshipId, batchId, this.now());
      if (
        (await tx.schoolRegistrationApplication.count({
          where: { sponsorshipId: s.id, state: 'APPROVED' },
        })) >= s.maxSeats
      )
        throw new StudentError('CONFLICT');
      const existing = await tx.enrollment.findUnique({
        where: { userId_courseId: { userId: a.userId!, courseId } },
      });
      if (!existing)
        await applyLmsAccessChange(tx, this.actorId, {
          kind: 'ENROLLMENT',
          userId: a.userId!,
          courseId,
          value: 'ENROLLED',
        });
      const e =
        existing ||
        (await tx.enrollment.findUniqueOrThrow({
          where: { userId_courseId: { userId: a.userId!, courseId } },
        }));
      const membership = await tx.batchMembership.findUnique({
        where: { userId_batchId: { userId: a.userId!, batchId } },
      });
      // Never reactivate/reassign existing membership silently or disturb another Batch.
      if (
        membership &&
        (membership.status !== 'ACTIVE' ||
          membership.joinedAt > this.now() ||
          (membership.leftAt && membership.leftAt <= this.now()))
      )
        throw new StudentError('CONFLICT');
      if (!membership)
        await tx.batchMembership.create({
          data: { batchId, userId: a.userId!, joinedAt: this.now() },
        });
      await tx.schoolRegistrationApplication.update({
        where: { id: a.id },
        data: {
          state: 'APPROVED',
          reviewerId: this.actorId,
          reviewedAt: this.now(),
          sponsorshipId: s.id,
          enrollmentId: e.id,
          enrollmentProvenance: existing ? 'REUSED' : 'CREATED',
          membershipProvenance: membership ? 'REUSED' : 'CREATED',
          revision: randomUUID(),
        },
      });
      await schoolAudit(
        tx,
        this.actorId,
        'SchoolApplicationApproved',
        batchId,
        {
          applicationId: a.id,
          enrollment: existing ? 'REUSED' : 'CREATED',
          membership: membership ? 'REUSED' : 'CREATED',
          sponsorshipId: s.id,
        },
      );
    });
  }
}

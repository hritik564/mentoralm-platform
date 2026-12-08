import 'server-only';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { requireAdminPermission } from '../auth/admin-policy';
import { academicTransaction } from '../lms/completion';
import { applyLmsAccessChange } from '../lms/access-admin';
import { enrollmentAccessWhere } from '../lms/enrollment-access';
import { StudentError } from '../student/errors';
import { batchRegistrationEnabled } from '../platform/batch-registration';
import { adminHandle, adminId } from './handles';
import { lockBatch } from './operations';
import type { Directory } from './directory';
import { parseInput } from './validation';

const ref = z.string().regex(/^[a-zA-Z0-9_-]{35,500}$/);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const csvMaxBytes = 60_000;
const csvMaxRows = 100;

function rosterKey() {
  const value = process.env.BATCH_ROSTER_HMAC_KEY || '';
  if (Buffer.byteLength(value) < 32) throw new StudentError('UNAVAILABLE');
  return value;
}

export function normalizedEmailDigest(value: string) {
  const email = value.trim().normalize('NFKC').toLowerCase();
  if (email.length > 254 || !emailPattern.test(email))
    throw new StudentError('INVALID_INPUT');
  return createHmac('sha256', rosterKey())
    .update(`mentoralm:batch-roster:v1:${email}`)
    .digest('hex');
}

export function registrationTokenDigest(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new StudentError('NOT_FOUND');
  return createHash('sha256')
    .update(`mentoralm:batch-registration:v1:${token}`)
    .digest('hex');
}

type CsvRow = { line: number; email: string; issue: string | null };

/** Strict bounded CSV reader for the single email column; quoted commas remain safe. */
function parseRosterCsv(value: string): CsvRow[] {
  if (!value || Buffer.byteLength(value, 'utf8') > csvMaxBytes)
    throw new StudentError('INVALID_INPUT');
  const records: string[][] = [];
  let row: string[] = [],
    cell = '',
    quoted = false;
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (quoted) {
      if (char === '"' && value[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell.length === 0) quoted = true;
    else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && value[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((part) => part.trim())) records.push(row);
      row = [];
      cell = '';
    } else cell += char;
    if (cell.length > 1000) throw new StudentError('INVALID_INPUT');
  }
  if (quoted) throw new StudentError('INVALID_INPUT');
  row.push(cell);
  if (row.some((part) => part.trim())) records.push(row);
  const header = records.shift()?.map((part) => part.trim().toLowerCase());
  if (!header || header.length !== 1 || header[0] !== 'email')
    throw new StudentError('INVALID_INPUT');
  if (records.length === 0 || records.length > csvMaxRows)
    throw new StudentError('INVALID_INPUT');
  const seen = new Set<string>();
  return records.map((parts, index) => {
    const raw = parts[0]?.trim() || '';
    const email = raw.normalize('NFKC').toLowerCase();
    let issue: string | null = null;
    if (parts.length !== 1) issue = 'Expected one email column.';
    else if (email.length > 254 || !emailPattern.test(email))
      issue = 'Enter a valid email address.';
    else if (seen.has(email)) issue = 'Duplicate email in this file.';
    seen.add(email);
    return { line: index + 2, email: raw, issue };
  });
}

type VerifiedIdentity = {
  clerkUserId: string;
  email: string;
  verified: boolean;
  active: boolean;
};

async function resolveRoster(
  batchId: string,
  rows: CsvRow[],
  db: PrismaClient,
  directory: Directory,
) {
  const valid = rows.filter((row) => !row.issue);
  if (!directory.matchVerifiedEmails) throw new StudentError('UNAVAILABLE');
  const identities = await directory.matchVerifiedEmails(
    valid.map((row) => row.email),
  );
  const users = await db.user.findMany({
    where: {
      clerkUserId: {
        in: [...identities.values()].map((user) => user.clerkUserId),
      },
      role: 'STUDENT',
      studentId: { not: null },
    },
    select: { id: true, clerkUserId: true, lmsAccessOverride: true },
  });
  const byClerk = new Map(users.map((user) => [user.clerkUserId, user]));
  const batch = await db.batch.findUnique({
    where: { id: batchId },
    select: { courseId: true },
  });
  const marketplaceCourse = batch?.courseId
    ? await db.marketplaceOffering.findFirst({
        where: { courseId: batch.courseId, lmsEnabled: true },
        select: { id: true },
      })
    : null;
  return rows.map((row) => {
    if (row.issue) return { ...row, disposition: 'INVALID', userId: null };
    const identity: VerifiedIdentity | undefined = identities.get(
      row.email.trim().normalize('NFKC').toLowerCase(),
    );
    const user = identity && byClerk.get(identity.clerkUserId);
    if (!identity?.verified || !identity.active)
      return { ...row, disposition: 'PENDING_CLAIM', userId: null };
    if (!user || user.lmsAccessOverride === 'DISABLED')
      return { ...row, disposition: 'PENDING_CLAIM', userId: null };
    if (marketplaceCourse) {
      // A preapproved roster can never substitute for a configured commercial grant.
      return {
        ...row,
        disposition: 'PENDING_CLAIM',
        issue:
          'Course purchase or sponsor authorization is required before admission.',
        userId: null,
      };
    }
    return {
      ...row,
      disposition: 'EXISTING_VERIFIED_STUDENT',
      userId: user.id,
    };
  });
}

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
  registrationClaim = false,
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
    where: {
      userId_courseId: { userId, courseId: batch.courseId! },
    },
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
    // Admin Batch admission must never replace a configured Marketplace purchase gate.
    if (hasMarketplaceLmsOffering) throw new StudentError('CONFLICT');
    if (registrationClaim)
      await tx.enrollment.create({
        data: { userId, courseId: batch.courseId!, status: 'ENROLLED' },
      });
    else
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
    if (batch.seatLimit !== null) {
      const count = await tx.batchMembership.count({
        where: {
          batchId,
          status: 'ACTIVE',
          joinedAt: { lte: now },
          OR: [{ leftAt: null }, { leftAt: { gt: now } }],
        },
      });
      if (count >= batch.seatLimit) throw new StudentError('CONFLICT');
    }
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

  async authorizeSchoolBatch(batchRef: string, value: unknown) {
    if (!batchRegistrationEnabled()) throw new StudentError('UNAVAILABLE');
    const batchId = parseRef(batchRef, 'batch');
    const input = parseInput(
      z
        .object({
          representativeName: z.string().trim().min(2).max(120),
          representativeRole: z.string().trim().min(2).max(100),
          externalReference: z
            .string()
            .trim()
            .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{2,119}$/),
          policyVersion: z.string().trim().min(1).max(120),
          expiresAt: z.coerce.date(),
          representativeVerified: z.literal(true),
          guardianRecordsConfirmed: z.literal(true),
        })
        .strict(),
      value,
    );
    const now = this.now();
    if (
      input.expiresAt <= now ||
      input.expiresAt > new Date(now.getTime() + 366 * 86400000)
    )
      throw new StudentError('INVALID_INPUT');
    return academicTransaction(this.db, async (tx) => {
      await this.authorize(tx, batchId);
      const batch = await tx.batch.findUnique({
        where: { id: batchId },
        select: { schoolName: true, courseId: true },
      });
      if (!batch?.schoolName?.trim() || !batch.courseId)
        throw new StudentError('CONFLICT');
      if (
        await tx.schoolBatchAdmissionAuthorization.findUnique({
          where: { externalReference: input.externalReference },
        })
      )
        throw new StudentError('CONFLICT');
      const previousAuthorizations =
        await tx.schoolBatchAdmissionAuthorization.findMany({
          where: { batchId, revokedAt: null },
          select: { id: true },
        });
      for (const previous of previousAuthorizations) {
        await tx.schoolBatchAdmissionAuthorization.update({
          where: { id: previous.id },
          data: { revokedAt: now, revision: randomUUID() },
        });
        await tx.batchRegistrationLink.updateMany({
          where: {
            batchId,
            schoolAuthorizationId: previous.id,
            revokedAt: null,
          },
          data: { revokedAt: now },
        });
      }
      const record = await tx.schoolBatchAdmissionAuthorization.create({
        data: {
          batchId,
          schoolName: batch.schoolName.trim(),
          representativeName: input.representativeName,
          representativeRole: input.representativeRole,
          externalReference: input.externalReference,
          policyVersion: input.policyVersion,
          representativeVerifiedAt: now,
          guardianRecordsConfirmedAt: now,
          verifiedById: this.actorId,
          expiresAt: input.expiresAt,
          createdAt: now,
        },
      });
      await tx.academicAudit.create({
        data: {
          actorId: this.actorId,
          action: 'SchoolBatchAdmissionAuthorized',
          targetId: batchId,
          details: {
            authorizationId: record.id,
            supersededAuthorizationIds: previousAuthorizations.map(
              ({ id }) => id,
            ),
            policyVersion: record.policyVersion,
            expiresAt: record.expiresAt.toISOString(),
          },
        },
      });
      return {
        ref: adminHandle('school-admission', record.id),
        revision: record.revision,
        expiresAt: record.expiresAt.toISOString(),
      };
    });
  }

  async revokeSchoolBatchAuthorization(
    batchRef: string,
    authorizationId: string,
    revision: unknown,
  ) {
    const batchId = parseRef(batchRef, 'batch');
    const expectedRevision = parseInput(z.uuid(), revision);
    return academicTransaction(this.db, async (tx) => {
      await this.authorize(tx, batchId);
      const current = await tx.schoolBatchAdmissionAuthorization.findFirst({
        where: { id: authorizationId, batchId, revision: expectedRevision },
      });
      if (!current) throw new StudentError('CONFLICT');
      await tx.schoolBatchAdmissionAuthorization.update({
        where: { id: current.id },
        data: { revokedAt: this.now(), revision: randomUUID() },
      });
      await tx.batchRegistrationLink.updateMany({
        where: { batchId, schoolAuthorizationId: current.id, revokedAt: null },
        data: { revokedAt: this.now() },
      });
      await tx.academicAudit.create({
        data: {
          actorId: this.actorId,
          action: 'SchoolBatchAdmissionAuthorizationRevoked',
          targetId: batchId,
          details: { authorizationId: current.id },
        },
      });
      return { revoked: true };
    });
  }

  async addExisting(batchRef: string, userRefs: unknown) {
    const batchId = parseRef(batchRef, 'batch');
    const refs = z.array(ref).min(1).max(100).parse(userRefs);
    const userIds = [
      ...new Set(refs.map((value) => parseRef(value, 'student'))),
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

  async previewCsv(batchRef: string, csv: unknown) {
    if (!batchRegistrationEnabled()) throw new StudentError('UNAVAILABLE');
    const batchId = parseRef(batchRef, 'batch');
    const text = z.string().max(csvMaxBytes).parse(csv);
    await this.authorizeRead(batchId);
    return resolveRoster(
      batchId,
      parseRosterCsv(text),
      this.db,
      this.directory,
    );
  }

  async confirmCsv(batchRef: string, csv: unknown) {
    if (!batchRegistrationEnabled()) throw new StudentError('UNAVAILABLE');
    const batchId = parseRef(batchRef, 'batch');
    const text = z.string().max(csvMaxBytes).parse(csv);
    const rows = await resolveRoster(
      batchId,
      parseRosterCsv(text),
      this.db,
      this.directory,
    );
    if (rows.some((row) => row.disposition === 'INVALID'))
      throw new StudentError('INVALID_INPUT');
    const result = await academicTransaction(this.db, async (tx) => {
      await this.authorize(tx, batchId);
      const schoolAuthorization =
        await tx.schoolBatchAdmissionAuthorization.findFirst({
          where: {
            batchId,
            revokedAt: null,
            expiresAt: { gt: this.now() },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        });
      if (!schoolAuthorization) throw new StudentError('CONFLICT');
      let enrolled = 0,
        pending = 0,
        reused = 0,
        changed = false;
      for (const row of rows) {
        const digest = normalizedEmailDigest(row.email),
          existing = await tx.batchRosterEntry.findUnique({
            where: { batchId_emailDigest: { batchId, emailDigest: digest } },
          });
        if (existing?.status === 'REVOKED') throw new StudentError('CONFLICT');
        if (row.userId) {
          const status = await enrollOne(
            tx,
            this.actorId,
            batchId,
            row.userId,
            this.now(),
          );
          await tx.batchRosterEntry.upsert({
            where: { batchId_emailDigest: { batchId, emailDigest: digest } },
            create: {
              batchId,
              emailDigest: digest,
              schoolAuthorizationId: schoolAuthorization.id,
              status: 'ENROLLED',
              userId: row.userId,
              importedById: this.actorId,
              claimedAt: this.now(),
              enrolledAt: this.now(),
            },
            update: {
              schoolAuthorizationId: schoolAuthorization.id,
              status: 'ENROLLED',
              userId: row.userId,
              claimedAt: existing?.claimedAt || this.now(),
              enrolledAt: existing?.enrolledAt || this.now(),
            },
          });
          if (status.membership === 'CREATED') enrolled++;
          else reused++;
          if (
            !existing ||
            status.membership === 'CREATED' ||
            status.enrollment === 'CREATED'
          )
            changed = true;
        } else {
          await tx.batchRosterEntry.upsert({
            where: { batchId_emailDigest: { batchId, emailDigest: digest } },
            create: {
              batchId,
              emailDigest: digest,
              schoolAuthorizationId: schoolAuthorization.id,
              importedById: this.actorId,
            },
            update: { schoolAuthorizationId: schoolAuthorization.id },
          });
          pending++;
          if (!existing) changed = true;
        }
      }
      if (changed)
        await tx.academicAudit.create({
          data: {
            actorId: this.actorId,
            action: 'BatchRosterImported',
            targetId: batchId,
            details: {
              rows: rows.length,
              enrolled,
              pending,
              reused,
              schoolAuthorizationId: schoolAuthorization.id,
            },
          },
        });
      return { rows: rows.length, enrolled, pending, reused };
    });
    return result;
  }

  async createLink(
    batchRef: string,
    modeValue: unknown,
    expiresAtValue: unknown,
  ) {
    const batchId = parseRef(batchRef, 'batch'),
      mode = z.enum(['ENROLLMENT_CODE', 'ROSTER_MATCH']).parse(modeValue),
      expiresAt = z.coerce.date().parse(expiresAtValue),
      now = this.now();
    if (!batchRegistrationEnabled()) throw new StudentError('UNAVAILABLE');
    if (expiresAt <= now || expiresAt > new Date(now.getTime() + 90 * 86400000))
      throw new StudentError('INVALID_INPUT');
    if (mode !== 'ROSTER_MATCH') throw new StudentError('CONFLICT');
    const token = randomBytes(32).toString('base64url');
    const code = null;
    const digest = registrationTokenDigest(token),
      eligibilityDigest = null;
    await academicTransaction(this.db, async (tx) => {
      await this.authorize(tx, batchId);
      const schoolAuthorization =
        await tx.schoolBatchAdmissionAuthorization.findFirst({
          where: { batchId, revokedAt: null, expiresAt: { gt: now } },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        });
      if (!schoolAuthorization) throw new StudentError('CONFLICT');
      const entries = await tx.batchRosterEntry.count({
        where: {
          batchId,
          schoolAuthorizationId: schoolAuthorization.id,
          status: 'PENDING_CLAIM',
        },
      });
      if (!entries) throw new StudentError('CONFLICT');
      const previous = await tx.batchRegistrationLink.findUnique({
        where: { batchId },
      });
      const link = await tx.batchRegistrationLink.upsert({
        where: { batchId },
        create: {
          batchId,
          schoolAuthorizationId: schoolAuthorization.id,
          mode,
          tokenDigest: digest,
          codeDigest: eligibilityDigest,
          createdById: this.actorId,
          expiresAt,
        },
        update: {
          mode,
          schoolAuthorizationId: schoolAuthorization.id,
          tokenDigest: digest,
          codeDigest: eligibilityDigest,
          createdById: this.actorId,
          expiresAt,
          revokedAt: null,
          usedCount: 0,
        },
      });
      await tx.academicAudit.create({
        data: {
          actorId: this.actorId,
          action: previous
            ? 'BatchRegistrationLinkRotated'
            : 'BatchRegistrationLinkCreated',
          targetId: batchId,
          details: {
            linkId: link.id,
            mode,
            expiresAt: expiresAt.toISOString(),
            schoolAuthorizationId: schoolAuthorization.id,
          },
        },
      });
    });
    return {
      path: `/batch-register/${token}`,
      code,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async revokeLink(batchRef: string) {
    const batchId = parseRef(batchRef, 'batch');
    return academicTransaction(this.db, async (tx) => {
      await this.authorize(tx, batchId);
      const link = await tx.batchRegistrationLink.findUnique({
        where: { batchId },
      });
      if (!link || link.revokedAt) return { revoked: false };
      await tx.batchRegistrationLink.update({
        where: { batchId },
        data: { revokedAt: this.now() },
      });
      await tx.academicAudit.create({
        data: {
          actorId: this.actorId,
          action: 'BatchRegistrationLinkRevoked',
          targetId: batchId,
          details: { linkId: link.id, usedCount: link.usedCount },
        },
      });
      return { revoked: true };
    });
  }

  async summary(batchRef: string) {
    const batchId = parseRef(batchRef, 'batch');
    await this.authorizeRead(batchId);
    const [batch, link, pending, enrolled, schoolAuthorization] =
      await Promise.all([
        this.db.batch.findUniqueOrThrow({
          where: { id: batchId },
          select: {
            seatLimit: true,
            status: true,
            startsAt: true,
            endsAt: true,
            lmsAccessEnabled: true,
            schoolName: true,
            course: { select: { published: true } },
            _count: {
              select: { memberships: { where: { status: 'ACTIVE' } } },
            },
          },
        }),
        this.db.batchRegistrationLink.findUnique({
          where: { batchId },
          select: {
            mode: true,
            expiresAt: true,
            revokedAt: true,
            usedCount: true,
          },
        }),
        this.db.batchRosterEntry.count({
          where: { batchId, status: 'PENDING_CLAIM' },
        }),
        this.db.batchRosterEntry.count({
          where: { batchId, status: 'ENROLLED' },
        }),
        this.db.schoolBatchAdmissionAuthorization.findFirst({
          where: { batchId },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          select: {
            id: true,
            revision: true,
            schoolName: true,
            representativeName: true,
            representativeRole: true,
            externalReference: true,
            policyVersion: true,
            expiresAt: true,
            revokedAt: true,
            representativeVerifiedAt: true,
            guardianRecordsConfirmedAt: true,
          },
        }),
      ]);
    return {
      seatLimit: batch.seatLimit,
      membershipCount: batch._count.memberships,
      lmsAccessEnabled: batch.lmsAccessEnabled,
      schoolName: batch.schoolName,
      schoolAuthorization: schoolAuthorization
        ? {
            ref: adminHandle('school-admission', schoolAuthorization.id),
            revision: schoolAuthorization.revision,
            schoolName: schoolAuthorization.schoolName,
            representativeName: schoolAuthorization.representativeName,
            representativeRole: schoolAuthorization.representativeRole,
            externalReference: schoolAuthorization.externalReference,
            policyVersion: schoolAuthorization.policyVersion,
            expiresAt: schoolAuthorization.expiresAt.toISOString(),
            revoked: !!schoolAuthorization.revokedAt,
            representativeVerified:
              !!schoolAuthorization.representativeVerifiedAt,
            guardianRecordsConfirmed:
              !!schoolAuthorization.guardianRecordsConfirmedAt,
            active:
              !schoolAuthorization.revokedAt &&
              schoolAuthorization.expiresAt > this.now() &&
              !!schoolAuthorization.representativeVerifiedAt &&
              !!schoolAuthorization.guardianRecordsConfirmedAt,
          }
        : null,
      coursePublished: batch.course?.published || false,
      admissionReady:
        !!schoolAuthorization &&
        !schoolAuthorization.revokedAt &&
        schoolAuthorization.expiresAt > this.now() &&
        batch.status === 'ACTIVE' &&
        batch.lmsAccessEnabled &&
        !!batch.course?.published &&
        (!batch.startsAt || batch.startsAt <= this.now()) &&
        (!batch.endsAt || batch.endsAt > this.now()),
      pendingRoster: pending,
      rosterEnrolled: enrolled,
      link: link
        ? {
            mode: link.mode,
            expiresAt: link.expiresAt.toISOString(),
            revoked: !!link.revokedAt,
            usedCount: link.usedCount,
          }
        : null,
    };
  }

  async verifyLink(tokenValue: string, now = this.now()) {
    if (!batchRegistrationEnabled()) throw new StudentError('NOT_FOUND');
    const tokenDigest = registrationTokenDigest(tokenValue),
      link = await this.db.batchRegistrationLink.findFirst({
        where: { tokenDigest, revokedAt: null, expiresAt: { gt: now } },
        select: { batchId: true, mode: true },
      });
    if (!link) throw new StudentError('NOT_FOUND');
    return { mode: link.mode };
  }

  /** Token-authorized read-only summary for the branded student join page. */
  async registrationPreview(tokenValue: string, now = this.now()) {
    if (!batchRegistrationEnabled()) throw new StudentError('NOT_FOUND');
    const tokenDigest = registrationTokenDigest(tokenValue);
    const link = await this.db.batchRegistrationLink.findFirst({
      where: { tokenDigest, revokedAt: null, expiresAt: { gt: now } },
      select: {
        mode: true,
        expiresAt: true,
        schoolAuthorizationId: true,
        schoolAuthorization: {
          select: {
            expiresAt: true,
            revokedAt: true,
            representativeVerifiedAt: true,
            guardianRecordsConfirmedAt: true,
          },
        },
        batch: {
          select: {
            name: true,
            code: true,
            status: true,
            lmsAccessEnabled: true,
            startsAt: true,
            endsAt: true,
            seatLimit: true,
            course: { select: { title: true, published: true } },
            _count: {
              select: { memberships: { where: { status: 'ACTIVE' } } },
            },
          },
        },
      },
    });
    const course = link?.batch.course;
    if (!link || !course) throw new StudentError('NOT_FOUND');
    const batch = link.batch;
    const available =
      link.mode === 'ROSTER_MATCH' &&
      !!link.schoolAuthorizationId &&
      !!link.schoolAuthorization &&
      !link.schoolAuthorization.revokedAt &&
      link.schoolAuthorization.expiresAt > now &&
      !!link.schoolAuthorization.representativeVerifiedAt &&
      !!link.schoolAuthorization.guardianRecordsConfirmedAt &&
      batch.status === 'ACTIVE' &&
      batch.lmsAccessEnabled &&
      course.published &&
      (!batch.startsAt || batch.startsAt <= now) &&
      (!batch.endsAt || batch.endsAt > now) &&
      (batch.seatLimit === null || batch._count.memberships < batch.seatLimit);
    return {
      batchName: batch.name,
      courseTitle: course.title,
      eligibilityMode: link.mode,
      codeRequired: false,
      expiresAt: link.expiresAt.toISOString(),
      available,
    };
  }

  async claim(
    tokenValue: string,
    input: {
      clerkUserId: string;
      email: string;
      emailVerified: boolean;
      code?: string;
    },
  ) {
    if (!batchRegistrationEnabled()) throw new StudentError('UNAVAILABLE');
    const tokenDigest = registrationTokenDigest(tokenValue),
      emailDigest = normalizedEmailDigest(input.email),
      now = this.now();
    if (!input.emailVerified || !input.clerkUserId)
      throw new StudentError('FORBIDDEN');
    const preflight = await this.db.batchRegistrationLink.findFirst({
      where: { tokenDigest, revokedAt: null, expiresAt: { gt: now } },
      select: { batchId: true, mode: true, schoolAuthorizationId: true },
    });
    if (
      !preflight ||
      preflight.mode !== 'ROSTER_MATCH' ||
      !preflight.schoolAuthorizationId
    )
      throw new StudentError('NOT_FOUND');
    if (input.code !== undefined) throw new StudentError('NOT_FOUND');
    return academicTransaction(this.db, async (tx) => {
      await lockBatch(tx, preflight.batchId);
      const link = await tx.batchRegistrationLink.findFirst({
        where: {
          tokenDigest,
          batchId: preflight.batchId,
          revokedAt: null,
          expiresAt: { gt: now },
        },
      });
      if (!link) throw new StudentError('NOT_FOUND');
      if (link.mode !== 'ROSTER_MATCH' || !link.schoolAuthorizationId)
        throw new StudentError('NOT_FOUND');
      const schoolAuthorization =
        await tx.schoolBatchAdmissionAuthorization.findFirst({
          where: {
            id: link.schoolAuthorizationId,
            batchId: link.batchId,
            revokedAt: null,
            expiresAt: { gt: now },
          },
        });
      if (!schoolAuthorization) throw new StudentError('NOT_FOUND');
      await requireBatchAccess(tx, link.batchId, now);
      // Check Batch-specific eligibility before the canonical student upsert so
      // an invalid or forwarded link cannot create a local student identity.
      const roster =
        link.mode === 'ROSTER_MATCH'
          ? await tx.batchRosterEntry.findUnique({
              where: {
                batchId_emailDigest: { batchId: link.batchId, emailDigest },
              },
            })
          : null;
      if (
        !roster ||
        roster.status === 'REVOKED' ||
        roster.schoolAuthorizationId !== schoolAuthorization.id
      )
        throw new StudentError('NOT_FOUND');
      const user = await tx.user.upsert({
        where: { clerkUserId: input.clerkUserId },
        create: { clerkUserId: input.clerkUserId },
        update: {},
        select: {
          id: true,
          role: true,
          studentId: true,
          lmsAccessOverride: true,
        },
      });
      if (
        user.role !== 'STUDENT' ||
        !user.studentId ||
        user.lmsAccessOverride === 'DISABLED'
      )
        throw new StudentError('FORBIDDEN');
      if (link.mode === 'ROSTER_MATCH') {
        if (!roster || (roster.userId && roster.userId !== user.id))
          throw new StudentError('NOT_FOUND');
        if (roster.status === 'ENROLLED' && roster.userId === user.id)
          return { enrolled: true, reused: true };
        const admission = await enrollOne(
          tx,
          user.id,
          link.batchId,
          user.id,
          now,
          true,
        );
        await tx.batchRosterEntry.update({
          where: { id: roster.id },
          data: {
            status: 'ENROLLED',
            userId: user.id,
            claimedAt: now,
            enrolledAt: now,
          },
        });
        await tx.batchRegistrationLink.update({
          where: { id: link.id },
          data: { usedCount: { increment: 1 } },
        });
        if (
          admission.membership === 'CREATED' ||
          admission.enrollment === 'CREATED'
        )
          await tx.academicAudit.create({
            data: {
              actorId: user.id,
              action: 'BatchRegistrationClaimed',
              targetId: link.batchId,
              details: {
                mode: link.mode,
                enrollment: admission.enrollment,
                membership: admission.membership,
              },
            },
          });
      } else {
        const admission = await enrollOne(
          tx,
          user.id,
          link.batchId,
          user.id,
          now,
          true,
        );
        const reused =
          admission.membership === 'REUSED' &&
          admission.enrollment === 'REUSED';
        if (admission.membership === 'CREATED')
          await tx.batchRegistrationLink.update({
            where: { id: link.id },
            data: { usedCount: { increment: 1 } },
          });
        if (!reused)
          await tx.academicAudit.create({
            data: {
              actorId: user.id,
              action: 'BatchRegistrationClaimed',
              targetId: link.batchId,
              details: {
                mode: link.mode,
                enrollment: admission.enrollment,
                membership: admission.membership,
              },
            },
          });
        return { enrolled: true, reused };
      }
      return { enrolled: true, reused: false };
    });
  }

  private async authorizeRead(batchId: string) {
    await requireAdminPermission(this.db, this.actorId, 'BATCHES_MANAGE');
    await requireAdminPermission(this.db, this.actorId, 'STUDENTS_MANAGE');
    await this.db.batch.findUniqueOrThrow({
      where: { id: batchId },
      select: { id: true },
    });
  }
}

function parseRef(value: string, kind: 'batch' | 'student') {
  return adminId(kind, value);
}

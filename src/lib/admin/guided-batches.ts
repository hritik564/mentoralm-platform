import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import {
  requireAdminPermission,
  adminCapabilities,
} from '../auth/admin-policy';
import { academicTransaction } from '../lms/completion';
import { enrollmentAccessWhere } from '../lms/enrollment-access';
import { zonedInstant } from '../lms/live-policy';
import { StudentError } from '../student/errors';
import { parseInput } from './validation';
import { persistBatch, persistBatchInstructor, lockBatch } from './operations';
import { adminHandle as h } from './handles';
import type { Directory } from './directory';
const text = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .refine((v) => !/[<>]/.test(v) && [...v].every((c) => c.charCodeAt(0) >= 32));
const metadata = z
  .object({
    schoolName: text,
    name: text,
    code: z.string().regex(/^[A-Z0-9][A-Z0-9_-]{2,39}$/),
    status: z.enum(['PLANNED', 'ACTIVE', 'COMPLETED', 'ARCHIVED']),
    timezone: z.string().min(1).max(100),
    localStart: z.string().length(16),
    localEnd: z.string().length(16),
    revision: z.uuid().nullable(),
    instructorIds: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,100}$/)).max(20),
  })
  .strict();
function paging(q: Record<string, string | undefined>) {
  if (Object.keys(q).some((k) => !['page', 'q', 'status'].includes(k)))
    throw new StudentError('INVALID_INPUT');
  const page = Number(q.page || 1),
    search = (q.q || '').trim(),
    status = q.status || '';
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 10000 ||
    search.length > 100 ||
    !['', 'PLANNED', 'ACTIVE', 'COMPLETED', 'ARCHIVED'].includes(status)
  )
    throw new StudentError('INVALID_INPUT');
  return {
    page,
    search,
    status: status as '' | 'PLANNED' | 'ACTIVE' | 'COMPLETED' | 'ARCHIVED',
    skip: (page - 1) * 20,
  };
}
function batchInstant(value: string, timezone: string) {
  try {
    return zonedInstant(value, timezone);
  } catch {
    throw new StudentError('INVALID_INPUT');
  }
}
export class GuidedBatches {
  constructor(
    private db: PrismaClient,
    private actorId: string,
    private directory?: Directory,
  ) {}
  private async context(
    db: PrismaClient | Prisma.TransactionClient,
    courseId: string,
  ) {
    await requireAdminPermission(db, this.actorId, 'BATCHES_MANAGE');
    const course = await db.course.findUnique({
      where: { id: courseId },
      select: {
        id: true,
        title: true,
        programId: true,
        program: { select: { title: true } },
      },
    });
    if (!course) throw new StudentError('NOT_FOUND');
    return course;
  }
  private async owned(
    db: PrismaClient | Prisma.TransactionClient,
    courseId: string,
    batchId: string,
  ) {
    await this.context(db, courseId);
    const b = await db.batch.findFirst({
      where: { id: batchId, courseId, programId: null },
    });
    if (!b) throw new StudentError('NOT_FOUND');
    return b;
  }
  private async names(ids: string[]) {
    const result = new Map<string, { name: string }>();
    if (this.directory) {
      const unique = [...new Set(ids)];
      for (let i = 0; i < unique.length; i += 100) {
        for (const [id, value] of await this.directory.lookup(
          unique.slice(i, i + 100),
        ))
          result.set(id, value);
      }
    }
    return result;
  }
  async list(courseId: string, q: Record<string, string | undefined> = {}) {
    const c = await this.context(this.db, courseId),
      p = paging(q);
    const where: Prisma.BatchWhereInput = {
      courseId,
      programId: null,
      ...(p.status ? { status: p.status } : {}),
      ...(p.search
        ? {
            OR: ['name', 'code', 'schoolName'].map((k) => ({
              [k]: { contains: p.search, mode: 'insensitive' },
            })),
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.batch.findMany({
        where,
        orderBy: { id: 'asc' },
        skip: p.skip,
        take: 20,
        include: {
          _count: {
            select: {
              instructors: true,
              memberships: { where: { status: 'ACTIVE' } },
            },
          },
          sessions: {
            where: { status: 'SCHEDULED', endsAt: { gt: new Date() } },
            orderBy: { startsAt: 'asc' },
            take: 1,
            select: { title: true, startsAt: true },
          },
        },
      }),
      this.db.batch.count({ where }),
    ]);
    const enrolled = new Map(
      await Promise.all(
        rows.map(
          async (b) =>
            [
              b.id,
              await this.db.batchMembership.count({
                where: {
                  batchId: b.id,
                  status: 'ACTIVE',
                  student: {
                    enrollments: {
                      some: { courseId, ...enrollmentAccessWhere() },
                    },
                  },
                },
              }),
            ] as const,
        ),
      ),
    );
    await this.context(this.db, courseId);
    return {
      courseRef: h('course', c.id),
      courseTitle: c.title,
      programTitle: c.program?.title || null,
      page: p.page,
      total,
      rows: rows.map((b) => ({
        ref: h('batch', b.id),
        name: b.name,
        code: b.code,
        school: b.schoolName,
        timezone: b.timezone,
        startsAt: b.startsAt?.toISOString() || null,
        endsAt: b.endsAt?.toISOString() || null,
        status: b.status,
        instructors: b._count.instructors,
        students: b._count.memberships,
        enrolled: enrolled.get(b.id) || 0,
        access: b.lmsAccessEnabled,
        next: b.sessions[0]
          ? {
              title: b.sessions[0].title,
              startsAt: b.sessions[0].startsAt.toISOString(),
            }
          : null,
      })),
    };
  }
  async view(
    courseId: string,
    batchId: string,
    q: Record<string, string | undefined> = {},
  ) {
    const { sessions: sessionFilter = 'ALL', ...query } = q;
    if (!['ALL', 'UPCOMING', 'HISTORY'].includes(sessionFilter))
      throw new StudentError('INVALID_INPUT');
    const sessionWhere: Prisma.BatchSessionWhereInput = {
      batchId,
      ...(sessionFilter === 'UPCOMING'
        ? { status: 'SCHEDULED', endsAt: { gt: new Date() } }
        : sessionFilter === 'HISTORY'
          ? { OR: [{ status: 'HELD' }, { endsAt: { lte: new Date() } }] }
          : {}),
    };
    const b = await this.owned(this.db, courseId, batchId),
      p = paging(query),
      permissions = (await adminCapabilities(this.db, this.actorId))
        .permissions;
    const c = await this.context(this.db, courseId);
    const [teachers, rows, total, count, enrolled, affected] =
      await Promise.all([
        this.db.batchInstructor.findMany({
          where: { batchId },
          orderBy: { instructorId: 'asc' },
          include: { instructor: { select: { clerkUserId: true } } },
        }),
        this.db.batchSession.findMany({
          where: sessionWhere,
          orderBy: [
            { startsAt: sessionFilter === 'UPCOMING' ? 'asc' : 'desc' },
            { id: 'asc' },
          ],
          take: 20,
          skip: p.skip,
          select: {
            id: true,
            title: true,
            startsAt: true,
            endsAt: true,
            status: true,
            instructorId: true,
            item: { select: { sectionId: true } },
            liveAccess: { select: { publishedAt: true } },
          },
        }),
        this.db.batchSession.count({ where: sessionWhere }),
        this.db.batchMembership.count({ where: { batchId, status: 'ACTIVE' } }),
        this.db.batchMembership.count({
          where: {
            batchId,
            status: 'ACTIVE',
            student: {
              enrollments: { some: { courseId, ...enrollmentAccessWhere() } },
            },
          },
        }),
        this.db.batchSession.groupBy({
          by: ['instructorId'],
          where: { batchId, status: 'SCHEDULED', endsAt: { gt: new Date() } },
          _count: { _all: true },
        }),
      ]);
    const names = await this.names(
      teachers.map((t) => t.instructor.clerkUserId),
    );
    await this.owned(this.db, courseId, batchId);
    const academic = permissions.includes('ACADEMICS_MANAGE');
    const sections = academic
      ? await this.db.section.findMany({
          where: { courseId },
          orderBy: [{ position: 'asc' }, { id: 'asc' }],
          select: { id: true, title: true },
        })
      : [];
    // Recheck both capabilities after asynchronous identity I/O; never leak stale privilege.
    const fresh = await adminCapabilities(this.db, this.actorId);
    if (
      !fresh.permissions.includes('BATCHES_MANAGE') ||
      (academic && !fresh.permissions.includes('ACADEMICS_MANAGE'))
    )
      throw new StudentError('FORBIDDEN');
    return {
      ref: h('batch', b.id),
      courseRef: h('course', c.id),
      courseTitle: c.title,
      programTitle: c.program?.title || null,
      name: b.name,
      code: b.code,
      schoolName: b.schoolName,
      timezone: b.timezone,
      revision: b.managementRevision,
      status: b.status,
      startsAt: b.startsAt?.toISOString() || null,
      endsAt: b.endsAt?.toISOString() || null,
      access: b.lmsAccessEnabled,
      students: count,
      enrolled,
      canStudents: fresh.permissions.includes('STUDENTS_MANAGE'),
      canSchedule: academic,
      sections: sections.map((s) => ({
        ref: h('section', s.id),
        title: s.title,
      })),
      instructors: teachers.map((t) => ({
        ref: h('instructor', t.instructorId),
        upcoming:
          affected.find((a) => a.instructorId === t.instructorId)?._count
            ._all || 0,
        name:
          names.get(t.instructor.clerkUserId)?.name ||
          'Instructor identity unavailable',
      })),
      sessions: {
        page: p.page,
        total,
        rows: rows.map((s) => ({
          ref: h('session', s.id),
          title: s.title,
          startsAt: s.startsAt.toISOString(),
          endsAt: s.endsAt.toISOString(),
          status: s.status,
          instructorRef: s.instructorId
            ? h('instructor', s.instructorId)
            : null,
          sectionRef: s.item ? h('section', s.item.sectionId) : null,
          guided: !!s.liveAccess,
          published: !!s.liveAccess?.publishedAt,
        })),
      },
      readiness: {
        registration: 'NOT_AVAILABLE_IN_SPRINT_03',
        instructorCoverage: teachers.length > 0,
        dates: !!b.startsAt && !!b.endsAt,
        school: !!b.schoolName,
        timezone: !!b.timezone,
      },
    };
  }
  async instructors(
    courseId: string,
    q: Record<string, string | undefined> = {},
  ) {
    await this.context(this.db, courseId);
    const p = paging(q);
    const ids =
      p.search && this.directory ? await this.directory.search(p.search) : [];
    const where = {
      role: 'INSTRUCTOR' as const,
      ...(p.search ? { clerkUserId: { in: ids } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.user.findMany({
        where,
        orderBy: { id: 'asc' },
        take: 20,
        skip: p.skip,
        select: { id: true, clerkUserId: true },
      }),
      this.db.user.count({ where }),
    ]);
    const names = await this.names(rows.map((r) => r.clerkUserId));
    await this.context(this.db, courseId);
    return {
      page: p.page,
      total,
      rows: rows.map((r) => ({
        ref: h('instructor', r.id),
        name:
          names.get(r.clerkUserId)?.name || 'Instructor identity unavailable',
      })),
    };
  }
  async students(
    courseId: string,
    batchId: string,
    q: Record<string, string | undefined> = {},
  ) {
    await this.owned(this.db, courseId, batchId);
    await requireAdminPermission(this.db, this.actorId, 'STUDENTS_MANAGE');
    const p = paging(q);
    const where = {
      batchId,
      ...(p.search
        ? {
            student: {
              studentId: { contains: p.search, mode: 'insensitive' as const },
            },
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.batchMembership.findMany({
        where,
        orderBy: { id: 'asc' },
        take: 20,
        skip: p.skip,
        select: {
          status: true,
          student: {
            select: {
              id: true,
              studentId: true,
              clerkUserId: true,
              enrollments: { where: { courseId }, select: { status: true } },
            },
          },
        },
      }),
      this.db.batchMembership.count({ where }),
    ]);
    const names = await this.names(rows.map((r) => r.student.clerkUserId));
    await this.owned(this.db, courseId, batchId);
    await requireAdminPermission(this.db, this.actorId, 'STUDENTS_MANAGE');
    return {
      page: p.page,
      total,
      rows: rows.map((r) => ({
        ref: h('student', r.student.id),
        studentId: r.student.studentId,
        name:
          names.get(r.student.clerkUserId)?.name ||
          'Student identity unavailable',
        membership: r.status,
        enrollment: r.student.enrollments[0]?.status || 'No Course Enrollment',
      })),
    };
  }
  async save(courseId: string, batchId: string | null, input: unknown) {
    const c = parseInput(metadata, input),
      start = batchInstant(c.localStart, c.timezone),
      end = batchInstant(c.localEnd, c.timezone);
    if (
      end <= start ||
      new Set(c.instructorIds).size !== c.instructorIds.length ||
      (!batchId && c.revision !== null)
    )
      throw new StudentError('INVALID_INPUT');
    return academicTransaction(this.db, async (tx) => {
      const course = await this.context(tx, courseId);
      if (!course.programId) throw new StudentError('INVALID_INPUT');
      const old = batchId ? await this.owned(tx, courseId, batchId) : null;
      if (batchId) {
        await lockBatch(tx, batchId);
        if (old!.managementRevision !== c.revision)
          throw new StudentError('CONFLICT');
      }
      const id = await persistBatch(tx, this.actorId, batchId, {
        code: c.code,
        name: c.name,
        status: c.status,
        programId: null,
        courseId,
        startsAt: start.toISOString(),
        endsAt: end.toISOString(),
        lmsAccessEnabled: old?.lmsAccessEnabled || false,
      });
      await tx.batch.update({
        where: { id },
        data: {
          schoolName: c.schoolName,
          timezone: c.timezone,
          managementRevision: randomUUID(),
        },
      });
      // Creation can assign instructors atomically. Editing assignments uses explicit revision-checked actions.
      if (old && c.instructorIds.length)
        throw new StudentError('INVALID_INPUT');
      for (const instructorId of c.instructorIds)
        await persistBatchInstructor(tx, this.actorId, id, {
          instructorId,
          assigned: true,
        });
      await tx.academicAudit.create({
        data: {
          actorId: this.actorId,
          action: 'BatchUpdated',
          targetId: id,
          details: {
            kind: 'SchoolMetadata',
            before: old
              ? { schoolName: old.schoolName, timezone: old.timezone }
              : null,
            after: { schoolName: c.schoolName, timezone: c.timezone },
          },
        },
      });
      return id;
    });
  }
  async assign(courseId: string, batchId: string, input: unknown) {
    const c = parseInput(
      z
        .object({
          revision: z.uuid().nullable(),
          instructorId: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
          assigned: z.boolean(),
        })
        .strict(),
      input,
    );
    return academicTransaction(this.db, async (tx) => {
      await lockBatch(tx, batchId);
      const old = await this.owned(tx, courseId, batchId);
      if (old.managementRevision !== c.revision)
        throw new StudentError('CONFLICT');
      await persistBatchInstructor(tx, this.actorId, batchId, {
        instructorId: c.instructorId,
        assigned: c.assigned,
      });
      return batchId;
    });
  }
}

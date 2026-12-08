import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { requireAdminPermission } from '../auth/admin-policy';
import { academicTransaction } from '../lms/completion';
import { zonedInstant } from '../lms/live-policy';
import { StudentError } from '../student/errors';
import { phase1Availability } from './phase1-deadline';
import { adminHandle as h } from './handles';
import { parseInput } from './validation';
import {
  persistBatch,
  persistBatchInstructor,
  persistBatchSession,
} from './operations';
import type { Directory } from './directory';

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !/[<>]/.test(value));
const batchWizardInput = z
  .object({
    courseId: id,
    name: text(160),
    description: z.string().trim().max(2000).nullable(),
    timezone: z.string().min(1).max(80),
    startsAt: z.string().length(16).nullable(),
    endsAt: z.string().length(16).nullable(),
    seatLimit: z.number().int().min(1).max(10000).nullable().default(null),
    instructorIds: z.array(id).max(20),
    schedules: z
      .array(
        z
          .object({
            sectionId: id,
            localStart: z.string().length(16),
            durationMinutes: z.number().int().min(15).max(600),
            instructorId: id.nullable(),
          })
          .strict(),
      )
      .max(50),
  })
  .strict()
  .superRefine((input, ctx) => {
    if (new Set(input.instructorIds).size !== input.instructorIds.length)
      ctx.addIssue({
        code: 'custom',
        path: ['instructorIds'],
        message: 'Remove duplicate instructors.',
      });
    if (
      new Set(input.schedules.map((schedule) => schedule.sectionId)).size !==
      input.schedules.length
    )
      ctx.addIssue({
        code: 'custom',
        path: ['schedules'],
        message: 'A curriculum Session can be scheduled once per Batch.',
      });
    for (const [index, schedule] of input.schedules.entries())
      if (
        schedule.instructorId &&
        !input.instructorIds.includes(schedule.instructorId)
      )
        ctx.addIssue({
          code: 'custom',
          path: ['schedules', index, 'instructorId'],
          message: 'Assign the instructor to this Batch first.',
        });
  });

function instant(value: string | null, timezone: string) {
  if (!value) return null;
  try {
    return zonedInstant(value, timezone);
  } catch {
    throw new StudentError('INVALID_INPUT');
  }
}

function uniqueCode() {
  return `ML-${randomUUID().replaceAll('-', '').slice(0, 18).toUpperCase()}`;
}

export class AdminPhase1Batches {
  constructor(
    private readonly db: PrismaClient,
    private readonly actorId: string,
    private readonly directory?: Directory,
  ) {}

  private async course(
    db: PrismaClient | Prisma.TransactionClient,
    courseId: string,
  ) {
    await requireAdminPermission(db, this.actorId, 'BATCHES_MANAGE');
    const course = await db.course.findUnique({
      where: { id: courseId },
      select: {
        id: true,
        title: true,
        program: { select: { title: true } },
      },
    });
    if (!course) throw new StudentError('NOT_FOUND');
    return course;
  }

  async workspace(courseId: string) {
    const course = await this.course(this.db, courseId);
    const [sections, batches, instructors] = await Promise.all([
      this.db.section.findMany({
        where: { courseId },
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
        select: { id: true, title: true, description: true, published: true },
      }),
      this.db.batch.findMany({
        where: { courseId, programId: null, schoolName: null },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        include: {
          instructors: { select: { instructorId: true } },
          sessions: {
            orderBy: { startsAt: 'asc' },
            select: {
              title: true,
              sectionId: true,
              startsAt: true,
              endsAt: true,
              liveAccess: { select: { timezone: true } },
              status: true,
              completedAt: true,
              curriculumSession: {
                select: {
                  title: true,
                  items: {
                    where: { type: 'RESOURCE', published: true },
                    select: {
                      published: true,
                      resource: { select: { storageKey: true } },
                    },
                  },
                },
              },
              recording: {
                select: {
                  status: true,
                  readyAt: true,
                  publishedAt: true,
                  cleanupRequestedAt: true,
                },
              },
            },
          },
          _count: { select: { memberships: true } },
        },
      }),
      this.db.user.findMany({
        where: { role: 'INSTRUCTOR' },
        orderBy: { id: 'asc' },
        take: 100,
        select: { id: true, clerkUserId: true },
      }),
    ]);
    const identities = this.directory
      ? await this.directory.lookup(instructors.map((user) => user.clerkUserId))
      : new Map<string, { name: string }>();
    await this.course(this.db, courseId);
    return {
      course: {
        ref: h('course', course.id),
        title: course.title,
        programTitle: course.program?.title || null,
      },
      sections: sections.map((section) => ({
        ref: h('section', section.id),
        title: section.title,
        description: section.description,
        published: section.published,
      })),
      instructors: instructors.map((instructor) => ({
        ref: h('instructor', instructor.id),
        name:
          identities.get(instructor.clerkUserId)?.name ||
          'Instructor identity unavailable',
      })),
      batches: batches.map((batch) => ({
        ref: h('batch', batch.id),
        name: batch.name,
        description: batch.description,
        status: batch.status,
        startsAt: batch.startsAt?.toISOString() || null,
        endsAt: batch.endsAt?.toISOString() || null,
        timezone: batch.timezone,
        seatLimit: batch.seatLimit,
        students: batch._count.memberships,
        instructors: batch.instructors.length,
        schedules: batch.sessions.map((session) => {
          const recordingAvailable =
              session.recording?.status === 'PUBLISHED' &&
              !!session.recording.readyAt &&
              !!session.recording.publishedAt &&
              !session.recording.cleanupRequestedAt,
            pdfAvailable = !!session.curriculumSession?.items.some(
              (item) => item.published && !!item.resource?.storageKey,
            );
          return {
            title: session.title,
            curriculumSession: session.curriculumSession?.title || null,
            startsAt: session.startsAt.toISOString(),
            endsAt: session.endsAt.toISOString(),
            timezone: session.liveAccess?.timezone || batch.timezone || 'UTC',
            status: session.status,
            completedAt: session.completedAt?.toISOString() || null,
            recording: phase1Availability(
              session.completedAt,
              recordingAvailable,
            ),
            pdf: phase1Availability(session.completedAt, pdfAvailable),
          };
        }),
      })),
    };
  }

  async create(input: unknown) {
    const data = parseInput(batchWizardInput, input);
    const start = instant(data.startsAt, data.timezone);
    const end = instant(data.endsAt, data.timezone);
    if (start && end && end <= start) throw new StudentError('INVALID_INPUT');

    return academicTransaction(this.db, async (tx) => {
      const course = await this.course(tx, data.courseId);
      const sectionIds = data.schedules.map((schedule) => schedule.sectionId);
      const sections = sectionIds.length
        ? await tx.section.findMany({
            where: { id: { in: sectionIds }, courseId: course.id },
            select: { id: true, title: true },
          })
        : [];
      if (sections.length !== sectionIds.length)
        throw new StudentError('NOT_FOUND');

      const id = await persistBatch(tx, this.actorId, null, {
        code: uniqueCode(),
        name: data.name,
        description: data.description,
        status: 'PLANNED',
        programId: null,
        courseId: course.id,
        startsAt: start?.toISOString() || null,
        endsAt: end?.toISOString() || null,
        lmsAccessEnabled: false,
      });
      await tx.batch.update({
        where: { id },
        data: {
          timezone: data.timezone,
          schoolName: null,
          seatLimit: data.seatLimit,
        },
      });
      for (const instructorId of data.instructorIds)
        await persistBatchInstructor(tx, this.actorId, id, {
          instructorId,
          assigned: true,
        });
      const byId = new Map(sections.map((section) => [section.id, section]));
      for (const schedule of data.schedules) {
        const section = byId.get(schedule.sectionId);
        if (!section) throw new StudentError('NOT_FOUND');
        const scheduledStart = instant(schedule.localStart, data.timezone);
        if (!scheduledStart) throw new StudentError('INVALID_INPUT');
        const scheduledEnd = new Date(
          scheduledStart.getTime() + schedule.durationMinutes * 60_000,
        );
        const sessionId = await persistBatchSession(
          tx,
          this.actorId,
          id,
          null,
          {
            title: section.title,
            courseId: course.id,
            sectionId: section.id,
            itemId: null,
            instructorId: schedule.instructorId,
            startsAt: scheduledStart.toISOString(),
            endsAt: scheduledEnd.toISOString(),
            status: 'SCHEDULED',
            externalTargetId: null,
            locationLabel: null,
          },
          true,
        );
        await tx.batchSessionLiveAccess.create({
          data: {
            sessionId,
            requestId: randomUUID(),
            fingerprint: createHash('sha256')
              .update([id, section.id, scheduledStart.toISOString()].join(':'))
              .digest('hex'),
            revision: randomUUID(),
            timezone: data.timezone,
          },
        });
      }
      return h('batch', id);
    });
  }
}

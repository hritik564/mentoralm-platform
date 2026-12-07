import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { PrismaClient } from '../../generated/prisma/client';
import {
  requireAdminPermission,
  adminCapabilities,
} from '../auth/admin-policy';
import { academicTransaction } from '../lms/completion';
import type { Prisma } from '../../generated/prisma/client';
import type { Directory } from './directory';
async function guidedTransaction<T>(
  db: PrismaClient,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let i = 0; i < 5; i++) {
    try {
      return await academicTransaction(db, work);
    } catch (e) {
      if (
        e &&
        typeof e === 'object' &&
        'cause' in e &&
        e.cause &&
        typeof e.cause === 'object' &&
        'originalCode' in e.cause &&
        ['40001', '40P01'].includes(String(e.cause.originalCode)) &&
        i < 4
      ) {
        await new Promise((r) => setTimeout(r, 20));
        continue;
      }
      throw e;
    }
  }
  throw new StudentError('CONFLICT');
}
import {
  webinarUrl,
  zonedInstant,
  configuredJoinMinutes,
} from '../lms/live-policy';
import { persistBatchSession } from './operations';
import { StudentError } from '../student/errors';
import { adminHandle as h } from './handles';
import { parseInput } from './validation';
const id = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const scheduleInput = z
  .object({
    requestId: z.uuid(),
    revision: z.uuid().optional(),
    batchId: id,
    instructorId: id.nullable(),
    itemId: id.nullable(),
    curriculumOnly: z.boolean().default(false),
    localStart: z.string().max(16),
    timezone: z.string().min(1).max(100),
    durationMinutes: z.number().int().min(5).max(480),
    status: z.enum(['SCHEDULED', 'HELD', 'CANCELLED']).default('SCHEDULED'),
  })
  .strict();
const accessInput = z
  .object({
    action: z.enum(['SAVE', 'PUBLISH', 'UNPUBLISH']),
    revision: z.uuid(),
    meetingUrl: z.string().max(500).nullable().optional(),
  })
  .strict();
export class GuidedSessions {
  constructor(
    private db: PrismaClient,
    private actorId: string,
    private now = () => new Date(),
    private directory?: Directory,
  ) {}
  private async context(courseId: string, sectionId: string) {
    await requireAdminPermission(this.db, this.actorId, 'ACADEMICS_MANAGE');
    const section = await this.db.section.findFirst({
      where: { id: sectionId, courseId },
      include: {
        course: { include: { program: { select: { title: true } } } },
        items: { orderBy: { position: 'asc' } },
      },
    });
    if (!section) throw new StudentError('NOT_FOUND');
    return section;
  }
  async view(
    courseId: string,
    sectionId: string,
    batchId?: string,
    sessionId?: string,
  ) {
    const section = await this.context(courseId, sectionId);
    const manage = (
      await adminCapabilities(this.db, this.actorId)
    ).permissions.includes('BATCHES_MANAGE');
    const batches = manage
      ? await this.db.batch.findMany({
          where: {
            ...(batchId ? { id: batchId } : {}),
            ...(!batchId
              ? { status: { in: ['PLANNED' as const, 'ACTIVE' as const] } }
              : {}),
            OR: [
              { courseId },
              ...(section.course.programId
                ? [{ programId: section.course.programId }]
                : []),
            ],
          },
          select: {
            id: true,
            name: true,
            instructors: { select: { instructorId: true } },
          },
          take: 50,
          orderBy: { id: 'asc' },
        })
      : [];
    if (batchId && (!manage || !batches.length))
      throw new StudentError(manage ? 'NOT_FOUND' : 'FORBIDDEN');
    const rows = await this.db.batchSession.findMany({
      where: {
        courseId,
        OR: [{ sectionId }, { item: { sectionId } }],
        ...(batchId ? { batchId } : {}),
        ...(sessionId ? { id: sessionId } : {}),
      },
      include: {
        batch: { select: { name: true } },
        liveAccess: true,
        item: { select: { sectionId: true } },
        curriculumSession: { select: { id: true } },
      },
      orderBy: { startsAt: 'asc' },
      take: 100,
    });
    const instructorIds = [
      ...new Set(
        batches.flatMap((b) => b.instructors.map((i) => i.instructorId)),
      ),
    ];
    const instructors = manage
      ? await this.db.user.findMany({
          where: { id: { in: instructorIds } },
          select: { id: true, clerkUserId: true },
        })
      : [];
    let names = new Map<string, { name: string }>();
    if (this.directory) {
      try {
        names = await this.directory.lookup(
          instructors.map((i) => i.clerkUserId),
        );
      } catch {
        /* Names are optional; authority remains in PostgreSQL. */
      }
    }
    await requireAdminPermission(this.db, this.actorId, 'ACADEMICS_MANAGE');
    if (manage)
      await requireAdminPermission(this.db, this.actorId, 'BATCHES_MANAGE');
    return {
      section: {
        ref: h('section', section.id),
        title: section.title,
        description: section.description,
        objectives: section.objectives,
        published: section.published,
      },
      courseTitle: section.course.title,
      programTitle: section.course.program?.title || null,
      coursePublished: section.course.published,
      manage,
      joinEarlyMinutes: configuredJoinMinutes(),
      items: section.items.map((i) => ({
        ref: h('item', i.id),
        title: i.title,
        type: i.type,
        published: i.published,
      })),
      batches: batches.map((b) => ({
        ref: h('batch', b.id),
        name: b.name,
        instructors: b.instructors.map((i) => ({
          ref: h('instructor', i.instructorId),
          label:
            names.get(
              instructors.find((u) => u.id === i.instructorId)?.clerkUserId ||
                '',
            )?.name || 'Assigned instructor',
        })),
      })),
      schedules: rows.map((r) => ({
        ref: h('session', r.id),
        batchRef: h('batch', r.batchId),
        batch: r.batch.name,
        itemRef: r.itemId ? h('item', r.itemId) : null,
        curriculumSessionRef: r.sectionId
          ? h('section', r.sectionId)
          : r.item?.sectionId
            ? h('section', r.item.sectionId)
            : null,
        instructorRef: r.instructorId ? h('instructor', r.instructorId) : null,
        startsAt: r.startsAt.toISOString(),
        endsAt: r.endsAt.toISOString(),
        status: r.status,
        completedAt: r.completedAt?.toISOString() || null,
        canMarkComplete: r.status === 'SCHEDULED' && r.startsAt <= this.now(),
        guided: !!r.liveAccess,
        revision: r.liveAccess?.revision || null,
        requestId: manage ? r.liveAccess?.requestId || null : null,
        timezone: r.liveAccess?.timezone || 'UTC',
        published: !!r.liveAccess?.publishedAt,
        hasMeeting: !!r.liveAccess?.meetingUrl,
        ...(manage ? { meetingUrl: r.liveAccess?.meetingUrl || null } : {}),
      })),
    };
  }
  async schedule(
    courseId: string,
    sectionId: string,
    sessionId: string | null,
    input: unknown,
  ) {
    const c = parseInput(scheduleInput, input);
    let startsAt: Date;
    try {
      startsAt = zonedInstant(c.localStart, c.timezone);
    } catch {
      throw new StudentError('INVALID_INPUT');
    }
    const endsAt = new Date(startsAt.getTime() + c.durationMinutes * 60000);
    return guidedTransaction(this.db, async (tx) => {
      await requireAdminPermission(tx, this.actorId, 'ACADEMICS_MANAGE');
      await requireAdminPermission(tx, this.actorId, 'BATCHES_MANAGE');
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`guided-session:${sectionId}`},0))::text`;
      const section = await tx.section.findFirst({
        where: { id: sectionId, courseId },
        include: { course: true },
      });
      if (!section) throw new StudentError('NOT_FOUND');
      const batch = await tx.batch.findUnique({ where: { id: c.batchId } });
      if (
        !batch ||
        !['PLANNED', 'ACTIVE'].includes(batch.status) ||
        !(
          batch.courseId === courseId ||
          (batch.programId !== null &&
            batch.programId === section.course.programId)
        )
      )
        throw new StudentError('INVALID_INPUT');
      if (
        c.instructorId &&
        (!(await tx.user.findFirst({
          where: { id: c.instructorId, role: 'INSTRUCTOR' },
          select: { id: true },
        })) ||
          !(await tx.batchInstructor.findUnique({
            where: {
              batchId_instructorId: {
                batchId: c.batchId,
                instructorId: c.instructorId,
              },
            },
          })))
      )
        throw new StudentError('FORBIDDEN');
      const existing = await tx.batchSessionLiveAccess.findUnique({
        where: { requestId: c.requestId },
        include: { session: { include: { item: true } } },
      });
      if (!sessionId && existing) {
        const old = existing.session;
        if (
          old.batchId !== c.batchId ||
          old.courseId !== courseId ||
          (old.sectionId || old.item?.sectionId) !== sectionId ||
          old.startsAt.getTime() !== startsAt.getTime() ||
          old.endsAt.getTime() !== endsAt.getTime() ||
          old.instructorId !== c.instructorId ||
          existing.timezone !== c.timezone ||
          old.status !== c.status ||
          (c.itemId && old.itemId !== c.itemId)
        )
          throw new StudentError('CONFLICT');
        return old.id;
      }
      const statusOnly =
        existing &&
        ['HELD', 'CANCELLED'].includes(c.status) &&
        existing.session.startsAt.getTime() === startsAt.getTime() &&
        existing.session.endsAt.getTime() === endsAt.getTime() &&
        existing.session.instructorId === c.instructorId &&
        existing.session.itemId === c.itemId &&
        existing.timezone === c.timezone;
      if (
        sessionId &&
        (!existing ||
          existing.sessionId !== sessionId ||
          existing.revision !== c.revision ||
          (existing.publishedAt && !statusOnly) ||
          existing.session.batchId !== c.batchId ||
          (existing.session.sectionId || existing.session.item?.sectionId) !==
            sectionId)
      )
        throw new StudentError('CONFLICT');
      if (!sessionId && startsAt <= this.now())
        throw new StudentError('INVALID_INPUT');
      let item = c.itemId
        ? await tx.learningItem.findFirst({
            where: { id: c.itemId, sectionId, type: 'LIVE_SESSION' },
          })
        : c.curriculumOnly
          ? null
          : await tx.learningItem.findFirst({
              where: { sectionId, type: 'LIVE_SESSION' },
              orderBy: { position: 'asc' },
            });
      if (c.itemId && !item) throw new StudentError('INVALID_INPUT');
      if (!item && !c.curriculumOnly) {
        const position =
          (
            await tx.learningItem.aggregate({
              where: { sectionId },
              _max: { position: true },
            })
          )._max.position || 0;
        if (
          position >= 2147483646 ||
          (await tx.learningItem.count({ where: { sectionId } })) >= 100 ||
          (await tx.learningItem.count({ where: { section: { courseId } } })) >=
            500
        )
          throw new StudentError('CONFLICT');
        item = await tx.learningItem.create({
          data: {
            sectionId,
            title: section.title,
            type: 'LIVE_SESSION',
            position: position + 1,
            published: false,
            required: true,
          },
        });
        await tx.academicAudit.create({
          data: {
            actorId: this.actorId,
            action: 'LearningItemSaved',
            targetId: item.id,
            details: { courseId, created: true, kind: 'LIVE_SESSION' },
          },
        });
      }
      const fingerprint = createHash('sha256')
        .update(
          [c.batchId, item?.id || sectionId, startsAt.toISOString()].join(':'),
        )
        .digest('hex');
      const duplicate = await tx.batchSession.findFirst({
        where: {
          batchId: c.batchId,
          sectionId,
          ...(sessionId ? { id: { not: sessionId } } : {}),
        },
      });
      if (duplicate) throw new StudentError('CONFLICT');
      const id = await persistBatchSession(
        tx,
        this.actorId,
        c.batchId,
        sessionId,
        {
          title: section.title,
          courseId,
          sectionId,
          itemId: item?.id || null,
          instructorId: c.instructorId,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          status: c.status,
          externalTargetId: null,
          locationLabel: null,
        },
        true,
        this.now(),
      );
      const data = {
        fingerprint,
        timezone: c.timezone,
        revision: randomUUID(),
        ...(c.status === 'CANCELLED' ? { publishedAt: null } : {}),
      };
      if (sessionId)
        await tx.batchSessionLiveAccess.update({ where: { sessionId }, data });
      else
        await tx.batchSessionLiveAccess.create({
          data: { ...data, sessionId: id, requestId: c.requestId },
        });
      return id;
    });
  }
  async access(
    courseId: string,
    sectionId: string,
    sessionId: string,
    input: unknown,
  ) {
    const c = parseInput(accessInput, input);
    let meetingUrl: string | null | undefined;
    if (c.action === 'SAVE') {
      try {
        meetingUrl = c.meetingUrl ? webinarUrl(c.meetingUrl) : null;
      } catch {
        throw new StudentError('INVALID_INPUT');
      }
    }
    return guidedTransaction(this.db, async (tx) => {
      await requireAdminPermission(tx, this.actorId, 'ACADEMICS_MANAGE');
      await requireAdminPermission(tx, this.actorId, 'BATCHES_MANAGE');
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`guided-session:${sectionId}`},0))::text`;
      const row = await tx.batchSessionLiveAccess.findFirst({
        where: {
          sessionId,
          session: { courseId, OR: [{ sectionId }, { item: { sectionId } }] },
        },
        include: {
          session: {
            include: {
              item: { include: { section: { include: { course: true } } } },
              curriculumSession: { include: { course: true } },
              batch: true,
            },
          },
        },
      });
      if (!row) throw new StudentError('NOT_FOUND');
      if (row.revision !== c.revision) throw new StudentError('CONFLICT');
      if (c.action === 'SAVE' && row.publishedAt)
        throw new StudentError('CONFLICT');
      if (c.action === 'PUBLISH') {
        const s = row.session;
        const curriculumSession =
          s.curriculumSession || s.item?.section || null;
        if (
          !row.meetingUrl ||
          !curriculumSession?.published ||
          s.courseId !== curriculumSession.courseId ||
          !['PLANNED', 'ACTIVE'].includes(s.batch.status) ||
          !(
            s.batch.courseId === s.courseId ||
            (s.batch.programId !== null &&
              s.batch.programId === curriculumSession.course.programId)
          ) ||
          (s.batch.startsAt !== null && s.startsAt < s.batch.startsAt) ||
          (s.batch.endsAt !== null && s.endsAt > s.batch.endsAt) ||
          !curriculumSession.course.published ||
          s.status !== 'SCHEDULED' ||
          s.endsAt <= this.now()
        )
          throw new StudentError('INVALID_INPUT');
        if (
          s.instructorId &&
          (!(await tx.user.findFirst({
            where: { id: s.instructorId, role: 'INSTRUCTOR' },
            select: { id: true },
          })) ||
            !(await tx.batchInstructor.findUnique({
              where: {
                batchId_instructorId: {
                  batchId: s.batchId,
                  instructorId: s.instructorId,
                },
              },
            })))
        )
          throw new StudentError('FORBIDDEN');
        try {
          webinarUrl(row.meetingUrl);
        } catch {
          throw new StudentError('INVALID_INPUT');
        }
      }
      const updated = await tx.batchSessionLiveAccess.update({
        where: { sessionId },
        data: {
          revision: randomUUID(),
          ...(c.action === 'SAVE'
            ? { meetingUrl }
            : { publishedAt: c.action === 'PUBLISH' ? this.now() : null }),
        },
      });
      await tx.academicAudit.create({
        data: {
          actorId: this.actorId,
          action: 'LiveSessionUpdated',
          targetId: sessionId,
          details: {
            liveAccessAction: c.action,
            meetingConfigured: !!updated.meetingUrl,
            published: !!updated.publishedAt,
          },
        },
      });
      return sessionId;
    });
  }
}

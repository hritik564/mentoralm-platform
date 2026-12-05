import 'server-only';
import type { PrismaClient } from '../../generated/prisma/client';
import { StudentError } from '../student/errors';
import { configuredJoinMinutes, joinWindow } from './live-policy';
import { createWebinarJoinUrl, type WebinarJoinIdentity } from './webinar-gg';

export class InstructorLiveClasses {
  constructor(
    private db: PrismaClient,
    private userId: string,
    private now = () => new Date(),
    private providerJoin: typeof createWebinarJoinUrl = createWebinarJoinUrl,
  ) {}

  async join(sessionId: string, identity: WebinarJoinIdentity) {
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(sessionId))
      throw new StudentError('NOT_FOUND');
    const instructor = await this.db.user.findFirst({
      where: { id: this.userId, role: 'INSTRUCTOR' },
      select: { id: true },
    });
    if (!instructor) throw new StudentError('FORBIDDEN');
    const row = await this.db.batchSession.findFirst({
      where: {
        id: sessionId,
        instructorId: instructor.id,
        status: 'SCHEDULED',
        batch: {
          status: 'ACTIVE',
          instructors: { some: { instructorId: instructor.id } },
        },
        liveAccess: { is: { publishedAt: { not: null } } },
        item: {
          is: {
            type: 'LIVE_SESSION',
            published: true,
            section: {
              published: true,
              course: { published: true },
            },
          },
        },
      },
      select: {
        startsAt: true,
        endsAt: true,
        courseId: true,
        course: { select: { id: true, programId: true } },
        item: { select: { section: { select: { courseId: true } } } },
        batch: {
          select: {
            startsAt: true,
            endsAt: true,
            courseId: true,
            programId: true,
          },
        },
        liveAccess: {
          select: {
            meetingUrl: true,
            providerWebinarId: true,
            publishedAt: true,
          },
        },
      },
    });
    if (
      !row ||
      !row.liveAccess?.publishedAt ||
      !row.liveAccess.providerWebinarId ||
      !row.liveAccess.meetingUrl ||
      !row.course ||
      row.course.id !== row.courseId ||
      row.item?.section.courseId !== row.courseId ||
      !(
        row.batch.courseId === row.courseId ||
        (!!row.batch.programId && row.batch.programId === row.course.programId)
      ) ||
      (row.batch.startsAt && row.startsAt < row.batch.startsAt) ||
      (row.batch.endsAt && row.endsAt > row.batch.endsAt)
    )
      throw new StudentError('NOT_FOUND');
    if (
      !joinWindow(row.startsAt, row.endsAt, this.now(), configuredJoinMinutes())
    )
      throw new StudentError('FORBIDDEN');
    return {
      url: await this.providerJoin({
        webinarId: row.liveAccess.providerWebinarId,
        baseUrl: row.liveAccess.meetingUrl,
        identity,
        now: this.now(),
      }),
    };
  }
}

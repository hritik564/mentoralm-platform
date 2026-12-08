import 'server-only';
import type { PrismaClient } from '../../generated/prisma/client';
import { entitledStudentWhere } from './entitlement';
import { courseAccessWhere } from './learning';
import { webinarUrl, joinWindow, configuredJoinMinutes } from './live-policy';
import type { Directory } from '../admin/directory';
function validContext(row: {
  course: { id: string; programId: string | null } | null;
  item: { section: { courseId: string } } | null;
  curriculumSession: { courseId: string } | null;
  batch: { courseId: string | null; programId: string | null };
}) {
  const courseId =
    row.curriculumSession?.courseId || row.item?.section.courseId;
  return (
    !!row.course &&
    !!courseId &&
    courseId === row.course.id &&
    (row.batch.courseId === row.course.id ||
      (row.batch.programId !== null &&
        row.batch.programId === row.course.programId))
  );
}
import { StudentError } from '../student/errors';
export class LiveClasses {
  constructor(
    private db: PrismaClient,
    private userId: string,
    private now = () => new Date(),
    private directory?: Directory,
  ) {}
  /** Schedule may show an empty state to any authenticated student, even without LMS entitlement. */
  async listForSchedule(recordingProvider: string | null) {
    const entitled = await this.db.user.findFirst({
      where: entitledStudentWhere(this.userId),
      select: { id: true },
    });
    if (!entitled) return [];
    return this.listRows(recordingProvider);
  }
  private where() {
    const now = this.now();
    return {
      status: { in: ['SCHEDULED', 'HELD'] as ('SCHEDULED' | 'HELD')[] },
      liveAccess: { is: { publishedAt: { not: null } } },
      course: { is: courseAccessWhere(this.userId) },
      OR: [
        {
          curriculumSession: {
            is: {
              published: true,
              course: courseAccessWhere(this.userId),
            },
          },
        },
        {
          item: {
            is: {
              type: 'LIVE_SESSION' as const,
              published: true,
              section: {
                published: true,
                course: courseAccessWhere(this.userId),
              },
            },
          },
        },
      ],
      batch: {
        is: {
          status: 'ACTIVE' as const,
          AND: [
            { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
            { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
          ],
          memberships: {
            some: {
              userId: this.userId,
              status: 'ACTIVE' as const,
              joinedAt: { lte: now },
              OR: [{ leftAt: null }, { leftAt: { gt: now } }],
              student: entitledStudentWhere(this.userId),
            },
          },
        },
      },
    };
  }
  async list() {
    if (
      !(await this.db.user.findFirst({
        where: entitledStudentWhere(this.userId),
        select: { id: true },
      }))
    )
      throw new StudentError('FORBIDDEN');
    return this.listRows(null);
  }
  private async listRows(recordingProvider: string | null) {
    const now = this.now();
    const select = {
      id: true,
      title: true,
      startsAt: true,
      endsAt: true,
      status: true,
      instructorId: true,
      instructor: { select: { clerkUserId: true } },
      course: { select: { id: true, title: true, programId: true } },
      batch: {
        select: { name: true, code: true, courseId: true, programId: true },
      },
      item: {
        select: {
          title: true,
          section: { select: { id: true, courseId: true } },
        },
      },
      curriculumSession: { select: { id: true, title: true, courseId: true } },
      liveAccess: { select: { timezone: true } },
      recording: {
        select: {
          status: true,
          readyAt: true,
          cleanupRequestedAt: true,
          assetRef: true,
          storageProvider: true,
        },
      },
    } as const;
    // Upcoming classes must not be displaced by a long history of completed classes.
    const [upcoming, recent] = await Promise.all([
      this.db.batchSession.findMany({
        where: { ...this.where(), endsAt: { gt: now } },
        orderBy: { startsAt: 'asc' },
        take: 50,
        select,
      }),
      this.db.batchSession.findMany({
        where: { ...this.where(), endsAt: { lte: now } },
        orderBy: { endsAt: 'desc' },
        take: 50,
        select,
      }),
    ]);
    const rows = [...upcoming, ...recent].filter(validContext);
    let names = new Map<string, { name: string }>();
    if (this.directory) {
      try {
        names = await this.directory.lookup([
          ...new Set(
            rows.flatMap((s) =>
              s.instructor ? [s.instructor.clerkUserId] : [],
            ),
          ),
        ]);
      } catch {
        /* Optional display names never control class access. */
      }
    }
    return rows.map((s) => ({
      id: s.id,
      title: s.title,
      curriculumSession: s.curriculumSession?.title || s.item?.title || null,
      sectionId: s.curriculumSession?.id || s.item?.section.id || null,
      course: s.course!.title,
      courseId: s.course!.id,
      batch: s.batch.name,
      batchCode: s.batch.code,
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      timezone: s.liveAccess!.timezone,
      today:
        s.startsAt <= now && s.endsAt > now
          ? true
          : new Intl.DateTimeFormat('en-CA', {
              timeZone: s.liveAccess!.timezone,
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
            }).format(s.startsAt) ===
            new Intl.DateTimeFormat('en-CA', {
              timeZone: s.liveAccess!.timezone,
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
            }).format(now),
      instructor: s.instructor
        ? names.get(s.instructor.clerkUserId)?.name || 'Assigned instructor'
        : 'Not assigned',
      state:
        s.status === 'HELD' || s.endsAt <= now
          ? 'Completed'
          : s.startsAt > now
            ? 'Upcoming'
            : 'Live',
      canJoin:
        s.status === 'SCHEDULED' &&
        joinWindow(s.startsAt, s.endsAt, now, configuredJoinMinutes()),
      recordingAvailable:
        recordingProvider !== null &&
        s.recording?.status === 'PUBLISHED' &&
        s.recording.readyAt !== null &&
        s.recording.cleanupRequestedAt === null &&
        !!s.recording.assetRef &&
        s.recording.storageProvider === recordingProvider,
    }));
  }
  async join(id: string) {
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) throw new StudentError('NOT_FOUND');
    const row = await this.db.batchSession.findFirst({
      where: { id, ...this.where() },
      select: {
        startsAt: true,
        endsAt: true,
        status: true,
        batch: { select: { courseId: true, programId: true } },
        course: { select: { id: true, programId: true } },
        item: { select: { section: { select: { courseId: true } } } },
        curriculumSession: { select: { courseId: true } },
        liveAccess: { select: { meetingUrl: true } },
      },
    });
    if (!row || !validContext(row)) throw new StudentError('NOT_FOUND');
    if (
      row.status !== 'SCHEDULED' ||
      !joinWindow(row.startsAt, row.endsAt, this.now(), configuredJoinMinutes())
    )
      throw new StudentError('FORBIDDEN');
    try {
      return { url: webinarUrl(row.liveAccess?.meetingUrl || '') };
    } catch {
      throw new StudentError('UNAVAILABLE');
    }
  }
}
export type LiveClassList = Awaited<ReturnType<LiveClasses['list']>>;

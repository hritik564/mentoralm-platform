import { readAdminDashboard } from './dashboard';
import { safeAuditAction } from './governance/audit-projection';
import 'server-only';
import { requireAnyAdminPermission } from '../auth/admin-policy';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { StudentError } from '../student/errors';
import { entitledStudentWhere } from '../lms/entitlement';
import { currentBatch } from '../lms/batches';
import { AdminOperations } from './operations';
import { adminHandle as handle } from './handles';
import type { Directory } from './directory';
import { configuredRecordingStore } from './recordings';
import { localDayRange } from './learning';
const studentSelect = {
  id: true,
  clerkUserId: true,
  studentId: true,
  createdAt: true,
  lmsAccessOverride: true,
  memberships: {
    include: { batch: true },
    take: 100,
    orderBy: { joinedAt: 'desc' as const },
  },
  _count: { select: { enrollments: true } },
} satisfies Prisma.UserSelect;
function params(input: Record<string, string | undefined>) {
  const page = Number(input.page || '1');
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000)
    throw new StudentError('INVALID_INPUT');
  const q = (input.q || '').trim();
  if (q.length > 100) throw new StudentError('INVALID_INPUT');
  return { page, q, take: 20, skip: (page - 1) * 20 };
}
export class AdminRepository extends AdminOperations {
  constructor(
    db: PrismaClient,
    actorId: string,
    private directory: Directory,
  ) {
    super(db, actorId);
  }
  async overview() {
    return readAdminDashboard(this.db, this.actorId);
  }
  async students(input: Record<string, string | undefined> = {}) {
    await this.authorize('STUDENTS_MANAGE');
    const p = params(input),
      ids = p.q ? await this.directory.search(p.q) : [];
    const where: Prisma.UserWhereInput = {
      role: 'STUDENT',
      ...(p.q
        ? {
            OR: [
              { studentId: { contains: p.q, mode: 'insensitive' } },
              { clerkUserId: { in: ids } },
            ],
          }
        : {}),
      ...(input.access === 'enabled'
        ? { AND: [{ ...entitledStudentWhere(''), id: undefined }] }
        : input.access === 'disabled'
          ? { NOT: { ...entitledStudentWhere(''), id: undefined } }
          : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.user.findMany({
        where,
        select: studentSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: p.take,
        skip: p.skip,
      }),
      this.db.user.count({ where }),
    ]);
    const identities = await this.directory.lookup(
      rows.map((r) => r.clerkUserId),
    );
    return {
      page: p.page,
      total,
      rows: await Promise.all(
        rows.map(async (r) => {
          const access = await this.effective(r.id);
          return {
            ref: handle('student', r.id),
            studentId: r.studentId,
            identity: identities.get(r.clerkUserId) || {
              name: 'Identity unavailable',
              email: '',
              phone: null,
              status: 'Unavailable',
            },
            joined: r.createdAt.toISOString(),
            batch:
              currentBatch(
                r.memberships
                  .filter(
                    (m) =>
                      m.joinedAt <= new Date() &&
                      (!m.leftAt || m.leftAt > new Date()),
                  )
                  .map((m) => ({
                    name: m.batch.name,
                    code: m.batch.code,
                    status: m.batch.status,
                    membershipStatus: m.status,
                    startsAt: m.batch.startsAt?.toISOString() || null,
                    endsAt: m.batch.endsAt?.toISOString() || null,
                    scope: null,
                    instructors: 0,
                  })),
              )?.name || '—',
            access: access.enabled,
            source: access.source,
            enrollments: r._count.enrollments,
          };
        }),
      ),
    };
  }
  async effective(userId: string) {
    await requireAnyAdminPermission(this.db, this.actorId, [
      'STUDENTS_MANAGE',
      'BATCHES_MANAGE',
    ]);
    const user = await this.db.user.findFirst({
      where: { id: userId, role: 'STUDENT' },
      select: { lmsAccessOverride: true },
    });
    if (!user) throw new StudentError('NOT_FOUND');
    if (user.lmsAccessOverride)
      return {
        enabled: user.lmsAccessOverride === 'ENABLED',
        source:
          user.lmsAccessOverride === 'ENABLED'
            ? 'Individual override enables LMS access'
            : 'Individual override disables LMS access',
      };
    const where = entitledStudentWhere(userId),
      enabled = !!(await this.db.user.findFirst({
        where,
        select: { id: true },
      }));
    const now = new Date();
    const batch = enabled
      ? await this.db.batchMembership.findFirst({
          where: {
            userId,
            status: 'ACTIVE',
            joinedAt: { lte: now },
            OR: [{ leftAt: null }, { leftAt: { gt: now } }],
            batch: {
              status: 'ACTIVE',
              lmsAccessEnabled: true,
              AND: [
                { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
                { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
              ],
            },
          },
          include: { batch: true },
          orderBy: { joinedAt: 'desc' },
        })
      : null;
    return {
      enabled,
      source: batch
        ? `${batch.batch.name} Batch access`
        : 'No eligible Batch access',
    };
  }
  async student(id: string) {
    await this.authorize('STUDENTS_MANAGE');
    const r = await this.db.user.findFirst({
      where: { id, role: 'STUDENT' },
      include: {
        profile: true,
        _count: { select: { enrollments: true, memberships: true } },
        enrollments: {
          include: { course: true },
          take: 100,
          orderBy: { enrolledAt: 'desc' },
        },
        memberships: {
          include: { batch: true },
          take: 100,
          orderBy: { joinedAt: 'desc' },
        },
      },
    });
    if (!r) throw new StudentError('NOT_FOUND');
    const identity = (await this.directory.lookup([r.clerkUserId])).get(
      r.clerkUserId,
    );
    return {
      ref: handle('student', id),
      studentId: r.studentId,
      identity: identity || {
        name: 'Identity unavailable',
        email: '',
        phone: null,
        status: 'Unavailable',
      },
      created: r.createdAt.toISOString(),
      counts: r._count,
      currentBatch:
        currentBatch(
          r.memberships
            .filter(
              (m) =>
                m.joinedAt <= new Date() &&
                (!m.leftAt || m.leftAt > new Date()),
            )
            .map((m) => ({
              name: m.batch.name,
              code: m.batch.code,
              status: m.batch.status,
              membershipStatus: m.status,
              startsAt: m.batch.startsAt?.toISOString() || null,
              endsAt: m.batch.endsAt?.toISOString() || null,
              scope: null,
              instructors: 0,
            })),
        )?.name || null,
      profile: r.profile
        ? {
            educationLevel: r.profile.educationLevel,
            institution: r.profile.institution,
            graduationYear: r.profile.graduationYear,
            interests: r.profile.interests,
            careerGoals: r.profile.careerGoals,
          }
        : null,
      override: r.lmsAccessOverride || 'INHERIT',
      effective: await this.effective(id),
      enrollments: r.enrollments.map((e) => ({
        courseRef: handle('course', e.courseId),
        title: e.course.title,
        status: e.status,
        joined: e.enrolledAt.toISOString(),
      })),
      memberships: r.memberships.map((m) => ({
        batchRef: handle('batch', m.batchId),
        name: m.batch.name,
        status: m.status,
        joined: m.joinedAt.toISOString(),
        left: m.leftAt?.toISOString() || null,
        batchAccess: m.batch.lmsAccessEnabled,
      })),
      audit: (
        await this.db.academicAudit.findMany({
          where: {
            OR: [{ targetId: id }, { targetId: { startsWith: `${id}:` } }],
          },
          take: 10,
          orderBy: { createdAt: 'desc' },
          select: { action: true, createdAt: true },
        })
      ).map((e) => ({
        action: safeAuditAction(e.action).replaceAll('_', ' '),
        at: e.createdAt.toISOString(),
      })),
    };
  }
  async batches(input: Record<string, string | undefined> = {}) {
    await this.authorize();
    const p = params(input);
    if (
      input.status &&
      !['PLANNED', 'ACTIVE', 'COMPLETED', 'ARCHIVED'].includes(input.status)
    )
      throw new StudentError('INVALID_INPUT');
    const where: Prisma.BatchWhereInput = {
      ...(p.q
        ? {
            OR: [
              { name: { contains: p.q, mode: 'insensitive' } },
              { code: { contains: p.q, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(input.status ? { status: input.status as 'ACTIVE' } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.batch.findMany({
        where,
        include: {
          program: true,
          course: true,
          _count: { select: { memberships: true, instructors: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: p.take,
        skip: p.skip,
      }),
      this.db.batch.count({ where }),
    ]);
    return {
      page: p.page,
      total,
      rows: rows.map((b) => ({
        ref: handle('batch', b.id),
        code: b.code,
        name: b.name,
        status: b.status,
        scope: b.course?.title || b.program?.title || 'Unscoped',
        starts: b.startsAt?.toISOString() || null,
        ends: b.endsAt?.toISOString() || null,
        access: b.lmsAccessEnabled,
        students: b._count.memberships,
        instructors: b._count.instructors,
      })),
    };
  }
  async batch(id: string, input: Record<string, string | undefined> = {}) {
    await this.authorize();
    const p = params(input);
    const sessionGroup = input.sessionGroup;
    if (
      sessionGroup &&
      !['To Schedule', 'Today', 'Upcoming', 'Past'].includes(sessionGroup)
    )
      throw new StudentError('INVALID_INPUT');
    const sessionPage = Number(input.sessionPage || '1');
    if (
      !Number.isSafeInteger(sessionPage) ||
      sessionPage < 1 ||
      sessionPage > 10000
    )
      throw new StudentError('INVALID_INPUT');
    const sessionSkip = (sessionPage - 1) * 20;
    const b = await this.db.batch.findUnique({
      where: { id },
      include: {
        course: true,
        program: true,
        _count: { select: { memberships: true, instructors: true } },
        instructors: {
          include: { instructor: { select: { id: true, clerkUserId: true } } },
          take: 100,
        },
      },
    });
    if (!b) throw new StudentError('NOT_FOUND');
    const { start: dayStart, end: nextDay } = localDayRange(
      new Date(),
      b.timezone || 'UTC',
    );
    const sessionWhere: Prisma.BatchSessionWhereInput = !sessionGroup
      ? { batchId: id }
      : sessionGroup === 'To Schedule'
        ? { batchId: id, id: { in: [] } }
        : sessionGroup === 'Today'
          ? {
              batchId: id,
              status: 'SCHEDULED',
              startsAt: { gte: dayStart, lt: nextDay },
            }
          : sessionGroup === 'Upcoming'
            ? { batchId: id, status: 'SCHEDULED', startsAt: { gte: nextDay } }
            : {
                batchId: id,
                OR: [
                  { status: { in: ['HELD', 'CANCELLED'] } },
                  { status: 'SCHEDULED', startsAt: { lt: dayStart } },
                ],
              };
    const sessions = await this.db.batchSession.findMany({
      where: sessionWhere,
      include: {
        liveAccess: {
          select: { timezone: true, meetingUrl: true, publishedAt: true },
        },
        instructor: { select: { clerkUserId: true } },
        item: { select: { title: true } },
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
        recording: true,
      },
      orderBy:
        sessionGroup === 'Past'
          ? [{ startsAt: 'desc' }, { id: 'asc' }]
          : [{ startsAt: 'asc' }, { id: 'asc' }],
      skip: sessionGroup ? sessionSkip : 0,
      take: sessionGroup ? 20 : 50,
    });
    const [todayCount, upcomingCount, pastCount, toSchedule] =
      await Promise.all([
        this.db.batchSession.count({
          where: {
            batchId: id,
            status: 'SCHEDULED',
            startsAt: { gte: dayStart, lt: nextDay },
          },
        }),
        this.db.batchSession.count({
          where: {
            batchId: id,
            status: 'SCHEDULED',
            startsAt: { gte: nextDay },
          },
        }),
        this.db.batchSession.count({
          where: {
            batchId: id,
            OR: [
              { status: { in: ['HELD', 'CANCELLED'] } },
              { status: 'SCHEDULED', startsAt: { lt: dayStart } },
            ],
          },
        }),
        b.courseId
          ? this.db.section.findMany({
              where: {
                courseId: b.courseId,
                published: true,
                batchSessions: {
                  none: { batchId: id, status: { not: 'CANCELLED' } },
                },
              },
              select: { id: true, title: true, position: true },
              orderBy: [{ position: 'asc' }, { id: 'asc' }],
            })
          : Promise.resolve([]),
      ]);
    const sessionCounts = {
      'To Schedule': toSchedule.length,
      Today: todayCount,
      Upcoming: upcomingCount,
      Past: pastCount,
    };
    const sessionTotal = sessionGroup
      ? sessionCounts[sessionGroup as keyof typeof sessionCounts]
      : await this.db.batchSession.count({ where: { batchId: id } });
    const [members, memberTotal] = await Promise.all([
      this.db.batchMembership.findMany({
        where: { batchId: id },
        include: {
          student: { select: { id: true, clerkUserId: true, studentId: true } },
        },
        orderBy: { joinedAt: 'desc' },
        skip: p.skip,
        take: p.take,
      }),
      this.db.batchMembership.count({ where: { batchId: id } }),
    ]);
    const ids = [
      ...new Set([
        ...members.map((m) => m.student.clerkUserId),
        ...b.instructors.map((i) => i.instructor.clerkUserId),
        ...sessions.flatMap((s) =>
          s.instructor ? [s.instructor.clerkUserId] : [],
        ),
      ]),
    ];
    const directory = await this.directory.lookup(ids.slice(0, 100));
    return {
      ref: handle('batch', id),
      recordingStorageAvailable: !!configuredRecordingStore(),
      code: b.code,
      name: b.name,
      status: b.status,
      courseRef: b.courseId ? handle('course', b.courseId) : null,
      programRef: b.programId ? handle('program', b.programId) : null,
      scope: b.course?.title || b.program?.title || 'Unscoped',
      timezone: b.timezone,
      schoolName: b.schoolName,
      starts: b.startsAt?.toISOString() || null,
      ends: b.endsAt?.toISOString() || null,
      access: b.lmsAccessEnabled,
      counts: {
        students: b._count.memberships,
        instructors: b._count.instructors,
      },
      page: p.page,
      total: memberTotal,
      sessionPage,
      sessionTotal,
      sessionCounts,
      scheduleNeeds: toSchedule.map((section) => ({
        ref: handle('section', section.id),
        title: section.title,
        position: section.position,
      })),
      members: await Promise.all(
        members.map(async (m) => ({
          ref: handle('student', m.userId),
          name:
            directory.get(m.student.clerkUserId)?.name ||
            'Identity unavailable',
          studentId: m.student.studentId,
          status: m.status,
          joined: m.joinedAt.toISOString(),
          left: m.leftAt?.toISOString() || null,
          effective: await this.effective(m.userId),
        })),
      ),
      instructors: b.instructors.map((i) => ({
        ref: handle('instructor', i.instructorId),
        name:
          directory.get(i.instructor.clerkUserId)?.name ||
          'Identity unavailable',
        assigned: i.assignedAt.toISOString(),
      })),
      sessions: sessions.map((s) => ({
        ref: handle('session', s.id),
        title: s.title,
        status: s.status,
        starts: s.startsAt.toISOString(),
        ends: s.endsAt.toISOString(),
        timezone: s.liveAccess?.timezone || b.timezone || 'UTC',
        curriculumSession: s.curriculumSession?.title || null,
        completedAt: s.completedAt?.toISOString() || null,
        resourcesDueAt: s.completedAt
          ? new Date(
              s.completedAt.getTime() + 24 * 60 * 60 * 1000,
            ).toISOString()
          : null,
        pdfAvailable: !!s.curriculumSession?.items.some(
          (item) => item.published && !!item.resource?.storageKey,
        ),
        recordingAvailable:
          s.recording?.status === 'PUBLISHED' &&
          !!s.recording.readyAt &&
          !!s.recording.publishedAt &&
          !s.recording.cleanupRequestedAt,
        courseRef: s.courseId ? handle('course', s.courseId) : null,
        itemRef: s.itemId ? handle('item', s.itemId) : null,
        itemTitle: s.item?.title || null,
        instructorRef: s.instructorId
          ? handle('instructor', s.instructorId)
          : null,
        instructorName: s.instructor
          ? directory.get(s.instructor.clerkUserId)?.name ||
            'Identity unavailable'
          : null,
        readiness: (() => {
          const instructorAssigned =
            !!s.instructorId &&
            b.instructors.some((row) => row.instructorId === s.instructorId);
          const meetingLinkPublished =
            !!s.liveAccess?.meetingUrl && !!s.liveAccess.publishedAt;
          if (instructorAssigned && meetingLinkPublished)
            return { status: 'READY' as const, missing: [] as string[] };
          const missing = [
            ...(!instructorAssigned ? ['Instructor'] : []),
            ...(!meetingLinkPublished ? ['Meeting link'] : []),
          ];
          return {
            status:
              missing.length > 1
                ? ('SETUP_INCOMPLETE' as const)
                : missing[0] === 'Instructor'
                  ? ('MISSING_INSTRUCTOR' as const)
                  : ('MISSING_LINK' as const),
            missing,
          };
        })(),
        location: s.locationLabel,
        externalTargetId: s.externalTargetId,
        recording: s.recording
          ? {
              revision: s.recording.revision,
              status: s.recording.status,
              title: s.recording.title,
              description: s.recording.description,
              readyAt: s.recording.readyAt?.toISOString() || null,
              publishedAt: s.recording.publishedAt?.toISOString() || null,
              fileName: s.recording.fileName,
              mimeType: s.recording.mimeType,
              bytes: s.recording.bytes?.toString() || null,
              durationSeconds: s.recording.durationSeconds,
              cleanupPending: !!s.recording.cleanupRequestedAt,
            }
          : null,
      })),
    };
  }
  /** Exact, non-paginated Live Class projection for its dedicated Admin page. */
  async liveClass(id: string) {
    await this.authorize('BATCHES_MANAGE');
    const session = await this.db.batchSession.findUnique({
      where: { id },
      include: {
        batch: {
          select: {
            id: true,
            name: true,
            code: true,
            timezone: true,
            courseId: true,
            course: { select: { title: true } },
            instructors: { select: { instructorId: true } },
          },
        },
        course: { select: { title: true } },
        curriculumSession: { select: { id: true, title: true } },
        item: {
          select: {
            id: true,
            title: true,
            sectionId: true,
            section: {
              select: {
                id: true,
                title: true,
                course: { select: { id: true, title: true } },
              },
            },
          },
        },
        instructor: { select: { id: true, clerkUserId: true } },
        liveAccess: {
          select: {
            timezone: true,
            meetingUrl: true,
            publishedAt: true,
            providerWebinarId: true,
          },
        },
        recording: { select: { status: true, publishedAt: true } },
        _count: { select: { attendance: true } },
      },
    });
    if (!session) throw new StudentError('NOT_FOUND');
    const instructorAssigned =
      !!session.instructorId &&
      session.batch.instructors.some(
        (row) => row.instructorId === session.instructorId,
      );
    let instructorName: string | null = null;
    if (session.instructor) {
      try {
        instructorName =
          (await this.directory.lookup([session.instructor.clerkUserId])).get(
            session.instructor.clerkUserId,
          )?.name || null;
      } catch {
        instructorName = null;
      }
    }
    const sectionId = session.sectionId || session.item?.sectionId || null;
    const courseId =
      session.courseId ||
      session.batch.courseId ||
      session.item?.section.course.id ||
      null;
    const meetingLinkPublished =
      !!session.liveAccess?.meetingUrl && !!session.liveAccess.publishedAt;
    const ready = instructorAssigned && meetingLinkPublished;
    return {
      ref: handle('session', session.id),
      batchRef: handle('batch', session.batchId),
      batchName: session.batch.name,
      batchCode: session.batch.code,
      courseRef: courseId ? handle('course', courseId) : null,
      courseTitle:
        session.course?.title ||
        session.batch.course?.title ||
        session.item?.section.course.title ||
        null,
      sectionRef: sectionId ? handle('section', sectionId) : null,
      sectionTitle:
        session.curriculumSession?.title || session.item?.section.title || null,
      itemRef: session.itemId ? handle('item', session.itemId) : null,
      itemTitle: session.item?.title || null,
      title: session.title,
      instructorRef: session.instructorId
        ? handle('instructor', session.instructorId)
        : null,
      instructorName,
      instructorAssigned,
      startsAt: session.startsAt.toISOString(),
      endsAt: session.endsAt.toISOString(),
      timezone: session.liveAccess?.timezone || session.batch.timezone || 'UTC',
      status: session.status,
      completedAt: session.completedAt?.toISOString() || null,
      meetingUrl: session.liveAccess?.meetingUrl || null,
      meetingLinkPublished,
      manualMeetingReference: session.externalTargetId,
      providerWebinarConfigured: !!session.liveAccess?.providerWebinarId,
      recordingStatus: session.recording?.status || 'NO_RECORDING',
      recordingPublished: !!session.recording?.publishedAt,
      attendanceCount: session._count.attendance,
      readiness: ready
        ? 'READY'
        : !instructorAssigned && !meetingLinkPublished
          ? 'SETUP_INCOMPLETE'
          : !instructorAssigned
            ? 'MISSING_INSTRUCTOR'
            : 'MISSING_LINK',
      guided: !!session.liveAccess,
    };
  }
  async choices(
    kind: 'courses' | 'programs' | 'instructors' | 'items' | 'batches',
    q = '',
  ) {
    await requireAnyAdminPermission(
      this.db,
      this.actorId,
      kind === 'batches'
        ? [
            'BATCHES_MANAGE',
            'ATTENDANCE_MANAGE',
            'DISCUSSIONS_MANAGE',
            'COMMUNICATIONS_MANAGE',
          ]
        : kind === 'instructors' || kind === 'items'
          ? ['BATCHES_MANAGE', 'ACADEMICS_MANAGE']
          : [
              'STUDENTS_MANAGE',
              'BATCHES_MANAGE',
              'ACADEMICS_MANAGE',
              'ATTENDANCE_MANAGE',
              'CERTIFICATES_MANAGE',
              'DISCUSSIONS_MANAGE',
            ],
    );
    if (q.length > 100) throw new StudentError('INVALID_INPUT');
    if (kind === 'batches')
      return (
        await this.db.batch.findMany({
          where: q ? { name: { contains: q, mode: 'insensitive' } } : {},
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          take: 20,
          select: { id: true, name: true },
        })
      ).map((b) => ({ ref: handle('batch', b.id), label: b.name }));
    if (kind === 'courses')
      return (
        await this.db.course.findMany({
          where: q ? { title: { contains: q, mode: 'insensitive' } } : {},
          orderBy: { title: 'asc' },
          take: 50,
        })
      ).map((c) => ({ ref: handle('course', c.id), label: c.title }));
    if (kind === 'programs')
      return (
        await this.db.program.findMany({
          where: q ? { title: { contains: q, mode: 'insensitive' } } : {},
          orderBy: { title: 'asc' },
          take: 50,
        })
      ).map((c) => ({ ref: handle('program', c.id), label: c.title }));
    if (kind === 'items')
      return (
        await this.db.learningItem.findMany({
          where: { type: 'LIVE_SESSION', section: { courseId: q } },
          include: { section: { include: { course: true } } },
          orderBy: { position: 'asc' },
          take: 50,
        })
      ).map((i) => ({ ref: handle('item', i.id), label: i.title }));
    const users = await this.db.user.findMany({
      where: {
        role: 'INSTRUCTOR',
        ...(q ? { clerkUserId: { in: await this.directory.search(q) } } : {}),
      },
      orderBy: { id: 'asc' },
      select: { id: true, clerkUserId: true },
      take: 50,
    });
    const names = await this.directory.lookup(users.map((u) => u.clerkUserId));
    return users.map((u) => ({
      ref: handle('instructor', u.id),
      label: names.get(u.clerkUserId)?.name || 'Identity unavailable',
    }));
  }
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { isolatedDatabase } from './helpers/d4-database';
import { legacyAdminPermissions } from '../src/lib/admin/permissions';
import { AdminPhase1Batches } from '../src/lib/admin/phase1-batches';
import { adminHandle, adminId } from '../src/lib/admin/handles';
import { AdminOperations } from '../src/lib/admin/operations';
import { GuidedSessions } from '../src/lib/admin/guided-sessions';
import { LiveClasses } from '../src/lib/lms/live-classes';
import { AdminRepository } from '../src/lib/admin/repository';
import { AcademicAuthoring } from '../src/lib/admin/academic/authoring';
import type { Directory } from '../src/lib/admin/directory';
import { localDayRange } from '../src/lib/admin/learning';

async function adminFixture(
  db: Awaited<ReturnType<typeof isolatedDatabase>>['db'],
) {
  const admin = await db.user.create({
    data: { clerkUserId: 'phase1_batch_admin' },
  });
  await db.userRoleAssignment.create({
    data: { userId: admin.id, role: 'ADMIN' },
  });
  await db.adminAuthorization.create({
    data: { userId: admin.id, permissions: legacyAdminPermissions },
  });
  return admin;
}

async function courseFixture(
  db: Awaited<ReturnType<typeof isolatedDatabase>>['db'],
) {
  const course = await db.course.create({
    data: {
      title: 'Phase 1 course',
      description: 'Synthetic Development course',
      thumbnailPath: '/images/campus.webp',
      thumbnailAlt: 'Campus',
      publicPath: '/#programs',
    },
  });
  const section = await db.section.create({
    data: {
      courseId: course.id,
      title: 'Session A',
      description: 'Curriculum Session A',
      position: 1,
    },
  });
  return { course, section };
}

test('Phase 1 Batch wizard creates an independent empty Batch with access disabled', async () => {
  const f = await isolatedDatabase();
  try {
    const admin = await adminFixture(f.db),
      { course } = await courseFixture(f.db);
    const ref = await new AdminPhase1Batches(f.db, admin.id).create({
      courseId: course.id,
      name: 'KPS 1',
      description: 'First synthetic cohort',
      timezone: 'Asia/Kolkata',
      startsAt: null,
      endsAt: null,
      instructorIds: [],
      schedules: [],
    });
    const batch = await f.db.batch.findUniqueOrThrow({
      where: { id: adminId('batch', ref) },
      include: { sessions: true, memberships: true },
    });
    assert.equal(batch.courseId, course.id);
    assert.equal(batch.programId, null);
    assert.equal(batch.schoolName, null);
    assert.equal(batch.name, 'KPS 1');
    assert.equal(batch.description, 'First synthetic cohort');
    assert.match(batch.code, /^ML-[A-F0-9]{18}$/);
    assert.equal(batch.status, 'PLANNED');
    assert.equal(batch.lmsAccessEnabled, false);
    assert.equal(batch.startsAt, null);
    assert.equal(batch.endsAt, null);
    assert.equal(batch.sessions.length, 0);
    assert.equal(batch.memberships.length, 0);
    assert.ok(
      await f.db.academicAudit.findFirst({
        where: { targetId: batch.id, action: 'BatchCreated' },
      }),
    );
  } finally {
    await f.cleanup();
  }
});

test('Phase 1 schedule links one Course curriculum Session to its Batch and rejects cross-course reuse', async () => {
  const f = await isolatedDatabase();
  try {
    const admin = await adminFixture(f.db),
      { course, section } = await courseFixture(f.db),
      { section: otherSection } = await courseFixture(f.db),
      instructor = await f.db.user.create({
        data: { clerkUserId: 'phase1_batch_instructor', role: 'INSTRUCTOR' },
      });
    const ref = await new AdminPhase1Batches(f.db, admin.id).create({
      courseId: course.id,
      name: 'KPS 2',
      description: null,
      timezone: 'Asia/Kolkata',
      startsAt: '2027-01-18T09:00',
      endsAt: '2027-01-18T17:00',
      instructorIds: [instructor.id],
      schedules: [
        {
          sectionId: section.id,
          localStart: '2027-01-18T10:00',
          durationMinutes: 60,
          instructorId: instructor.id,
        },
      ],
    });
    const batchId = adminId('batch', ref),
      session = await f.db.batchSession.findFirstOrThrow({
        where: { batchId },
      });
    assert.equal(session.courseId, course.id);
    assert.equal(session.sectionId, section.id);
    assert.equal(session.instructorId, instructor.id);
    assert.equal(session.status, 'SCHEDULED');
    assert.equal(session.completedAt, null);
    assert.equal(session.externalTargetId, null);
    assert.equal(session.itemId, null);
    assert.ok(
      await f.db.batchSessionLiveAccess.findUnique({
        where: { sessionId: session.id },
      }),
    );
    assert.equal(
      await f.db.batchSession.count({
        where: { batchId, sectionId: section.id },
      }),
      1,
    );
    const access = new GuidedSessions(
      f.db,
      admin.id,
      () => new Date('2027-01-18T04:20:00.000Z'),
    );
    const schedule = (await access.view(course.id, section.id, batchId))
      .schedules[0];
    assert.equal(schedule.guided, true);
    assert.equal(schedule.itemRef, null);
    assert.equal(
      schedule.curriculumSessionRef,
      adminHandle('section', section.id),
    );
    await f.db.course.update({
      where: { id: course.id },
      data: { published: true },
    });
    await f.db.section.update({
      where: { id: section.id },
      data: { published: true },
    });
    await f.db.batch.update({
      where: { id: batchId },
      data: { status: 'ACTIVE', lmsAccessEnabled: true },
    });
    const student = await f.db.user.create({
      data: {
        clerkUserId: 'phase1_batch_student',
        lmsAccessOverride: 'ENABLED',
      },
    });
    await f.db.enrollment.create({
      data: { userId: student.id, courseId: course.id },
    });
    await f.db.batchMembership.create({
      data: {
        userId: student.id,
        batchId,
        joinedAt: new Date('2027-01-01T00:00:00.000Z'),
      },
    });
    const live = new LiveClasses(
      f.db,
      student.id,
      () => new Date('2027-01-18T04:20:00.000Z'),
    );
    assert.equal((await live.list()).length, 0);
    let liveAccess = await f.db.batchSessionLiveAccess.findUniqueOrThrow({
      where: { sessionId: session.id },
    });
    await access.access(course.id, section.id, session.id, {
      action: 'SAVE',
      revision: liveAccess.revision,
      meetingUrl: 'https://webinar.gg/join/phase1-synthetic',
    });
    liveAccess = await f.db.batchSessionLiveAccess.findUniqueOrThrow({
      where: { sessionId: session.id },
    });
    await access.access(course.id, section.id, session.id, {
      action: 'PUBLISH',
      revision: liveAccess.revision,
    });
    assert.equal((await live.list()).length, 1);
    assert.equal(
      (await live.join(session.id)).url,
      'https://webinar.gg/join/phase1-synthetic',
    );
    assert.equal(
      await f.db.learningItem.count({ where: { sectionId: section.id } }),
      0,
    );
    await assert.rejects(
      new AdminOperations(f.db, admin.id).session(batchId, null, {
        title: 'Wrong course session',
        courseId: null,
        itemId: null,
        sectionId: otherSection.id,
        instructorId: instructor.id,
        startsAt: '2027-01-18T11:00:00.000Z',
        endsAt: '2027-01-18T12:00:00.000Z',
        status: 'SCHEDULED',
        externalTargetId: null,
        locationLabel: null,
      }),
      { code: 'INVALID_INPUT' },
    );
    await assert.rejects(
      new AdminOperations(f.db, admin.id).session(batchId, null, {
        title: 'Duplicate curriculum session',
        courseId: course.id,
        itemId: null,
        sectionId: section.id,
        instructorId: instructor.id,
        startsAt: '2027-01-18T05:00:00.000Z',
        endsAt: '2027-01-18T06:00:00.000Z',
        status: 'SCHEDULED',
        externalTargetId: null,
        locationLabel: null,
      }),
      { code: 'CONFLICT' },
    );
  } finally {
    await f.cleanup();
  }
});

test('Admin Live Classes categories show published schedule needs and individual occurrence readiness/history', async () => {
  const f = await isolatedDatabase();
  try {
    const admin = await adminFixture(f.db);
    const course = await f.db.course.create({
      data: {
        title: 'Live classification course',
        description: 'Synthetic',
        thumbnailPath: '/images/campus.webp',
        thumbnailAlt: 'Campus',
        publicPath: '/#programs',
        published: false,
      },
    });
    const sections = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        f.db.section.create({
          data: {
            courseId: course.id,
            title: `Live Session ${index + 1}`,
            description: 'Synthetic classification fixture',
            position: index + 1,
            published: false,
          },
        }),
      ),
    );
    const authoring = new AcademicAuthoring(f.db, admin.id);
    for (const section of sections) {
      await authoring.saveItem(course.id, section.id, null, {
        title: section.title,
        type: 'LIVE_SESSION',
        required: true,
        published: true,
      });
      await authoring.saveSection(course.id, section.id, {
        title: section.title,
        description: section.description,
        objectives: [],
        published: true,
      });
    }
    await authoring.saveCourse(course.id, {
      title: course.title,
      description: course.description,
      programId: null,
      thumbnailPath: course.thumbnailPath,
      thumbnailAlt: course.thumbnailAlt,
      publicPath: course.publicPath,
      published: true,
      academicCompletionEnabled: false,
      certificateEnabled: false,
      requiredAttendancePercent: null,
    });
    assert.equal(
      await f.db.batchSession.count(),
      0,
      'publishing course content does not create a Batch occurrence',
    );
    const batch = await f.db.batch.create({
      data: {
        code: `ML-${randomUUID().replaceAll('-', '').slice(0, 18).toUpperCase()}`,
        name: 'Live classification Batch',
        schoolName: 'Synthetic School',
        courseId: course.id,
        timezone: 'Asia/Kolkata',
        status: 'ACTIVE',
        lmsAccessEnabled: true,
      },
    });
    const instructor = await f.db.user.create({
      data: {
        clerkUserId: `live_instructor_${randomUUID()}`,
        role: 'INSTRUCTOR',
      },
    });
    await f.db.batchInstructor.create({
      data: { batchId: batch.id, instructorId: instructor.id },
    });
    const { start: todayStart, end: tomorrowStart } = localDayRange(
      new Date(),
      'Asia/Kolkata',
    );
    const today = new Date(todayStart.getTime() + 10 * 60 * 60 * 1000);
    const upcoming = new Date(tomorrowStart.getTime() + 10 * 60 * 60 * 1000);
    const past = new Date(todayStart.getTime() - 14 * 60 * 60 * 1000);
    const createOccurrence = async (
      title: string,
      sectionId: string,
      startsAt: Date,
      options: {
        status?: 'SCHEDULED' | 'HELD' | 'CANCELLED';
        instructorId?: string | null;
        link?: boolean;
      } = {},
    ) => {
      const session = await f.db.batchSession.create({
        data: {
          batchId: batch.id,
          title,
          startsAt,
          endsAt: new Date(startsAt.getTime() + 60 * 60 * 1000),
          courseId: course.id,
          sectionId,
          instructorId:
            options.instructorId === undefined
              ? instructor.id
              : options.instructorId,
          status: options.status || 'SCHEDULED',
          completedAt:
            options.status === 'HELD'
              ? new Date(startsAt.getTime() + 60 * 60 * 1000)
              : null,
        },
      });
      if (options.link) {
        await f.db.batchSessionLiveAccess.create({
          data: {
            sessionId: session.id,
            requestId: randomUUID(),
            fingerprint: createHash('sha256')
              .update(randomUUID())
              .digest('hex'),
            revision: randomUUID(),
            timezone: 'Asia/Kolkata',
            meetingUrl: 'https://webinar.gg/join/synthetic-class',
            publishedAt: new Date(startsAt.getTime() - 24 * 60 * 60 * 1000),
          },
        });
      }
      return session;
    };
    const todayMissingLink = await createOccurrence(
      'Today missing link',
      sections[0].id,
      today,
    );
    const upcomingMissingInstructor = await createOccurrence(
      'Upcoming missing instructor',
      sections[1].id,
      upcoming,
      { instructorId: null, link: true },
    );
    const upcomingIncomplete = await createOccurrence(
      'Upcoming setup incomplete',
      sections[2].id,
      upcoming,
      { instructorId: null },
    );
    const upcomingReady = await createOccurrence(
      'Upcoming ready class',
      sections[3].id,
      upcoming,
      { link: true },
    );
    const pastHeld = await createOccurrence(
      'Past held class',
      sections[4].id,
      past,
      { status: 'HELD' },
    );
    const pastCancelled = await createOccurrence(
      'Past cancelled class',
      sections[5].id,
      past,
      { status: 'CANCELLED' },
    );
    const pastOverdue = await createOccurrence(
      'Past but not held',
      sections[6].id,
      past,
    );
    const directory: Directory = {
      search: async () => [],
      lookup: async (ids) =>
        new Map(
          ids.map((id) => [
            id,
            {
              name: 'Synthetic instructor',
              email: 'instructor@example.test',
              phone: null,
              status: 'Active' as const,
            },
          ]),
        ),
    };
    const repository = new AdminRepository(f.db, admin.id, directory);
    const toSchedule = await repository.batch(batch.id, {
      sessionGroup: 'To Schedule',
    });
    assert.deepEqual(
      toSchedule.scheduleNeeds.map((row) => row.title),
      ['Live Session 6', 'Live Session 8'],
      'an unscheduled published Session and a cancelled Session are available to schedule again',
    );
    assert.equal(toSchedule.sessionCounts.Today, 1);
    assert.equal(toSchedule.sessionCounts.Upcoming, 3);
    assert.equal(toSchedule.sessionCounts.Past, 3);

    const todayRows = await repository.batch(batch.id, {
      sessionGroup: 'Today',
    });
    assert.deepEqual(
      todayRows.sessions.map((row) => row.ref),
      [adminHandle('session', todayMissingLink.id)],
    );
    assert.equal(todayRows.sessions[0].readiness.status, 'MISSING_LINK');
    assert.deepEqual(todayRows.sessions[0].readiness.missing, ['Meeting link']);

    const upcomingRows = await repository.batch(batch.id, {
      sessionGroup: 'Upcoming',
    });
    const upcomingReadiness = new Map(
      upcomingRows.sessions.map((row) => [row.title, row.readiness]),
    );
    assert.equal(
      upcomingReadiness.get('Upcoming missing instructor')?.status,
      'MISSING_INSTRUCTOR',
    );
    assert.equal(
      upcomingReadiness.get('Upcoming setup incomplete')?.status,
      'SETUP_INCOMPLETE',
    );
    assert.equal(
      upcomingReadiness.get('Upcoming ready class')?.status,
      'READY',
    );

    const pastRows = await repository.batch(batch.id, { sessionGroup: 'Past' });
    const pastStatus = new Map(
      pastRows.sessions.map((row) => [row.title, row.status]),
    );
    assert.equal(pastStatus.get('Past held class'), 'HELD');
    assert.equal(pastStatus.get('Past cancelled class'), 'CANCELLED');
    assert.equal(pastStatus.get('Past but not held'), 'SCHEDULED');
    assert.ok(
      pastRows.sessions.some(
        (row) => row.ref === adminHandle('session', pastOverdue.id),
      ),
    );
    assert.ok(
      pastRows.sessions.some(
        (row) => row.ref === adminHandle('session', pastHeld.id),
      ),
    );
    assert.ok(
      pastRows.sessions.some(
        (row) => row.ref === adminHandle('session', pastCancelled.id),
      ),
    );
    assert.equal(
      pastRows.sessions.some(
        (row) =>
          row.ref === adminHandle('session', upcomingMissingInstructor.id),
      ),
      false,
    );
    assert.equal(
      pastRows.sessions.some(
        (row) => row.ref === adminHandle('session', upcomingIncomplete.id),
      ),
      false,
    );
    assert.equal(
      pastRows.sessions.some(
        (row) => row.ref === adminHandle('session', upcomingReady.id),
      ),
      false,
    );
  } finally {
    await f.cleanup();
  }
});

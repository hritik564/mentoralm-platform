import test from 'node:test';
import assert from 'node:assert/strict';
import { isolatedDatabase } from './helpers/d4-database';
import { legacyAdminPermissions } from '../src/lib/admin/permissions';
import { AdminPhase1Batches } from '../src/lib/admin/phase1-batches';
import { adminHandle, adminId } from '../src/lib/admin/handles';
import { AdminOperations } from '../src/lib/admin/operations';
import { GuidedSessions } from '../src/lib/admin/guided-sessions';
import { LiveClasses } from '../src/lib/lms/live-classes';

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

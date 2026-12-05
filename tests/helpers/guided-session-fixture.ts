import { programsFixture, courseData } from './programs-v2';
import { GuidedSessions } from '../../src/lib/admin/guided-sessions';
import { adminHandle } from '../../src/lib/admin/handles';
export async function guidedFixture() {
  const f = await programsFixture(),
    { db, authoring: r } = f;
  await db.adminAuthorization.update({
    where: { userId: f.admin.id },
    data: { permissions: ['ACADEMICS_MANAGE', 'BATCHES_MANAGE'] },
  });
  const p = await r.saveProgram(null, { title: 'YoungMinds' }),
    course = await r.saveCourse(null, { ...courseData, programId: p }),
    section = await r.saveSection(course, null, {
      title: 'Session 01 — AI introduction',
      description: 'Start here',
      objectives: [],
      published: false,
    });
  const batches = [];
  for (const code of ['SCHOOL-A', 'SCHOOL-B'])
    batches.push(
      await db.batch.create({
        data: {
          name: code,
          code,
          courseId: course,
          status: 'ACTIVE',
          lmsAccessEnabled: true,
        },
      }),
    );
  const instructor = await db.user.create({
    data: { clerkUserId: 'guided_browser_instructor', role: 'INSTRUCTOR' },
  });
  for (const b of batches)
    await db.batchInstructor.create({
      data: { batchId: b.id, instructorId: instructor.id },
    });
  const student = await db.user.create({
    data: {
      clerkUserId: 'guided_browser_student',
      lmsAccessOverride: 'ENABLED',
    },
  });
  await db.enrollment.create({
    data: { courseId: course, userId: student.id },
  });
  await db.batchMembership.create({
    data: {
      batchId: batches[0].id,
      userId: student.id,
      joinedAt: new Date('2029-01-01'),
    },
  });
  return {
    ...f,
    course,
    section,
    batches,
    instructor,
    student,
    ref: adminHandle('course', course),
    sectionRef: adminHandle('section', section),
    guided: new GuidedSessions(
      db,
      f.admin.id,
      () => new Date('2030-01-01T09:00Z'),
    ),
  };
}

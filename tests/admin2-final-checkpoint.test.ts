import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  adminPathPermission,
  adminWritePermission,
} from '../src/lib/admin/permissions';
import { adminDestination, adminHref } from '../src/lib/platform/domains';
import { quizBuilderSaveInput } from '../src/lib/admin/quiz-builder';
import { QuizBuilder } from '../src/lib/admin/quiz-builder';
import { Attempts } from '../src/lib/lms/attempts';
import { legacyAdminPermissions } from '../src/lib/admin/permissions';
import { AdminOperations } from '../src/lib/admin/operations';
import {
  AdminBatchEnrollment,
  registrationTokenDigest,
} from '../src/lib/admin/batch-enrollment';
import { isolatedDatabase } from './helpers/d4-database';
import { batchRegistrationEnabled } from '../src/lib/platform/batch-registration';

const draft = {
  action: 'SAVE_DRAFT',
  title: 'Session A quiz',
  instructions: 'Choose the best answer.',
  passingPercent: 70,
  attemptLimit: null,
  reviewAnswers: false,
  questions: [
    {
      ref: null,
      prompt: 'Which is correct?',
      points: 2,
      options: [
        { label: 'Correct', correct: true },
        { label: 'Other', correct: false },
      ],
    },
  ],
};

test('Session-first quiz accepts one correct MCQ and rejects invalid answer keys', () => {
  assert.equal(quizBuilderSaveInput.safeParse(draft).success, true);
  assert.equal(
    quizBuilderSaveInput.safeParse({
      ...draft,
      questions: [
        {
          ...draft.questions[0],
          options: draft.questions[0].options.map((option) => ({
            ...option,
            correct: false,
          })),
        },
      ],
    }).success,
    false,
  );
  assert.equal(
    quizBuilderSaveInput.safeParse({
      ...draft,
      questions: [
        { ...draft.questions[0], ref: 'question_abc' },
        { ...draft.questions[0], ref: 'question_abc' },
      ],
    }).success,
    false,
  );
  assert.equal(
    quizBuilderSaveInput.safeParse({ ...draft, questions: [] }).success,
    false,
  );
});

test('published Session quiz uses the canonical authorized student attempt and grading path', async () => {
  const f = await isolatedDatabase();
  try {
    const admin = await f.db.user.create({
      data: { clerkUserId: 'admin2_final_quiz_admin' },
    });
    await f.db.userRoleAssignment.create({
      data: { userId: admin.id, role: 'ADMIN' },
    });
    await f.db.adminAuthorization.create({
      data: { userId: admin.id, permissions: legacyAdminPermissions },
    });
    const student = await f.db.user.create({
      data: {
        clerkUserId: 'admin2_final_quiz_student',
        lmsAccessOverride: 'ENABLED',
      },
    });
    const other = await f.db.user.create({
      data: {
        clerkUserId: 'admin2_final_quiz_other_student',
        lmsAccessOverride: 'ENABLED',
      },
    });
    const course = await f.db.course.create({
      data: {
        title: 'Synthetic Quiz Course',
        description: 'Isolated Test course',
        published: true,
        thumbnailPath: '/images/campus.webp',
        thumbnailAlt: 'Campus',
        publicPath: '/#programs',
      },
    });
    const section = await f.db.section.create({
      data: {
        courseId: course.id,
        title: 'Session A',
        position: 1,
        published: true,
      },
    });
    await f.db.enrollment.create({
      data: { userId: student.id, courseId: course.id },
    });

    const builder = new QuizBuilder(f.db, admin.id);
    const itemId = await builder.save(course.id, section.id, null, {
      ...draft,
      title: 'Session A knowledge check',
      action: 'PUBLISH',
      passingPercent: 50,
      questions: [
        {
          ref: null,
          prompt: 'Which answer is correct?',
          points: 2,
          options: [
            { label: 'Correct choice', correct: true },
            { label: 'Distractor', correct: false },
          ],
        },
      ],
    });
    const item = await f.db.learningItem.findUniqueOrThrow({
      where: { id: itemId },
      include: {
        activity: {
          include: {
            questions: {
              include: {
                question: {
                  include: { options: { orderBy: { position: 'asc' } } },
                },
              },
            },
          },
        },
      },
    });
    assert.equal(item.type, 'QUIZ');
    assert.equal(item.published, true);
    assert.equal(item.activity?.published, true);
    assert.equal(item.activity?.questions.length, 1);
    const link = item.activity!.questions[0];
    const correctOption = link.question.options.find(
      (option) => option.correct,
    );
    assert.ok(correctOption);

    const studentAttempts = new Attempts(f.db, student.id);
    const started = await studentAttempts.start(course.id, item.id);
    assert.doesNotMatch(JSON.stringify(started), /"correct"/);
    assert.equal(started.questions.length, 1);
    await assert.rejects(
      new Attempts(f.db, other.id).start(course.id, item.id),
      {
        code: 'NOT_FOUND',
      },
    );
    await studentAttempts.save(course.id, item.id, started.id, {
      answers: [
        {
          questionId: started.questions[0].id,
          optionIds: [correctOption.id],
        },
      ],
    });
    const submitted = await studentAttempts.submit(
      course.id,
      item.id,
      started.id,
    );
    assert.equal(submitted.score, 2);
    assert.equal(submitted.passed, true);
    assert.equal(
      await f.db.academicAudit.count({
        where: { targetId: item.id, action: 'AcademicActivitySaved' },
      }),
      1,
    );

    await builder.unpublish(course.id, section.id, item.id);
    await assert.rejects(studentAttempts.view(course.id, item.id), {
      code: 'NOT_FOUND',
    });
    assert.equal(
      await f.db.academicAttempt.count({ where: { activityId: item.id } }),
      1,
    );
  } finally {
    await f.cleanup();
  }
});

test('Batch registration preview is read-only and exposes only the intended Course and Batch', async () => {
  const f = await isolatedDatabase();
  try {
    const creator = await f.db.user.create({
      data: { clerkUserId: 'admin2_final_registration_creator' },
    });
    const course = await f.db.course.create({
      data: {
        title: 'Synthetic Registration Course',
        description: 'Isolated Test course',
        published: true,
        thumbnailPath: '/images/campus.webp',
        thumbnailAlt: 'Campus',
        publicPath: '/#programs',
      },
    });
    const batch = await f.db.batch.create({
      data: {
        code: 'ADMIN2-FINAL-REG',
        name: 'Synthetic Registration Batch',
        courseId: course.id,
        status: 'ACTIVE',
        lmsAccessEnabled: true,
      },
    });
    const token = 'A'.repeat(43);
    await f.db.batchRegistrationLink.create({
      data: {
        batchId: batch.id,
        mode: 'ROSTER_MATCH',
        tokenDigest: registrationTokenDigest(token),
        createdById: creator.id,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const service = new AdminBatchEnrollment(f.db, creator.id, {} as never);
    const preview = await service.registrationPreview(token);
    const { expiresAt, ...safePreview } = preview;
    assert.deepEqual(safePreview, {
      batchName: 'Synthetic Registration Batch',
      courseTitle: 'Synthetic Registration Course',
      eligibilityMode: 'ROSTER_MATCH',
      codeRequired: false,
      available: true,
    });
    assert.ok(Number.isFinite(Date.parse(expiresAt)));
    assert.ok(Date.parse(expiresAt) > Date.now());
    assert.doesNotMatch(JSON.stringify(preview), /token|digest|student|email/i);
    assert.equal(await f.db.user.count(), 1);
    assert.equal(await f.db.enrollment.count(), 0);
    assert.equal(await f.db.batchMembership.count(), 0);
    await assert.rejects(service.registrationPreview('B'.repeat(43)), {
      code: 'NOT_FOUND',
    });
  } finally {
    await f.cleanup();
  }
});

test('Admin routes and cancellation audit use existing least-privilege permissions', () => {
  assert.equal(
    adminPathPermission('/admin/learning/classes'),
    'BATCHES_MANAGE',
  );
  assert.equal(
    adminPathPermission('/admin/learning/classes/session-ref'),
    'BATCHES_MANAGE',
  );
  assert.equal(
    adminPathPermission('/admin/assignments/course-ref/section-ref'),
    'ACADEMICS_MANAGE',
  );
  assert.equal(adminWritePermission('BatchSessionCancelled'), 'BATCHES_MANAGE');
});

test('Admin URL boundary admits only approved Live Class and Course Session quiz details', () => {
  for (const path of [
    '/admin/learning/classes/session_ref-123',
    '/admin/assignments/course_ref-123/session_ref-456',
  ]) {
    assert.equal(adminHref(path), path);
    assert.equal(adminDestination(path), path);
  }
  assert.throws(() => adminHref('/admin/learning/classes/session/extra'));
  assert.equal(
    adminDestination('/admin/assignments/course/session/extra'),
    '/admin',
  );
});

test('Manage Live Class cancellation is audited, revokes the published link, and rejects held classes', async () => {
  const f = await isolatedDatabase();
  try {
    const admin = await f.db.user.create({
      data: { clerkUserId: 'admin2_final_live_class_admin' },
    });
    await f.db.userRoleAssignment.create({
      data: { userId: admin.id, role: 'ADMIN' },
    });
    await f.db.adminAuthorization.create({
      data: { userId: admin.id, permissions: legacyAdminPermissions },
    });
    const course = await f.db.course.create({
      data: {
        title: 'Synthetic Class Course',
        description: 'Isolated Test course',
        thumbnailPath: '/images/campus.webp',
        thumbnailAlt: 'Campus',
        publicPath: '/#programs',
      },
    });
    const batch = await f.db.batch.create({
      data: {
        code: 'ADMIN2-FINAL-CANCEL',
        name: 'Synthetic Batch',
        courseId: course.id,
        timezone: 'UTC',
      },
    });
    const scheduled = await f.db.batchSession.create({
      data: {
        batchId: batch.id,
        courseId: course.id,
        title: 'Synthetic scheduled class',
        startsAt: new Date('2027-01-01T10:00:00.000Z'),
        endsAt: new Date('2027-01-01T11:00:00.000Z'),
      },
    });
    const initialRevision = randomUUID();
    await f.db.batchSessionLiveAccess.create({
      data: {
        sessionId: scheduled.id,
        requestId: randomUUID(),
        fingerprint: randomBytes(32).toString('hex'),
        revision: initialRevision,
        timezone: 'UTC',
        meetingUrl: 'https://webinar.gg/synthetic-class',
        publishedAt: new Date(),
      },
    });
    const held = await f.db.batchSession.create({
      data: {
        batchId: batch.id,
        courseId: course.id,
        title: 'Synthetic held class',
        startsAt: new Date('2026-01-01T10:00:00.000Z'),
        endsAt: new Date('2026-01-01T11:00:00.000Z'),
        status: 'HELD',
      },
    });
    const operations = new AdminOperations(f.db, admin.id);
    assert.deepEqual(await operations.cancelSession(scheduled.id), {
      cancelled: true,
    });
    assert.equal(
      (
        await f.db.batchSession.findUniqueOrThrow({
          where: { id: scheduled.id },
        })
      ).status,
      'CANCELLED',
    );
    const access = await f.db.batchSessionLiveAccess.findUniqueOrThrow({
      where: { sessionId: scheduled.id },
    });
    assert.equal(access.publishedAt, null);
    assert.notEqual(access.revision, initialRevision);
    assert.equal(
      await f.db.academicAudit.count({
        where: {
          targetId: scheduled.id,
          action: 'BatchSessionCancelled',
          actorId: admin.id,
        },
      }),
      1,
    );
    await assert.rejects(operations.cancelSession(held.id), {
      code: 'CONFLICT',
    });
  } finally {
    await f.cleanup();
  }
});

test('public Batch admission stays disabled in Production and staging', () => {
  assert.equal(
    batchRegistrationEnabled({
      NODE_ENV: 'production',
      MENTORALM_ENV: 'production',
    }),
    false,
  );
  assert.equal(
    batchRegistrationEnabled({
      NODE_ENV: 'production',
      MENTORALM_ENV: 'staging',
    }),
    false,
  );
  assert.equal(
    batchRegistrationEnabled({
      NODE_ENV: 'development',
      MENTORALM_ENV: 'development',
    }),
    true,
  );
  assert.equal(
    batchRegistrationEnabled({
      NODE_ENV: 'development',
      MENTORALM_BATCH_REGISTRATION_ENABLED: 'false',
    }),
    false,
  );
});

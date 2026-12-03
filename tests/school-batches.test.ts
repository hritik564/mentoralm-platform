import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { schoolFixture } from './helpers/school-batches';
import { isolatedDatabase } from './helpers/d4-database';
import { GuidedBatches } from '../src/lib/admin/guided-batches';
import { GuidedSessions } from '../src/lib/admin/guided-sessions';
import { AdminOperations } from '../src/lib/admin/operations';
import { adminId } from '../src/lib/admin/handles';
import { migrationManifest } from '../src/lib/production/migrations';
const input = {
  schoolName: 'Kishan Public School',
  name: 'Basic – Batch A',
  code: 'KPS-BASIC-A',
  timezone: 'Asia/Kolkata',
  localStart: '2030-01-01T08:00',
  localEnd: '2030-12-31T18:00',
  status: 'PLANNED',
  revision: null,
  instructorIds: [],
};
const denies = (p: Promise<unknown>, code: string) =>
  assert.rejects(p, (e: unknown) => (e as { code?: string }).code === code);
test('School Batch canonical workflow, permissions, isolation and history', async (t) => {
  const f = await schoolFixture(),
    { db, repo } = f;
  try {
    let id = '';
    await t.test(
      'create correct direct scope, school metadata and atomic instructor; no access grant',
      async () => {
        const before = {
          users: await db.user.count(),
          profiles: await db.studentProfile.count(),
          enrollments: await db.enrollment.count(),
          grants: await db.marketplaceEntitlement.count(),
        };
        id = await repo.save(f.course, null, {
          ...input,
          instructorIds: [f.instructor.id],
        });
        const b = await db.batch.findUniqueOrThrow({ where: { id } });
        assert.equal(b.courseId, f.course);
        assert.equal(b.programId, null);
        assert.equal(b.schoolName, input.schoolName);
        assert.equal(b.timezone, input.timezone);
        assert.equal(b.lmsAccessEnabled, false);
        assert.ok(b.managementRevision);
        assert.equal(
          await db.batchInstructor.count({ where: { batchId: id } }),
          1,
        );
        assert.deepEqual(
          {
            users: await db.user.count(),
            profiles: await db.studentProfile.count(),
            enrollments: await db.enrollment.count(),
            grants: await db.marketplaceEntitlement.count(),
          },
          before,
        );
      },
    );
    await t.test(
      'input scope mismatch and wrong-Course edit/read rejected',
      async () => {
        await denies(
          repo.save(f.course, null, {
            ...input,
            code: 'MISMATCH',
            programId: 'other',
          }),
          'INVALID_INPUT',
        );
        await denies(repo.view(f.other, id), 'NOT_FOUND');
        await denies(
          repo.save(f.other, id, {
            ...input,
            revision: (await repo.view(f.course, id)).revision,
          }),
          'NOT_FOUND',
        );
      },
    );
    await t.test(
      'duplicate code and invalid dates/timezone reject without partial records',
      async () => {
        await denies(repo.save(f.course, null, input), 'CONFLICT');
        await denies(
          repo.save(f.course, null, {
            ...input,
            code: 'BAD-DATE',
            localEnd: input.localStart,
          }),
          'INVALID_INPUT',
        );
        await denies(
          repo.save(f.course, null, {
            ...input,
            code: 'BAD-ZONE',
            timezone: 'Not/AZone',
          }),
          'INVALID_INPUT',
        );
        await denies(
          repo.save(f.course, null, {
            ...input,
            code: 'BAD-TEXT',
            schoolName: '<unsafe>',
          }),
          'INVALID_INPUT',
        );
        await denies(
          repo.save(f.course, null, {
            ...input,
            code: 'BAD-TEACHER',
            instructorIds: [f.staff.id],
          }),
          'NOT_FOUND',
        );
        assert.equal(await db.batch.count(), 1);
      },
    );
    await t.test(
      'same-named schools do not create institution identities or duplicate curriculum',
      async () => {
        await repo.save(f.course, null, {
          ...input,
          code: 'KPS-BASIC-B',
          name: 'Basic – Batch B',
        });
        assert.equal((await repo.list(f.course)).total, 2);
        assert.equal(await db.course.count(), 2);
        assert.equal(await db.batchMembership.count(), 0);
      },
    );
    await t.test(
      'metadata edit and stale edit rejection including legacy edits',
      async () => {
        const view = await repo.view(f.course, id);
        await repo.save(f.course, id, {
          ...input,
          name: 'Renamed Batch',
          revision: view.revision,
        });
        await denies(
          repo.save(f.course, id, { ...input, revision: view.revision }),
          'CONFLICT',
        );
        const current = await repo.view(f.course, id),
          legacy = new AdminOperations(db, f.admin.id);
        await legacy.saveBatch(id, {
          name: 'Legacy label',
          code: input.code,
          status: 'ACTIVE',
          courseId: f.course,
          programId: null,
          startsAt: '2030-01-01T02:30:00.000Z',
          endsAt: '2030-12-31T12:30:00.000Z',
          lmsAccessEnabled: false,
        });
        await denies(
          repo.save(f.course, id, { ...input, revision: current.revision }),
          'CONFLICT',
        );
        assert.equal(
          (await db.batch.findUniqueOrThrow({ where: { id } })).schoolName,
          input.schoolName,
        );
      },
    );
    await t.test(
      'instructor search, assign/remove and invalid persisted role',
      async () => {
        assert.equal(
          (await repo.instructors(f.course, { q: 'Teacher' })).rows[0].name,
          'School Teacher',
        );
        await denies(
          repo.assign(f.course, id, {
            revision: (await repo.view(f.course, id)).revision,
            instructorId: f.staff.id,
            assigned: true,
          }),
          'NOT_FOUND',
        );
        await repo.assign(f.course, id, {
          revision: (await repo.view(f.course, id)).revision,
          instructorId: f.instructor.id,
          assigned: false,
        });
        await repo.assign(f.course, id, {
          revision: (await repo.view(f.course, id)).revision,
          instructorId: f.instructor.id,
          assigned: true,
        });
      },
    );
    await t.test(
      'guided scheduling reuses content; removal/date shrink blocked; held history preserved',
      async () => {
        const section = await f.authoring.saveSection(f.course, null, {
          title: 'First session',
          description: null,
          published: false,
        });
        const g = new GuidedSessions(
          db,
          f.admin.id,
          () => new Date('2029-01-01'),
        );
        const sid = await g.schedule(f.course, section, null, {
          requestId: randomUUID(),
          batchId: id,
          itemId: null,
          instructorId: f.instructor.id,
          localStart: '2030-02-01T16:00',
          timezone: input.timezone,
          durationMinutes: 60,
          status: 'SCHEDULED',
        });
        const before = await db.batchSession.findUniqueOrThrow({
          where: { id: sid },
        });
        await denies(
          repo.assign(f.course, id, {
            revision: (await repo.view(f.course, id)).revision,
            instructorId: f.instructor.id,
            assigned: false,
          }),
          'CONFLICT',
        );
        await denies(
          repo.save(f.course, id, {
            ...input,
            localEnd: '2030-01-02T08:00',
            revision: (await repo.view(f.course, id)).revision,
          }),
          'CONFLICT',
        );
        await db.batchSession.update({
          where: { id: sid },
          data: { status: 'HELD' },
        });
        await repo.assign(f.course, id, {
          revision: (await repo.view(f.course, id)).revision,
          instructorId: f.instructor.id,
          assigned: false,
        });
        const after = await db.batchSession.findUniqueOrThrow({
          where: { id: sid },
        });
        assert.equal(after.instructorId, before.instructorId);
        assert.equal(after.itemId, before.itemId);
        assert.equal(after.courseId, before.courseId);
        assert.equal(await db.attendanceRecord.count(), 0);
        const v = await repo.view(f.course, id);
        assert.equal(v.sessions.total, 1);
        assert.equal(v.sections.length, 1);
      },
    );
    await t.test(
      'student roster exact Batch and permission; no membership/enrollment mutations',
      async () => {
        const student = await db.user.create({
            data: { clerkUserId: 'school_student_a' },
          }),
          other = await db.user.create({
            data: { clerkUserId: 'school_student_b' },
          });
        await db.batchMembership.create({
          data: { batchId: id, userId: student.id },
        });
        const second = (
          await db.batch.findFirstOrThrow({ where: { id: { not: id } } })
        ).id;
        await db.batchMembership.create({
          data: { batchId: second, userId: other.id },
        });
        const roster = await repo.students(f.course, id);
        assert.equal(roster.total, 1);
        assert.equal(adminId('student', roster.rows[0].ref), student.id);
        assert.equal((await repo.view(f.course, id)).students, 1);
        await db.adminAuthorization.update({
          where: { userId: f.admin.id },
          data: { permissions: ['ACADEMICS_MANAGE', 'BATCHES_MANAGE'] },
        });
        await denies(repo.students(f.course, id), 'FORBIDDEN');
        assert.equal((await repo.view(f.course, id)).canStudents, false);
        assert.equal(await db.enrollment.count(), 0);
        assert.equal(await db.marketplaceDelivery.count(), 0);
      },
    );
    await t.test(
      'pagination/search/filter includes every directly scoped Batch',
      async () => {
        await db.batch.createMany({
          data: Array.from({ length: 23 }, (_, i) => ({
            code: `PAGE-${i}`,
            name: `Page ${i}`,
            courseId: f.course,
            status: 'PLANNED' as const,
          })),
        });
        await db.batch.create({
          data: {
            code: 'PROGRAM-ONLY',
            name: 'Legacy Program scope',
            programId: f.program,
          },
        });
        assert.equal((await repo.list(f.course)).total, 25);
        assert.equal((await repo.list(f.course, { page: '2' })).rows.length, 5);
        assert.equal(
          (await repo.list(f.course, { q: 'Page', status: 'PLANNED' })).total,
          23,
        );
        await denies(repo.list(f.course, { page: '0' }), 'INVALID_INPUT');
        await denies(
          repo.list(f.course, { status: 'invented' }),
          'INVALID_INPUT',
        );
      },
    );
    await t.test(
      'pagination for sessions, instructors and scoped students is explicit',
      async () => {
        const otherBatch = await db.batch.findFirstOrThrow({
          where: { id: { not: id }, courseId: f.course },
        });
        await db.batchSession.createMany({
          data: Array.from({ length: 23 }, (_, i) => ({
            batchId: id,
            courseId: f.course,
            title: `Paged class ${i}`,
            startsAt: new Date('2030-03-01T10:00Z'),
            endsAt: new Date('2030-03-01T11:00Z'),
          })),
        });
        const v = await repo.view(f.course, id, { page: '2', sessions: 'ALL' });
        assert.equal(v.sessions.total, 24);
        assert.equal(v.sessions.rows.length, 4);
        assert.equal(
          (await repo.view(f.course, id, { sessions: 'UPCOMING' })).sessions
            .total,
          23,
        );
        assert.equal(
          (await repo.view(f.course, id, { sessions: 'HISTORY' })).sessions
            .total,
          1,
        );
        await db.user.createMany({
          data: Array.from({ length: 22 }, (_, i) => ({
            clerkUserId: `paged_teacher_${i}`,
            role: 'INSTRUCTOR' as const,
          })),
        });
        assert.equal(
          (await repo.instructors(f.course, { page: '2' })).rows.length,
          3,
        );
        const students = [];
        for (let i = 0; i < 21; i++)
          students.push(
            await db.user.create({
              data: { clerkUserId: `paged_student_${i}` },
            }),
          );
        await db.batchMembership.createMany({
          data: students.map((u) => ({ batchId: id, userId: u.id })),
        });
        await db.enrollment.create({
          data: { userId: students[0].id, courseId: f.course },
        });
        await db.adminAuthorization.update({
          where: { userId: f.admin.id },
          data: {
            permissions: [
              'ACADEMICS_MANAGE',
              'BATCHES_MANAGE',
              'STUDENTS_MANAGE',
            ],
          },
        });
        const roster = await repo.students(f.course, id, { page: '2' });
        assert.equal(roster.total, 22);
        assert.equal(roster.rows.length, 2);
        assert.equal((await repo.view(f.course, id)).enrolled, 1);
        assert.equal((await repo.students(f.course, otherBatch.id)).total, 1);
      },
    );
    await t.test(
      'explicit Batch and occurrence handoff bypasses bounded discovery safely',
      async () => {
        const section = await db.section.findFirstOrThrow({
          where: { courseId: f.course },
        });
        const occurrence = await db.batchSession.findFirstOrThrow({
          where: { batchId: id, itemId: { not: null } },
        });
        await db.batch.createMany({
          data: Array.from({ length: 60 }, (_, i) => ({
            code: `DISCOVERY-${i}`,
            name: `Discovery ${i}`,
            courseId: f.course,
            status: 'ACTIVE' as const,
          })),
        });
        const late = await db.batch.create({
          data: {
            id: 'zz_late_batch',
            code: 'LATE-BATCH',
            name: 'Late Batch',
            courseId: f.course,
            status: 'ACTIVE',
          },
        });
        await db.batchSession.createMany({
          data: Array.from({ length: 101 }, (_, i) => ({
            batchId: late.id,
            courseId: f.course,
            itemId: occurrence.itemId,
            title: `Earlier ${i}`,
            startsAt: new Date('2030-06-01T10:00Z'),
            endsAt: new Date('2030-06-01T11:00Z'),
          })),
        });
        const target = await db.batchSession.create({
          data: {
            batchId: late.id,
            courseId: f.course,
            itemId: occurrence.itemId,
            title: 'Selected beyond page limit',
            startsAt: new Date('2030-12-01T10:00Z'),
            endsAt: new Date('2030-12-01T11:00Z'),
          },
        });
        const g = new GuidedSessions(db, f.admin.id);
        assert.equal(
          (await g.view(f.course, section.id)).batches.some(
            (b) => adminId('batch', b.ref) === late.id,
          ),
          false,
        );
        const chosen = await g.view(f.course, section.id, late.id, target.id);
        assert.equal(chosen.batches.length, 1);
        assert.equal(chosen.schedules.length, 1);
        assert.equal(adminId('session', chosen.schedules[0].ref), target.id);
        await denies(g.view(f.other, section.id, id), 'NOT_FOUND');
        await denies(
          new AdminOperations(db, f.admin.id).saveBatch(id, {
            name: 'Rebound',
            code: input.code,
            courseId: f.other,
            programId: null,
            startsAt: null,
            endsAt: null,
            status: 'ACTIVE',
            lmsAccessEnabled: false,
          }),
          'CONFLICT',
        );
      },
    );
    await t.test(
      'Batch-only can manage metadata, cannot author/schedule; revocation fails closed',
      async () => {
        await db.adminAuthorization.update({
          where: { userId: f.staff.id },
          data: { permissions: ['BATCHES_MANAGE'] },
        });
        const staff = new GuidedBatches(db, f.staff.id, f.directory);
        assert.equal((await staff.view(f.course, id)).canSchedule, false);
        const section = await db.section.findFirstOrThrow();
        await denies(
          new GuidedSessions(db, f.staff.id).view(f.course, section.id),
          'FORBIDDEN',
        );
        await db.adminAuthorization.update({
          where: { userId: f.staff.id },
          data: { permissions: ['ACADEMICS_MANAGE'] },
        });
        await denies(staff.list(f.course), 'FORBIDDEN');
        await denies(
          staff.assign(f.course, id, {
            revision: null,
            instructorId: f.instructor.id,
            assigned: true,
          }),
          'FORBIDDEN',
        );
      },
    );
    await t.test(
      'directory wait followed by permission revocation cannot leak roster',
      async () => {
        await db.adminAuthorization.update({
          where: { userId: f.staff.id },
          data: { permissions: ['BATCHES_MANAGE', 'STUDENTS_MANAGE'] },
        });
        const r = new GuidedBatches(db, f.staff.id, {
          ...f.directory,
          lookup: async (ids) => {
            await db.adminAuthorization.update({
              where: { userId: f.staff.id },
              data: { permissions: [] },
            });
            return f.directory.lookup(ids);
          },
        });
        await denies(r.students(f.course, id), 'FORBIDDEN');
      },
    );
    assert.ok(
      await db.academicAudit.count({
        where: { action: 'BatchInstructorChanged' },
      }),
    );
  } finally {
    await f.cleanup();
  }
});
test('PostgreSQL duplicate creation and stale concurrent updates preserve a single winner', async () => {
  const f = await schoolFixture();
  try {
    const created = await Promise.allSettled([
      f.repo.save(f.course, null, input),
      f.repo.save(f.course, null, input),
    ]);
    assert.equal(created.filter((r) => r.status === 'fulfilled').length, 1);
    for (const r of created)
      if (r.status === 'rejected') assert.equal(r.reason.code, 'CONFLICT');
    assert.equal(await f.db.batch.count(), 1);
    const b = await f.db.batch.findFirstOrThrow();
    const v = await f.repo.view(f.course, b.id);
    const changed = await Promise.allSettled(
      ['A', 'B'].map((n) =>
        f.repo.save(f.course, b.id, {
          ...input,
          name: n,
          revision: v.revision,
        }),
      ),
    );
    assert.equal(changed.filter((r) => r.status === 'fulfilled').length, 1);
    for (const r of changed)
      if (r.status === 'rejected') assert.equal(r.reason.code, 'CONFLICT');
    assert.equal(await f.db.batchMembership.count(), 0);
  } finally {
    await f.cleanup();
  }
});
test('27th additive migration preserves populated Batch and canonical references', async () => {
  const f = await isolatedDatabase(
    undefined,
    '20261203120000_guided_live_classes',
  );
  try {
    await f.db.$executeRawUnsafe(
      `INSERT INTO "${f.schema}"."Batch" (id,code,name,"updatedAt") VALUES ('prior_batch','PRIOR-BATCH','Prior school label',CURRENT_TIMESTAMP)`,
    );
    execFileSync(
      process.execPath,
      ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
      { env: { ...process.env, DATABASE_URL: f.url }, stdio: 'pipe' },
    );
    const b = await f.db.batch.findUniqueOrThrow({
      where: { id: 'prior_batch' },
    });
    assert.equal(b.schoolName, null);
    assert.equal(b.timezone, null);
    assert.equal(b.managementRevision, null);
    assert.equal(b.name, 'Prior school label');
    assert.equal(b.lmsAccessEnabled, false);
    const m = migrationManifest.find(
      (m) => m.name === '20261203160000_guided_school_batches',
    )!;
    assert.equal(m.name, '20261203160000_guided_school_batches');
    assert.equal(
      createHash('sha256')
        .update(readFileSync(`prisma/migrations/${m.name}/migration.sql`))
        .digest('hex'),
      m.checksum,
    );
    const diff = execFileSync(
      process.execPath,
      [
        'node_modules/prisma/build/index.js',
        'migrate',
        'diff',
        '--from-config-datasource',
        '--to-schema',
        'prisma/schema.prisma',
        '--exit-code',
      ],
      { env: { ...process.env, DATABASE_URL: f.url }, stdio: 'pipe' },
    ).toString();
    assert.match(diff, /No difference/);
  } finally {
    await f.cleanup();
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { programsFixture, courseData } from './helpers/programs-v2';
import { AcademicAuthoring } from '../src/lib/admin/academic/authoring';
import { adminHandle } from '../src/lib/admin/handles';
import {
  adminHref,
  adminDestination,
  domainRoute,
} from '../src/lib/platform/domains';
import { adminPathPermission } from '../src/lib/admin/permissions';
import {
  adminWorkspaceForPath,
  workspaceDestinations,
} from '../src/lib/admin/navigation';
import { curriculumGuide } from '../src/lib/admin/curriculum-guide';

test('Programs route resolves safely on public and Admin hosts, preserving legacy Course routes', () => {
  assert.equal(adminHref('/admin/programs'), '/admin/programs');
  assert.equal(adminDestination('/admin/programs'), '/admin/programs');
  assert.equal(
    domainRoute('admin.mentoralm.com', '/programs').path,
    '/admin/programs',
  );
  assert.equal(adminWorkspaceForPath('/admin/programs'), 'learning');
  assert.equal(adminPathPermission('/admin/programs'), 'ACADEMICS_MANAGE');
  assert.equal(adminPathPermission('/admin/courses'), 'ACADEMICS_MANAGE');
  const sessionPath = '/admin/courses/opaque_course/sessions/opaque_section';
  assert.equal(adminHref(sessionPath), sessionPath);
  assert.equal(adminDestination(sessionPath), sessionPath);
  assert.equal(
    adminPathPermission('/admin/courses/opaque_course/sessions/opaque_section'),
    'ACADEMICS_MANAGE',
  );
  assert.throws(() =>
    adminHref('/admin/courses/course/sessions/section/extra'),
  );
  assert.equal(
    adminDestination('/admin/courses/course/sessions/section/extra'),
    '/admin',
  );
  assert.ok(
    workspaceDestinations('learning', ['ACADEMICS_MANAGE']).some(
      (d) => d.href === '/admin/programs',
    ),
  );
  assert.equal(adminHref('/admin/courses/existing'), '/admin/courses/existing');
});
test('Curriculum guidance counts authoring sessions independently from publication authority', () => {
  assert.match(
    curriculumGuide({ published: false, sections: [] }).next,
    /first/,
  );
  const guide = curriculumGuide({
    published: false,
    sections: [
      { published: true, items: [{ published: true }, { published: false }] },
      { published: false, items: [] },
    ],
  });
  assert.deepEqual(
    [
      guide.sessions,
      guide.published,
      guide.drafts,
      guide.items,
      guide.publishedItems,
    ],
    [2, 1, 1, 2, 1],
  );
  assert.match(guide.next, /publish this Course/);
});
test('Program/Course workspace uses canonical academic authority without commercial grants', async (t) => {
  const f = await programsFixture();
  const { db, authoring: r } = f;
  try {
    const p = await r.saveProgram(null, { title: 'AI for YoungMinds' });
    const other = await r.saveProgram(null, { title: 'Other Program' });
    const basic = await r.saveCourse(null, { ...courseData, programId: p });
    const advanced = await r.saveCourse(null, {
      ...courseData,
      title: 'AI Advanced',
      programId: p,
    });
    await r.saveCourse(null, {
      ...courseData,
      title: 'Other Course',
      programId: other,
    });
    await t.test(
      'Correct Program ownership, independent curricula and editing',
      async () => {
        assert.equal((await r.courses({ program: p })).total, 2);
        assert.equal(
          (await r.builder(basic)).programTitle,
          'AI for YoungMinds',
        );
        assert.equal((await r.builder(advanced)).sections.length, 0);
        await r.saveCourse(basic, {
          ...courseData,
          title: 'AI Basic Revised',
          programId: p,
        });
        assert.equal((await r.builder(basic)).title, 'AI Basic Revised');
        assert.equal(
          (await r.builder(basic)).programRef,
          adminHandle('program', p),
        );
        await assert.rejects(
          r.saveCourse(null, { ...courseData, programId: 'missing' }),
          { code: 'NOT_FOUND' },
        );
      },
    );
    await t.test(
      'Marketplace-only Admin cannot read or write academic data; revocation is immediate',
      async () => {
        const denied = new AcademicAuthoring(db, f.staff.id);
        for (const work of [
          () => denied.programs(),
          () => denied.courses(),
          () => denied.builder(basic),
          () => denied.saveProgram(null, { title: 'Denied' }),
          () => denied.saveCourse(null, courseData),
        ])
          await assert.rejects(work(), { code: 'FORBIDDEN' });
        await db.adminAuthorization.update({
          where: { userId: f.admin.id },
          data: { permissions: [] },
        });
        await assert.rejects(r.saveProgram(p, { title: 'Denied edit' }), {
          code: 'FORBIDDEN',
        });
        await db.adminAuthorization.update({
          where: { userId: f.admin.id },
          data: { permissions: ['ACADEMICS_MANAGE'] },
        });
      },
    );
    await t.test(
      'Draft/publish hierarchy and reusable Course for multiple Batches',
      async () => {
        await assert.rejects(
          r.saveCourse(basic, { ...courseData, programId: p, published: true }),
          { code: 'INVALID_INPUT' },
        );
        const session = await r.saveSection(basic, null, {
          title: 'Session 1',
          description: null,
          published: false,
        });
        const item = await r.saveItem(basic, session, null, {
          title: 'Live learning',
          type: 'LIVE_SESSION',
          required: true,
          published: true,
        });
        await r.saveSection(basic, session, {
          title: 'Session 1',
          description: null,
          published: true,
        });
        await r.saveCourse(basic, {
          ...courseData,
          programId: p,
          published: true,
        });
        assert.equal(
          (await r.courses({ program: p, status: 'PUBLISHED' })).total,
          1,
        );
        assert.equal(
          (await r.courses({ program: p, status: 'DRAFT' })).total,
          1,
        );
        assert.equal(
          (await r.builder(basic)).sections[0].items[0].ref,
          adminHandle('item', item),
        );
        for (const code of ['SCHOOL-A', 'SCHOOL-B'])
          await db.batch.create({
            data: { code, name: code, courseId: basic },
          });
        assert.equal(await db.batch.count({ where: { courseId: basic } }), 2);
        assert.equal(await db.section.count({ where: { courseId: basic } }), 1);
        await r.saveCourse(basic, {
          ...courseData,
          programId: p,
          published: false,
        });
        assert.equal(
          (await r.courses({ program: p, status: 'PUBLISHED' })).total,
          0,
        );
      },
    );
    await t.test(
      'No automatic Enrollment, identity, Batch membership or financial authority',
      async () => {
        for (const count of [
          db.enrollment.count(),
          db.batchMembership.count(),
          db.marketplaceOffering.count(),
          db.marketplaceOrder.count(),
          db.marketplaceEntitlement.count(),
          db.marketplaceDelivery.count(),
          db.marketplaceLearnerIdentity.count(),
          db.studentProfile.count(),
        ])
          assert.equal(await count, 0);
        assert.equal(
          (await db.user.findUniqueOrThrow({ where: { id: f.admin.id } })).role,
          'ADMIN',
        );
        assert.ok(
          (await db.academicAudit.count({
            where: { action: 'ProgramSaved' },
          })) > 0,
        );
      },
    );
    await t.test(
      'Pagination reaches Programs and Courses beyond first twenty',
      async () => {
        for (let i = 0; i < 21; i++)
          await r.saveCourse(null, {
            ...courseData,
            programId: other,
            title: `Course ${i}`,
          });
        const page = await r.courses({ program: other, page: '2' });
        assert.equal(page.total, 22);
        assert.equal(page.rows.length, 2);
        for (let i = 0; i < 20; i++)
          await r.saveProgram(null, { title: `Program ${i}` });
        assert.equal((await r.programs({ page: '2' })).rows.length, 2);
      },
    );
  } finally {
    await f.cleanup();
  }
});

test('Program metadata and eligible Course attachment stay additive and transactional', async () => {
  const f = await programsFixture();
  const { db, authoring } = f;
  try {
    const eligible = await authoring.saveCourse(null, { ...courseData });
    const selected = adminHandle('course', eligible);
    const programId = await authoring.saveProgram(null, {
      title: 'AI for YoungMinds',
      description: 'A project-based learning pathway.',
      thumbnailPath: '/images/learner.webp',
      courseRefs: [selected],
    });
    const detail = await authoring.program(programId);
    assert.equal(detail.title, 'AI for YoungMinds');
    assert.equal(detail.description, 'A project-based learning pathway.');
    assert.equal(detail.thumbnailPath, '/images/learner.webp');
    assert.equal(detail.courses, 1);
    assert.equal(
      (await authoring.courses({ program: programId })).rows[0].ref,
      selected,
    );
    assert.equal(await db.enrollment.count(), 0);
    assert.equal(await db.marketplaceEntitlement.count(), 0);
    assert.equal(await db.academicActivity.count(), 0);

    const empty = await authoring.saveProgram(null, {
      title: 'Valid Empty Program',
      description: null,
      thumbnailPath: null,
      courseRefs: [],
    });
    assert.equal((await authoring.program(empty)).courses, 0);

    await assert.rejects(
      authoring.saveProgram(null, {
        title: 'Must Not Reassign',
        courseRefs: [selected],
      }),
      { code: 'CONFLICT' },
    );
    assert.equal(
      await db.program.count({ where: { title: 'Must Not Reassign' } }),
      0,
    );
    assert.equal(
      (await db.course.findUniqueOrThrow({ where: { id: eligible } }))
        .programId,
      programId,
    );
    await assert.rejects(
      authoring.saveProgram(null, {
        title: 'Invalid thumbnail',
        thumbnailPath: 'https://example.test/image.png',
      }),
      { code: 'INVALID_INPUT' },
    );
  } finally {
    await f.cleanup();
  }
});

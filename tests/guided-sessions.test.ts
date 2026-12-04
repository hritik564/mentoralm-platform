import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { programsFixture, courseData } from './helpers/programs-v2';
import { GuidedSessions } from '../src/lib/admin/guided-sessions';
import { LiveClasses } from '../src/lib/lms/live-classes';
import { InstructorLiveClasses } from '../src/lib/lms/instructor-live-classes';
import { AdminOperations } from '../src/lib/admin/operations';
import {
  webinarUrl,
  zonedInstant,
  localTime,
  joinWindow,
  configuredJoinMinutes,
} from '../src/lib/lms/live-policy';
import { adminHandle } from '../src/lib/admin/handles';
import { isolatedDatabase } from './helpers/d4-database';
import { migrationManifest } from '../src/lib/production/migrations';
import { m5Purchase } from './helpers/marketplace-m5';
import { MarketplaceDeliveryService } from '../src/lib/marketplace/delivery/service';

test('Webinar links use exact HTTPS host, no redirects, credentials, query or unsafe schemes', () => {
  assert.equal(
    webinarUrl('https://webinar.gg/join/class-one'),
    'https://webinar.gg/join/class-one',
  );
  for (const bad of [
    'http://webinar.gg/join/a',
    'javascript:alert(1)',
    'https://webinar.gg.evil.test/join/a',
    'https://webinar.gg@evil.test/join/a',
    'https://user:password@webinar.gg/join/a',
    'https://webinar.gg:8443/join/a',
    'https://webinar.gg/redirect/a',
    'https://webinar.gg//evil',
    'https://webinar.gg/join/a?next=https://evil.test',
    'https://webinar.gg/join/a#fragment',
    'https://webinar.gg/%72edirect/a',
    'https://evil.test/a',
    'https://webinar.gg/',
  ])
    assert.throws(() => webinarUrl(bad));
});
test('Explicit timezone conversion, quarter-hour offsets and DST ambiguity/nonexistence', () => {
  assert.equal(
    zonedInstant('2030-01-01T16:00', 'Asia/Kolkata').toISOString(),
    '2030-01-01T10:30:00.000Z',
  );
  assert.equal(
    zonedInstant('2030-01-01T16:00', 'Asia/Kathmandu').toISOString(),
    '2030-01-01T10:15:00.000Z',
  );
  assert.equal(
    localTime('2030-01-01T10:30:00Z', 'Asia/Kolkata'),
    '2030-01-01T16:00',
  );
  assert.throws(() => zonedInstant('2026-11-01T01:30', 'America/New_York'));
  assert.throws(() => zonedInstant('2026-03-08T02:30', 'America/New_York'));
  assert.throws(() => zonedInstant('2030-02-30T12:00', 'UTC'));
  assert.throws(() => zonedInstant('2030-01-01T12:00', 'not-a-timezone'));
});
test('Join boundaries and invalid policy fail closed', () => {
  const s = new Date('2030-01-01T10:30Z'),
    e = new Date('2030-01-01T11:30Z');
  assert.equal(joinWindow(s, e, new Date('2030-01-01T10:14:59Z')), false);
  assert.equal(joinWindow(s, e, new Date('2030-01-01T10:15Z')), true);
  assert.equal(joinWindow(s, e, e), false);
  const old = process.env.LMS_LIVE_JOIN_EARLY_MINUTES;
  try {
    process.env.LMS_LIVE_JOIN_EARLY_MINUTES = '0';
    assert.equal(configuredJoinMinutes(), 0);
    process.env.LMS_LIVE_JOIN_EARLY_MINUTES = '-1';
    assert.throws(configuredJoinMinutes);
  } finally {
    if (old === undefined) delete process.env.LMS_LIVE_JOIN_EARLY_MINUTES;
    else process.env.LMS_LIVE_JOIN_EARLY_MINUTES = old;
  }
});
test('Guided session scheduling/publication and student authorization', async (t) => {
  const f = await programsFixture(),
    { db, authoring: r } = f;
  const adminNow = () => new Date('2030-01-01T09:00Z'),
    joinNow = () => new Date('2030-01-01T10:20Z');
  try {
    await db.adminAuthorization.update({
      where: { userId: f.admin.id },
      data: { permissions: ['ACADEMICS_MANAGE', 'BATCHES_MANAGE'] },
    });
    const p = await r.saveProgram(null, { title: 'YoungMinds' }),
      c = await r.saveCourse(null, { ...courseData, programId: p }),
      section = await r.saveSection(c, null, {
        title: 'Introduction',
        description: 'AI foundations',
        objectives: ['Explain AI'],
        published: false,
      });
    const a = await db.batch.create({
        data: {
          code: 'SCHOOL-A',
          name: 'School A',
          courseId: c,
          status: 'ACTIVE',
        },
      }),
      b = await db.batch.create({
        data: {
          code: 'SCHOOL-B',
          name: 'School B',
          courseId: c,
          status: 'ACTIVE',
        },
      });
    const instructor = await db.user.create({
      data: { clerkUserId: 'guided_instructor', role: 'INSTRUCTOR' },
    });
    for (const batch of [a, b])
      await db.batchInstructor.create({
        data: { batchId: batch.id, instructorId: instructor.id },
      });
    const repo = new GuidedSessions(db, f.admin.id, adminNow);
    const input = {
      requestId: randomUUID(),
      batchId: a.id,
      instructorId: instructor.id,
      itemId: null,
      localStart: '2030-01-01T16:00',
      timezone: 'Asia/Kolkata',
      durationMinutes: 60,
      status: 'SCHEDULED',
    };
    let first = '',
      second = '',
      item = '';
    await t.test(
      'Session descriptions, objectives and ordering reuse existing curriculum authority',
      async () => {
        const later = await r.saveSection(c, null, {
          title: 'Second session',
          description: 'Follow-up',
          objectives: ['Apply AI'],
          published: false,
        });
        await r.order(c, null, later, { direction: 'UP' });
        assert.equal((await r.builder(c)).sections[0].title, 'Second session');
        await r.saveSection(c, section, {
          title: 'Introduction',
          description: 'Updated description',
          objectives: ['Explain AI', 'Give examples'],
          published: false,
        });
        assert.deepEqual(
          (await db.section.findUniqueOrThrow({ where: { id: section } }))
            .objectives,
          ['Explain AI', 'Give examples'],
        );
      },
    );
    await t.test(
      'Concurrent double submission produces one canonical occurrence and one draft item',
      async () => {
        const result = await Promise.all(
          Array.from({ length: 5 }, () =>
            new GuidedSessions(db, f.admin.id, adminNow).schedule(
              c,
              section,
              null,
              input,
            ),
          ),
        );
        assert.equal(new Set(result).size, 1);
        first = result[0];
        assert.equal(await db.batchSession.count(), 1);
        assert.equal(await db.learningItem.count(), 1);
        item = (
          await db.batchSession.findUniqueOrThrow({ where: { id: first } })
        ).itemId!;
        assert.equal(
          (await db.learningItem.findUniqueOrThrow({ where: { id: item } }))
            .published,
          false,
        );
        assert.equal(
          (await repo.view(c, section)).schedules[0].published,
          false,
        );
        await assert.rejects(
          repo.schedule(c, section, null, { ...input, durationMinutes: 90 }),
          { code: 'CONFLICT' },
        );
        await assert.rejects(
          repo.schedule(c, section, null, {
            ...input,
            requestId: randomUUID(),
          }),
          { code: 'CONFLICT' },
        );
      },
    );
    await t.test(
      'Two Batches share curriculum and each schedule has its own access state',
      async () => {
        second = await repo.schedule(c, section, null, {
          ...input,
          requestId: randomUUID(),
          batchId: b.id,
        });
        assert.equal(await db.section.count({ where: { id: section } }), 1);
        assert.equal(await db.learningItem.count(), 1);
        assert.equal(await db.batchSession.count(), 2);
        assert.equal(
          (await db.batchSession.findUniqueOrThrow({ where: { id: second } }))
            .itemId,
          item,
        );
        assert.equal(
          (await r.builder(c)).sections.find(
            (x) => x.ref === adminHandle('section', section),
          )!.objectives[0],
          'Explain AI',
        );
      },
    );
    await t.test(
      'Wrong permissions, ineligible Batch and unassigned Instructor are denied',
      async () => {
        const denied = new GuidedSessions(db, f.staff.id, adminNow);
        await assert.rejects(denied.schedule(c, section, null, input), {
          code: 'FORBIDDEN',
        });
        await db.adminAuthorization.update({
          where: { userId: f.staff.id },
          data: { permissions: ['ACADEMICS_MANAGE'] },
        });
        const q = await denied.view(c, section);
        assert.equal(q.manage, false);
        assert.equal('meetingUrl' in q.schedules[0], false);
        await assert.rejects(denied.schedule(c, section, null, input), {
          code: 'FORBIDDEN',
        });
        const wrong = await db.batch.create({
          data: { code: 'UNSCOPED', name: 'Other' },
        });
        await assert.rejects(
          repo.schedule(c, section, null, {
            ...input,
            requestId: randomUUID(),
            batchId: wrong.id,
          }),
          { code: 'INVALID_INPUT' },
        );
        await assert.rejects(
          repo.schedule(c, section, null, {
            ...input,
            requestId: randomUUID(),
            instructorId: f.staff.id,
            localStart: '2030-01-02T16:00',
          }),
          { code: 'FORBIDDEN' },
        );
      },
    );
    await t.test(
      'Concurrent schedule edits reject stale revisions without duplicating an occurrence',
      async () => {
        const row = await db.batchSessionLiveAccess.findUniqueOrThrow({
          where: { sessionId: second },
        });
        const edits = await Promise.allSettled(
          [90, 120].map((durationMinutes) =>
            repo.schedule(c, section, second, {
              ...input,
              requestId: row.requestId,
              revision: row.revision,
              batchId: b.id,
              itemId: item,
              durationMinutes,
            }),
          ),
        );
        assert.equal(edits.filter((x) => x.status === 'fulfilled').length, 1);
        assert.equal(await db.batchSession.count({ where: { id: second } }), 1);
      },
    );
    await t.test(
      'Private link validation, explicit publish gates and stale revisions',
      async () => {
        let row = await db.batchSessionLiveAccess.findUniqueOrThrow({
          where: { sessionId: first },
        });
        await assert.rejects(
          repo.access(c, section, first, {
            action: 'PUBLISH',
            revision: row.revision,
          }),
          { code: 'INVALID_INPUT' },
        );
        await assert.rejects(
          repo.access(c, section, first, {
            action: 'SAVE',
            revision: row.revision,
            meetingUrl: 'https://evil.test/meeting',
          }),
          { code: 'INVALID_INPUT' },
        );
        await repo.access(c, section, first, {
          action: 'SAVE',
          revision: row.revision,
          meetingUrl: 'https://webinar.gg/join/private-a',
        });
        await assert.rejects(
          repo.access(c, section, first, {
            action: 'SAVE',
            revision: row.revision,
            meetingUrl: null,
          }),
          { code: 'CONFLICT' },
        );
        row = await db.batchSessionLiveAccess.findUniqueOrThrow({
          where: { sessionId: first },
        });
        await assert.rejects(
          repo.access(c, section, first, {
            action: 'PUBLISH',
            revision: row.revision,
          }),
          { code: 'INVALID_INPUT' },
        );
        await r.saveItem(c, section, item, {
          title: 'Introduction live',
          type: 'LIVE_SESSION',
          required: true,
          published: true,
        });
        await r.saveSection(c, section, {
          title: 'Introduction',
          description: 'AI foundations',
          published: true,
        });
        await r.saveCourse(c, { ...courseData, programId: p, published: true });
        await db.batchInstructor.delete({
          where: {
            batchId_instructorId: {
              batchId: a.id,
              instructorId: instructor.id,
            },
          },
        });
        await assert.rejects(
          repo.access(c, section, first, {
            action: 'PUBLISH',
            revision: row.revision,
          }),
          { code: 'FORBIDDEN' },
        );
        await db.batchInstructor.create({
          data: { batchId: a.id, instructorId: instructor.id },
        });
        await repo.access(c, section, first, {
          action: 'PUBLISH',
          revision: row.revision,
        });
        const next = await db.batchSessionLiveAccess.findUniqueOrThrow({
          where: { sessionId: first },
        });
        await assert.rejects(
          repo.access(c, section, first, {
            action: 'SAVE',
            revision: next.revision,
            meetingUrl: null,
          }),
          { code: 'CONFLICT' },
        );
        const old = await db.batchSession.findUniqueOrThrow({
          where: { id: first },
        });
        await assert.rejects(
          new AdminOperations(db, f.admin.id).session(a.id, first, {
            title: old.title,
            courseId: c,
            itemId: item,
            instructorId: instructor.id,
            startsAt: old.startsAt.toISOString(),
            endsAt: old.endsAt.toISOString(),
            status: 'CANCELLED',
            externalTargetId: null,
            locationLabel: null,
          }),
          { code: 'CONFLICT' },
        );
      },
    );
    await assert.rejects(
      new AdminOperations(db, f.admin.id).session(a.id, null, {
        title: 'Legacy duplicate',
        courseId: c,
        itemId: item,
        instructorId: instructor.id,
        startsAt: '2030-01-01T10:30:00.000Z',
        endsAt: '2030-01-01T11:30:00.000Z',
        status: 'SCHEDULED',
        externalTargetId: null,
        locationLabel: null,
      }),
      { code: 'CONFLICT' },
    );
    const student = await db.user.create({
      data: { clerkUserId: 'guided_student', lmsAccessOverride: 'ENABLED' },
    });
    await db.enrollment.create({ data: { userId: student.id, courseId: c } });
    await db.batchMembership.create({
      data: {
        userId: student.id,
        batchId: a.id,
        joinedAt: new Date('2029-01-01'),
      },
    });
    await t.test(
      'Eligible student sees only published exact-Batch schedule; no URL in projection',
      async () => {
        const learner = new LiveClasses(db, student.id, joinNow);
        const rows = await learner.list();
        assert.equal(rows.length, 1);
        assert.equal(rows[0].id, first);
        assert.equal(rows[0].timezone, 'Asia/Kolkata');
        assert.equal(rows[0].canJoin, true);
        assert.ok(!JSON.stringify(rows).includes('webinar.gg'));
        assert.equal(
          (await learner.join(first)).url,
          'https://webinar.gg/join/private-a',
        );
        await assert.rejects(learner.join(second), { code: 'NOT_FOUND' });
        assert.equal(await db.attendanceRecord.count(), 0);
        assert.equal(await db.lessonState.count(), 0);
      },
    );
    await t.test(
      'Another Batch, unenrolled, disabled and inactive members cannot retrieve meeting URL',
      async () => {
        for (const mode of ['other', 'unenrolled', 'disabled', 'inactive']) {
          const u = await db.user.create({
            data: {
              clerkUserId: 'guided_' + mode,
              lmsAccessOverride: mode === 'disabled' ? 'DISABLED' : 'ENABLED',
            },
          });
          if (mode !== 'unenrolled')
            await db.enrollment.create({ data: { userId: u.id, courseId: c } });
          await db.batchMembership.create({
            data: {
              userId: u.id,
              batchId: mode === 'other' ? b.id : a.id,
              joinedAt: new Date('2029-01-01'),
              status: mode === 'inactive' ? 'INACTIVE' : 'ACTIVE',
            },
          });
          const learner = new LiveClasses(db, u.id, joinNow);
          if (mode === 'disabled')
            await assert.rejects(learner.list(), { code: 'FORBIDDEN' });
          else assert.equal((await learner.list()).length, 0);
          await assert.rejects(learner.join(first), { code: 'NOT_FOUND' });
        }
      },
    );
    await t.test(
      'Provider-backed joins mint only after exact Batch and entitlement authorization',
      async () => {
        await db.batchSessionLiveAccess.update({
          where: { sessionId: first },
          data: { providerWebinarId: 'synthetic-provider-webinar' },
        });
        let providerCalls = 0;
        const providerJoin = async () => {
          providerCalls += 1;
          return 'https://webinar.gg/join/private-a?token=synthetic-one-time-token';
        };
        const authorized = new LiveClasses(
          db,
          student.id,
          joinNow,
          undefined,
          providerJoin,
        );
        const result = await authorized.join(first, {
          firstName: 'Synthetic',
          lastName: 'Student',
          email: 'student-a@example.test',
        });
        assert.match(result.url, /token=synthetic-one-time-token/);
        assert.equal(providerCalls, 1);
        await assert.rejects(
          new LiveClasses(
            db,
            student.id,
            adminNow,
            undefined,
            providerJoin,
          ).join(first, {
            firstName: 'Synthetic',
            lastName: 'Student',
            email: 'student-a@example.test',
          }),
          { code: 'FORBIDDEN' },
        );
        assert.equal(providerCalls, 1);
        const instructorJoin = new InstructorLiveClasses(
          db,
          instructor.id,
          joinNow,
          providerJoin,
        );
        await instructorJoin.join(first, {
          firstName: 'Synthetic',
          lastName: 'Instructor',
          email: 'instructor@example.test',
        });
        assert.equal(providerCalls, 2);
        await assert.rejects(
          new InstructorLiveClasses(db, student.id, joinNow, providerJoin).join(
            first,
            {
              firstName: 'Synthetic',
              lastName: 'Student',
              email: 'student-a@example.test',
            },
          ),
          { code: 'FORBIDDEN' },
        );
        await assert.rejects(
          new InstructorLiveClasses(
            db,
            instructor.id,
            adminNow,
            providerJoin,
          ).join(first, {
            firstName: 'Synthetic',
            lastName: 'Instructor',
            email: 'instructor@example.test',
          }),
          { code: 'FORBIDDEN' },
        );
        assert.equal(providerCalls, 2);
        const wrongBatch = await db.user.create({
          data: {
            clerkUserId: 'guided_provider_wrong_batch',
            lmsAccessOverride: 'ENABLED',
          },
        });
        await db.enrollment.create({
          data: { userId: wrongBatch.id, courseId: c },
        });
        await db.batchMembership.create({
          data: { userId: wrongBatch.id, batchId: b.id },
        });
        await assert.rejects(
          new LiveClasses(
            db,
            wrongBatch.id,
            joinNow,
            undefined,
            providerJoin,
          ).join(first, {
            firstName: 'Synthetic',
            lastName: 'Student B',
            email: 'student-b@example.test',
          }),
          { code: 'NOT_FOUND' },
        );
        assert.equal(providerCalls, 2);
        const disabled = await db.user.create({
          data: {
            clerkUserId: 'guided_provider_disabled',
            lmsAccessOverride: 'DISABLED',
          },
        });
        await db.enrollment.create({
          data: { userId: disabled.id, courseId: c },
        });
        await db.batchMembership.create({
          data: { userId: disabled.id, batchId: a.id },
        });
        await assert.rejects(
          new LiveClasses(
            db,
            disabled.id,
            joinNow,
            undefined,
            providerJoin,
          ).join(first, {
            firstName: 'Synthetic',
            lastName: 'Disabled',
            email: 'disabled@example.test',
          }),
          { code: 'NOT_FOUND' },
        );
        assert.equal(providerCalls, 2);
        await db.batchSessionLiveAccess.update({
          where: { sessionId: first },
          data: { providerWebinarId: null },
        });
      },
    );
    await t.test(
      'Batch scope cannot drift through specialist editing or authorize a mismatched Course',
      async () => {
        const other = await r.saveCourse(null, {
          ...courseData,
          title: 'Other scope',
          programId: p,
        });
        await assert.rejects(
          new AdminOperations(db, f.admin.id).saveBatch(a.id, {
            code: a.code,
            name: a.name,
            status: 'ACTIVE',
            programId: null,
            courseId: other,
            startsAt: null,
            endsAt: null,
            lmsAccessEnabled: false,
          }),
          { code: 'CONFLICT' },
        );
        // Defensive read gates also reject legacy/direct scope inconsistencies.
        await db.batch.update({
          where: { id: a.id },
          data: { courseId: other },
        });
        assert.equal(
          (await new LiveClasses(db, student.id, joinNow).list()).length,
          0,
        );
        await assert.rejects(
          new LiveClasses(db, student.id, joinNow).join(first),
          { code: 'NOT_FOUND' },
        );
        await db.batch.update({ where: { id: a.id }, data: { courseId: c } });
      },
    );
    await t.test(
      'Publication and join-window checks are repeated at access time; ended/held/cancelled denied',
      async () => {
        await assert.rejects(
          new LiveClasses(db, student.id, adminNow).join(first),
          { code: 'FORBIDDEN' },
        );
        const ended = new LiveClasses(
          db,
          student.id,
          () => new Date('2030-01-01T11:30Z'),
        );
        assert.equal((await ended.list())[0].state, 'Completed');
        await assert.rejects(ended.join(first), { code: 'FORBIDDEN' });
        await r.saveSection(c, section, {
          title: 'Introduction',
          description: null,
          published: false,
        });
        await assert.rejects(
          new LiveClasses(db, student.id, joinNow).join(first),
          { code: 'NOT_FOUND' },
        );
        await r.saveSection(c, section, {
          title: 'Introduction',
          description: null,
          published: true,
        });
        await db.batchSession.update({
          where: { id: first },
          data: { status: 'HELD' },
        });
        assert.equal(
          (await new LiveClasses(db, student.id, joinNow).list())[0].state,
          'Completed',
        );
        await assert.rejects(
          new LiveClasses(db, student.id, joinNow).join(first),
          { code: 'FORBIDDEN' },
        );
        await db.batchSession.update({
          where: { id: first },
          data: { status: 'CANCELLED' },
        });
        assert.equal(
          (await new LiveClasses(db, student.id, joinNow).list()).length,
          0,
        );
        await db.batchSession.update({
          where: { id: first },
          data: { status: 'SCHEDULED' },
        });
      },
    );
    await t.test(
      'Held/cancelled lifecycle preserves completed visibility without changing attendance',
      async () => {
        let row = await db.batchSessionLiveAccess.findUniqueOrThrow({
          where: { sessionId: first },
        });
        await repo.schedule(c, section, first, {
          ...input,
          requestId: row.requestId,
          revision: row.revision,
          itemId: item,
          status: 'HELD',
        });
        assert.ok(
          (
            await db.batchSessionLiveAccess.findUniqueOrThrow({
              where: { sessionId: first },
            })
          ).publishedAt,
        );
        assert.equal(
          (await new LiveClasses(db, student.id, joinNow).list())[0].state,
          'Completed',
        );
        assert.equal(await db.attendanceRecord.count(), 0);
        row = await db.batchSessionLiveAccess.findUniqueOrThrow({
          where: { sessionId: first },
        });
        await repo.schedule(c, section, first, {
          ...input,
          requestId: row.requestId,
          revision: row.revision,
          itemId: item,
          status: 'CANCELLED',
        });
        assert.equal(
          (await new LiveClasses(db, student.id, joinNow).list()).length,
          0,
        );
        row = await db.batchSessionLiveAccess.findUniqueOrThrow({
          where: { sessionId: first },
        });
        await repo.schedule(c, section, first, {
          ...input,
          requestId: row.requestId,
          revision: row.revision,
          itemId: item,
          status: 'SCHEDULED',
        });
        row = await db.batchSessionLiveAccess.findUniqueOrThrow({
          where: { sessionId: first },
        });
        await repo.access(c, section, first, {
          action: 'PUBLISH',
          revision: row.revision,
        });
      },
    );
    await t.test(
      'Concurrent access updates reject one stale writer and audit never stores URL',
      async () => {
        let row = await db.batchSessionLiveAccess.findUniqueOrThrow({
          where: { sessionId: first },
        });
        await repo.access(c, section, first, {
          action: 'UNPUBLISH',
          revision: row.revision,
        });
        row = await db.batchSessionLiveAccess.findUniqueOrThrow({
          where: { sessionId: first },
        });
        const attempts = await Promise.allSettled(
          ['one', 'two'].map((n) =>
            repo.access(c, section, first, {
              action: 'SAVE',
              revision: row.revision,
              meetingUrl: `https://webinar.gg/join/${n}`,
            }),
          ),
        );
        assert.equal(
          attempts.filter((a) => a.status === 'fulfilled').length,
          1,
        );
        assert.ok(
          !JSON.stringify(await db.academicAudit.findMany()).includes(
            'https://webinar.gg',
          ),
        );
        row = await db.batchSessionLiveAccess.findUniqueOrThrow({
          where: { sessionId: first },
        });
        await repo.access(c, section, first, {
          action: 'PUBLISH',
          revision: row.revision,
        });
      },
    );
    await t.test(
      'Marketplace-created Enrollment is denied after refund; independent academic access survives',
      async () => {
        const commercial = await db.user.create({
          data: { clerkUserId: 'guided_commercial', lmsAccessOverride: null },
        });
        const purchase = await m5Purchase(db, {
          userId: commercial.id,
          lms: true,
          courseId: c,
        });
        await new MarketplaceDeliveryService(db).run(
          purchase.delivery.publicRef,
          purchase.authority,
        );
        await db.batchMembership.create({
          data: {
            userId: commercial.id,
            batchId: a.id,
            joinedAt: new Date('2029-01-01'),
          },
        });
        assert.equal(
          (await new LiveClasses(db, commercial.id, joinNow).list()).length,
          1,
        );
        purchase.provider.payment(purchase.providerOrder, {
          status: 'refunded',
          amount_refunded: purchase.intent.quote.priceMinor,
        });
        await purchase.payments.reconcile(purchase.order.ref, commercial.id);
        await assert.rejects(
          new LiveClasses(db, commercial.id, joinNow).join(first),
          { code: 'NOT_FOUND' },
        );
        assert.equal(
          (await new LiveClasses(db, student.id, joinNow).list()).length,
          1,
        );
        assert.equal(
          await db.enrollment.count({
            where: { userId: commercial.id, courseId: c },
          }),
          1,
        );
      },
    );
    await t.test(
      'Rescheduling cannot rewrite a class with attendance history',
      async () => {
        let row = await db.batchSessionLiveAccess.findUniqueOrThrow({
          where: { sessionId: first },
        });
        await repo.access(c, section, first, {
          action: 'UNPUBLISH',
          revision: row.revision,
        });
        row = await db.batchSessionLiveAccess.findUniqueOrThrow({
          where: { sessionId: first },
        });
        await db.batchSession.update({
          where: { id: first },
          data: { status: 'HELD' },
        });
        const member = await db.batchMembership.findUniqueOrThrow({
          where: { userId_batchId: { userId: student.id, batchId: a.id } },
        });
        await db.attendanceRecord.create({
          data: {
            sessionId: first,
            userId: student.id,
            membershipId: member.id,
            status: 'PRESENT',
          },
        });
        await assert.rejects(
          repo.schedule(c, section, first, {
            ...input,
            requestId: row.requestId,
            revision: row.revision,
            itemId: item,
            localStart: '2030-01-02T16:00',
          }),
          { code: 'CONFLICT' },
        );
        assert.equal(await db.attendanceRecord.count(), 1);
        assert.equal(
          (
            await db.batchSession.findUniqueOrThrow({ where: { id: first } })
          ).startsAt.toISOString(),
          '2030-01-01T10:30:00.000Z',
        );
      },
    );
  } finally {
    await f.cleanup();
  }
});
test('Forward migration preserves populated pre-Sprint schema and matches pinned SQL', async () => {
  const f = await isolatedDatabase(
    undefined,
    '20261119120000_marketplace_delivery_activation_guard',
  );
  try {
    const db = f.db;
    const p = await db.program.create({ data: { title: 'Preserved' } });
    const c = await db.course.create({
      data: { ...courseData, programId: p.id },
    });
    await db.$executeRawUnsafe(
      `INSERT INTO "${f.schema}"."Section" (id,"courseId",title,position,published) VALUES ('old_section',$1,'Preserved session',1,false)`,
      c.id,
    );
    execFileSync(
      process.execPath,
      ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
      { env: { ...process.env, DATABASE_URL: f.url }, stdio: 'pipe' },
    );
    assert.deepEqual(
      (await db.section.findUniqueOrThrow({ where: { id: 'old_section' } }))
        .objectives,
      [],
    );
    assert.equal(await db.batchSessionLiveAccess.count(), 0);
    const m = migrationManifest.find(
      (m) => m.name === '20261203120000_guided_live_classes',
    )!;
    assert.equal(m.name, '20261203120000_guided_live_classes');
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

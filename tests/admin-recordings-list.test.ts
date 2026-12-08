import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PrismaClient } from '../src/generated/prisma/client';
import {
  accessiblePublishedRecordings,
  accessibleSessionRecordings,
} from '../src/lib/admin/recordings';

function listingDatabase() {
  const batchId = 'batch-a';
  const candidate = (index: number) => ({
    title: `Session ${index}`,
    session: {
      id: `session-${index}`,
      itemId: 'item-a',
      startsAt: new Date('2026-10-01T10:00:00Z'),
      title: `Session ${index}`,
      courseId: 'course-a',
      batchId,
      batch: {
        name: 'Batch A',
        code: 'A',
        courseId: 'course-a',
        programId: null,
      },
      item: {
        title: 'Live session',
        section: {
          courseId: 'course-a',
          course: { id: 'course-a', title: 'Course A', programId: null },
        },
      },
    },
  });
  return {
    user: { findFirst: async () => ({ id: 'student-a' }) },
    batchMembership: {
      findMany: async (query: { where: { OR?: unknown } }) =>
        query.where.OR ? [] : [{ batchId }],
    },
    batchSessionRecording: {
      findMany: async (query: { skip: number; take: number }) =>
        Array.from({ length: query.take }, (_, i) => candidate(query.skip + i)),
    },
  } as unknown as PrismaClient;
}

test('recording candidate scan cap exposes a continuation instead of an empty-history claim', async () => {
  const prior = process.env.LMS_FILES_ROOT;
  process.env.LMS_FILES_ROOT = '/tmp';
  try {
    const page = await accessiblePublishedRecordings(
      listingDatabase(),
      'student-a',
    );
    assert.deepEqual(page.rows, []);
    assert.equal(page.nextOffset, 500);
    assert.equal(page.historyLimitReached, false);
  } finally {
    if (prior === undefined) delete process.env.LMS_FILES_ROOT;
    else process.env.LMS_FILES_ROOT = prior;
  }
});

test('recording history ceiling is explicit and does not return an unusable next offset', async () => {
  const prior = process.env.LMS_FILES_ROOT;
  process.env.LMS_FILES_ROOT = '/tmp';
  try {
    const page = await accessiblePublishedRecordings(
      listingDatabase(),
      'student-a',
      50000,
    );
    assert.deepEqual(page.rows, []);
    assert.equal(page.nextOffset, null);
    assert.equal(page.historyLimitReached, true);
  } finally {
    if (prior === undefined) delete process.env.LMS_FILES_ROOT;
    else process.env.LMS_FILES_ROOT = prior;
  }
});

test('session player recording metadata includes only exact-course, authorized-Batch recordings', async () => {
  const prior = process.env.LMS_FILES_ROOT;
  process.env.LMS_FILES_ROOT = '/tmp';
  let recordingLookups = 0;
  const candidate = (id: string, batchId: string) => ({
    id,
    title: `Session ${id}`,
    startsAt: new Date('2026-10-01T10:00:00Z'),
    sectionId: 'section-a',
    itemId: 'live-item-a',
    recording: { title: `Recording ${id}` },
    batchId,
  });
  const candidates = [
    candidate('session-a', 'batch-a'),
    candidate('session-b', 'batch-b'),
  ];
  const database = {
    batchSession: {
      findMany: async () => candidates,
      findUnique: async ({ where }: { where: { id: string } }) => {
        const row = candidates.find((value) => value.id === where.id)!;
        const course = {
          id: 'course-a',
          published: true,
          programId: null,
        };
        return {
          ...row,
          status: 'HELD',
          courseId: 'course-a',
          batch: { id: row.batchId, courseId: 'course-a', programId: null },
          item: {
            id: 'live-item-a',
            type: 'LIVE_SESSION',
            published: true,
            section: {
              id: 'section-a',
              published: true,
              courseId: 'course-a',
              course,
            },
          },
          curriculumSession: null,
        };
      },
    },
    course: {
      findFirst: async (query: {
        where: { enrollments?: { some?: { userId?: string } } };
      }) =>
        query.where.enrollments?.some?.userId === 'student-a'
          ? { id: 'course-a' }
          : null,
    },
    batchMembership: {
      findFirst: async (query: { where: { batchId: string } }) =>
        query.where.batchId === 'batch-a' ? { id: 'membership-a' } : null,
    },
    batchSessionRecording: {
      findFirst: async () => {
        recordingLookups++;
        return { assetRef: 'private-object-ref' };
      },
    },
  } as unknown as PrismaClient;
  try {
    const result = await accessibleSessionRecordings(
      database,
      'student-a',
      'course-a',
      'section-a',
      ['live-item-a'],
    );
    assert.equal(result.playbackAvailable, true);
    assert.deepEqual(
      result.rows.map((row) => row.id),
      ['session-a'],
    );
    assert.equal(result.rows[0].itemId, 'live-item-a');
    assert.equal(recordingLookups, 1);
    assert.doesNotMatch(JSON.stringify(result), /assetRef|private-object-ref/);
  } finally {
    if (prior === undefined) delete process.env.LMS_FILES_ROOT;
    else process.env.LMS_FILES_ROOT = prior;
  }
});

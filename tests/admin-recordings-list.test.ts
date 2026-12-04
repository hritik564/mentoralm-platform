import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PrismaClient } from '../src/generated/prisma/client';
import { accessiblePublishedRecordings } from '../src/lib/admin/recordings';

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

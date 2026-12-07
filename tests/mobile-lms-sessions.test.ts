import assert from 'node:assert/strict';
import test from 'node:test';
import type { LearningCourse } from '../src/lib/lms/learning';
import { mobileSessionCards } from '../src/lib/lms/mobile-sessions';

type Session = LearningCourse['sections'][number];
type SessionInput = Pick<
  Session,
  'id' | 'title' | 'position' | 'progress' | 'schedules'
>;

function makeSession(
  id: string,
  title: string,
  position: number,
  options: {
    status?: 'SCHEDULED' | 'HELD';
    recordingPublished?: boolean;
    completedItems?: number;
    requiredItems?: number;
  } = {},
): SessionInput {
  const schedules = options.status
    ? [
        {
          id: `${id}-schedule`,
          batch: 'Batch A',
          startsAt: '2026-12-08T10:00:00.000Z',
          endsAt: '2026-12-08T11:00:00.000Z',
          timezone: 'Asia/Kolkata',
          status: options.status,
          accessPublished: true,
          recordingPublished: options.recordingPublished ?? false,
        },
      ]
    : [];
  return {
    id,
    title,
    position,
    progress: {
      requiredItems: options.requiredItems ?? 0,
      completedItems: options.completedItems ?? 0,
      percentage: options.requiredItems
        ? Math.round(
            ((options.completedItems ?? 0) / options.requiredItems) * 100,
          )
        : null,
    },
    schedules,
  };
}

test('mobile Learn flattens authorized sessions in course and curriculum order', () => {
  const courses = [
    {
      id: 'course-a',
      title: 'Course A',
      program: 'Program A',
      sections: [
        makeSession('a-2', 'Second', 9, {
          status: 'HELD',
          recordingPublished: true,
        }),
        makeSession('a-1', 'First', 1, { status: 'SCHEDULED' }),
      ],
    },
    {
      id: 'course-b',
      title: 'Course B',
      program: null,
      sections: [makeSession('b-1', 'First', 0)],
    },
  ];
  const sessions = mobileSessionCards(courses, true);

  assert.deepEqual(
    sessions.map(({ courseId, id, title, number, status }) => ({
      courseId,
      id,
      title,
      number,
      status,
    })),
    [
      {
        courseId: 'course-a',
        id: 'a-1',
        title: 'First',
        number: 1,
        status: 'Upcoming',
      },
      {
        courseId: 'course-a',
        id: 'a-2',
        title: 'Second',
        number: 2,
        status: 'Completed',
      },
      {
        courseId: 'course-b',
        id: 'b-1',
        title: 'First',
        number: 1,
        status: 'Unscheduled',
      },
    ],
  );
  assert.equal(sessions[0].recordingState, 'NOT_AVAILABLE');
  assert.equal(sessions[1].recordingState, 'AVAILABLE');
  assert.equal(sessions[2].recordingState, null);
  assert.equal(sessions[2].schedules.length, 0);
  assert.equal(
    mobileSessionCards(courses, false)[1].recordingState,
    'UNAVAILABLE',
  );
});

test('a completed unscheduled session follows learning completion, not recording playback', () => {
  const [session] = mobileSessionCards(
    [
      {
        id: 'course-a',
        title: 'Course A',
        program: null,
        sections: [
          makeSession('a-1', 'Completed lesson', 0, {
            completedItems: 2,
            requiredItems: 2,
          }),
        ],
      },
    ],
    true,
  );

  assert.equal(session.status, 'Completed');
  assert.equal(session.recordingState, null);
});

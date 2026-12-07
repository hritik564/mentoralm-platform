import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sessionCompletionLabel,
  sessionScheduleLabels,
} from '../src/lib/lms/session-presentation';

test('session completion is informational and does not gate session access', () => {
  assert.equal(
    sessionCompletionLabel({ requiredItems: 2, completedItems: 0 }),
    'Not started',
  );
  assert.equal(
    sessionCompletionLabel({ requiredItems: 0, completedItems: 0 }),
    'Not started',
  );
  assert.equal(
    sessionCompletionLabel({ requiredItems: 2, completedItems: 1 }),
    'In progress',
  );
  assert.equal(
    sessionCompletionLabel({ requiredItems: 2, completedItems: 2 }),
    'Session complete',
  );
});

test('session schedule copy distinguishes live-first, upcoming, live, and recordings', () => {
  const now = new Date('2026-12-07T12:00:00.000Z');
  assert.deepEqual(sessionScheduleLabels([], { now }), [
    'Session schedule not published',
  ]);
  assert.deepEqual(sessionScheduleLabels([], { now, liveFirst: true }), [
    'Live-first session · schedule not published',
  ]);
  assert.deepEqual(
    sessionScheduleLabels(
      [
        {
          startsAt: '2026-12-07T13:00:00.000Z',
          endsAt: '2026-12-07T14:00:00.000Z',
          status: 'SCHEDULED',
          accessPublished: false,
          recordingPublished: false,
        },
      ],
      { now },
    ),
    ['Upcoming class'],
  );
  assert.deepEqual(
    sessionScheduleLabels(
      [
        {
          startsAt: '2026-12-07T11:00:00.000Z',
          endsAt: '2026-12-07T13:00:00.000Z',
          status: 'SCHEDULED',
          accessPublished: true,
          recordingPublished: false,
        },
      ],
      { now },
    ),
    ['Live class · join from the class schedule'],
  );
  assert.deepEqual(
    sessionScheduleLabels(
      [
        {
          startsAt: '2026-12-07T09:00:00.000Z',
          endsAt: '2026-12-07T10:00:00.000Z',
          status: 'HELD',
          accessPublished: true,
          recordingPublished: false,
        },
      ],
      { now },
    ),
    ['Class completed · recording unavailable'],
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';
import type { LearningCourse } from '../src/lib/lms/learning';
import type { LiveClassList } from '../src/lib/lms/live-classes';
import {
  groupLearningCourses,
  learningOverview,
  nextLiveClass,
} from '../src/lib/lms/student-dashboard';

function course(
  id: string,
  programId: string | null,
  program: string | null,
  completedItems = 0,
  requiredItems = 0,
) {
  return {
    id,
    programId,
    program,
    progress: { completedItems, requiredItems },
  } as unknown as LearningCourse;
}

test('student catalog groups only authorized Courses and retains independent Courses', () => {
  const courses = [
    course('basic', 'youngminds', 'AI for YoungMinds', 2, 5),
    course('advanced', 'youngminds', 'AI for YoungMinds', 1, 4),
    course('independent', null, null, 0, 0),
  ];
  const groups = groupLearningCourses(courses);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].title, 'AI for YoungMinds');
  assert.deepEqual(
    groups[0].courses.map(({ id }) => id),
    ['basic', 'advanced'],
  );
  assert.equal(groups[1].title, 'Independent courses');
  assert.deepEqual(
    groups[1].courses.map(({ id }) => id),
    ['independent'],
  );
  assert.deepEqual(
    courses.map(({ id }) => id),
    ['basic', 'advanced', 'independent'],
  );
});

test('overview numbers reuse canonical per-Course progress without a new percentage rule', () => {
  assert.deepEqual(
    learningOverview([
      course('basic', 'youngminds', 'AI for YoungMinds', 2, 5),
      course('advanced', 'youngminds', 'AI for YoungMinds', 1, 4),
      course('independent', null, null),
    ]),
    {
      courseCount: 3,
      programCount: 1,
      completedItems: 3,
      requiredItems: 9,
    },
  );
  assert.deepEqual(learningOverview([]), {
    courseCount: 0,
    programCount: 0,
    completedItems: 0,
    requiredItems: 0,
  });
});

test('next class prefers an authorized live occurrence then the soonest upcoming one', () => {
  const classes = [
    {
      id: 'later',
      state: 'Upcoming',
      startsAt: '2030-01-02T10:00:00.000Z',
    },
    {
      id: 'past',
      state: 'Completed',
      startsAt: '2030-01-01T08:00:00.000Z',
    },
    {
      id: 'live',
      state: 'Live',
      startsAt: '2030-01-01T09:00:00.000Z',
    },
  ] as unknown as LiveClassList;
  assert.equal(nextLiveClass(classes)?.id, 'live');
  assert.equal(
    nextLiveClass(classes.filter(({ id }) => id !== 'live'))?.id,
    'later',
  );
  assert.equal(nextLiveClass([]), null);
});

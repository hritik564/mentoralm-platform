import test from 'node:test';
import assert from 'node:assert/strict';
import type { LearningCourse } from '../src/lib/lms/learning';
import type { LiveClassList } from '../src/lib/lms/live-classes';
import {
  groupLearningCourses,
  learningOverview,
  nextLiveClass,
  isFocusedLessonPath,
  studentHomeAction,
  studentPrimaryTabs,
  studentTabForPath,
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

test('Student App primary navigation has four destinations in the approved order', () => {
  assert.deepEqual(
    studentPrimaryTabs.map(({ label }) => label),
    ['Home', 'Learn', 'Tasks', 'Schedule'],
  );
  assert.deepEqual(
    studentPrimaryTabs.map(({ href }) => href),
    [
      '/learn',
      '/learn/lectures',
      '/learn/assignments',
      '/learn/lectures#live-classes',
    ],
  );
});

test('student primary tab selection covers Home, Learn, Tasks, Schedule and focused paths', () => {
  assert.equal(studentTabForPath('/learn'), 'Home');
  assert.equal(studentTabForPath('/learn/profile'), 'Home');
  assert.equal(studentTabForPath('/learn/lectures'), 'Learn');
  assert.equal(studentTabForPath('/learn/assignments/item'), 'Tasks');
  assert.equal(
    studentTabForPath('/learn/lectures', '#live-classes'),
    'Schedule',
  );
  assert.equal(studentTabForPath('/learn/attendance'), 'Schedule');
  assert.equal(
    isFocusedLessonPath('/learn/courses/course-1/lessons/lesson-2'),
    true,
  );
  assert.equal(
    isFocusedLessonPath('/learn/courses/course-1/assignments/task-2'),
    false,
  );
});

test('home action prioritizes joinable live class, next class, recording, course then discovery', () => {
  const live = [
    {
      id: 'live-1',
      state: 'Live',
      canJoin: true,
      startsAt: '2030-01-01T10:00:00.000Z',
    },
  ] as unknown as LiveClassList;
  assert.deepEqual(studentHomeAction(live, [], []), {
    kind: 'join',
    classId: 'live-1',
  });

  const notOpen = [
    {
      id: 'live-1',
      state: 'Live',
      canJoin: false,
      startsAt: '2030-01-01T10:00:00.000Z',
    },
  ] as unknown as LiveClassList;
  assert.deepEqual(studentHomeAction(notOpen, [], []), {
    kind: 'details',
    href: '/learn/lectures#live-classes',
    classId: 'live-1',
  });

  const upcoming = [
    {
      id: 'later',
      state: 'Upcoming',
      canJoin: false,
      startsAt: '2030-01-02T10:00:00.000Z',
    },
  ] as unknown as LiveClassList;
  assert.deepEqual(
    studentHomeAction(
      upcoming,
      [{ sessionId: 'recording-1' }],
      [{ id: 'course-1' }],
    ),
    {
      kind: 'details',
      href: '/learn/lectures#live-classes',
      classId: 'later',
    },
  );
  assert.deepEqual(
    studentHomeAction([], [{ sessionId: 'recording-1' }], [{ id: 'course-1' }]),
    {
      kind: 'recording',
      sessionId: 'recording-1',
    },
  );
  assert.deepEqual(studentHomeAction([], [], [{ id: 'course-1' }]), {
    kind: 'course',
    courseId: 'course-1',
  });
  assert.deepEqual(studentHomeAction([], [], []), { kind: 'explore' });
});

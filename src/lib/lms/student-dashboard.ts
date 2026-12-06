import type { LearningCourse } from './learning';
import type { LiveClassList } from './live-classes';

/** Presentation grouping only. Authorization is completed before this receives data. */
export function groupLearningCourses(courses: LearningCourse[]) {
  const groups = new Map<
    string,
    { title: string; courses: LearningCourse[] }
  >();
  for (const course of courses) {
    const title = course.program || 'Independent courses';
    const key = course.programId || 'independent';
    const group = groups.get(key) || { title, courses: [] };
    group.courses.push(course);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** Prefer a live occurrence, otherwise the soonest authorized scheduled one. */
export function nextLiveClass(classes: LiveClassList) {
  return (
    classes
      .filter((item) => item.state !== 'Completed')
      .sort(
        (a, b) =>
          Number(b.state === 'Live') - Number(a.state === 'Live') ||
          a.startsAt.localeCompare(b.startsAt) ||
          a.id.localeCompare(b.id),
      )[0] || null
  );
}

export function learningOverview(courses: LearningCourse[]) {
  const requiredItems = courses.reduce(
    (sum, course) => sum + course.progress.requiredItems,
    0,
  );
  const completedItems = courses.reduce(
    (sum, course) => sum + course.progress.completedItems,
    0,
  );
  return {
    courseCount: courses.length,
    programCount: new Set(
      courses.flatMap((course) => (course.programId ? [course.programId] : [])),
    ).size,
    completedItems,
    requiredItems,
  };
}

export type StudentHomeAction =
  | { kind: 'join'; classId: string }
  | {
      kind: 'details';
      href: '/learn/lectures#live-classes';
      classId: string;
    }
  | { kind: 'recording'; sessionId: string }
  | { kind: 'course'; courseId: string }
  | { kind: 'explore' };

export const studentPrimaryTabs = [
  { label: 'Home', href: '/learn', icon: 'home' },
  { label: 'Learn', href: '/learn/lectures', icon: 'learn' },
  { label: 'Tasks', href: '/learn/assignments', icon: 'tasks' },
  { label: 'Schedule', href: '/learn/lectures#live-classes', icon: 'schedule' },
] as const;

/** Chooses the home action from already-authorized LMS projections only. */
export function studentHomeAction(
  classes: LiveClassList,
  recordings: Array<{ sessionId: string }>,
  courses: Array<{ id: string }>,
): StudentHomeAction {
  const upcoming = nextLiveClass(classes);
  if (upcoming?.state === 'Live' && upcoming.canJoin)
    return { kind: 'join', classId: upcoming.id };
  if (upcoming?.state === 'Live')
    return {
      kind: 'details',
      href: '/learn/lectures#live-classes',
      classId: upcoming.id,
    };
  if (upcoming)
    return {
      kind: 'details',
      href: '/learn/lectures#live-classes',
      classId: upcoming.id,
    };
  if (recordings[0])
    return { kind: 'recording', sessionId: recordings[0].sessionId };
  if (courses[0]) return { kind: 'course', courseId: courses[0].id };
  return { kind: 'explore' };
}

export function studentTabForPath(path: string, hash = '') {
  if (path === '/learn' || path === '/learn/profile') return 'Home';
  if (path.startsWith('/learn/assignments')) return 'Tasks';
  if (path === '/learn/lectures' && hash === '#live-classes') return 'Schedule';
  if (path === '/learn/attendance') return 'Schedule';
  if (path.startsWith('/learn/')) return 'Learn';
  return null;
}

export function isFocusedLessonPath(path: string) {
  return /^\/learn\/courses\/[^/]+\/lessons\/[^/]+\/?$/.test(path);
}

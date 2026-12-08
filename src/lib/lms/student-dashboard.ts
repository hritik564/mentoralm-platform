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

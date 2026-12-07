import type { LearningCourse } from './learning';
import { sessionState } from './presentation/session-state';

type Session = LearningCourse['sections'][number];
type MobileCourse = Pick<LearningCourse, 'id' | 'title' | 'program'> & {
  sections: Array<
    Pick<Session, 'id' | 'title' | 'position' | 'schedules' | 'progress'>
  >;
};

export type MobileSessionCard = {
  courseId: string;
  courseTitle: string;
  program: string | null;
  id: string;
  title: string;
  number: number;
  status: 'Upcoming' | 'Completed' | 'Unscheduled';
  schedules: NonNullable<Session['schedules']>;
  recordingState: 'AVAILABLE' | 'NOT_AVAILABLE' | 'UNAVAILABLE' | null;
};

/** Flatten authorized course projections without changing their course/session order. */
export function mobileSessionCards(
  courses: readonly MobileCourse[],
  recordingPlaybackAvailable: boolean,
): MobileSessionCard[] {
  return courses.flatMap((course) =>
    [...course.sections]
      .sort((a, b) => a.position - b.position)
      .map((section, index) => {
        const state = sessionState(section);
        const schedules = section.schedules || [];
        return {
          courseId: course.id,
          courseTitle: course.title,
          program: course.program,
          id: section.id,
          title: section.title,
          number: index + 1,
          status:
            state === 'COMPLETED'
              ? 'Completed'
              : state === 'UPCOMING'
                ? 'Upcoming'
                : 'Unscheduled',
          schedules,
          recordingState: !recordingPlaybackAvailable
            ? 'UNAVAILABLE'
            : schedules.length
              ? schedules.some((schedule) => schedule.recordingPublished)
                ? 'AVAILABLE'
                : 'NOT_AVAILABLE'
              : null,
        };
      }),
  );
}

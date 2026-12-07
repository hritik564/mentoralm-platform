import Link from 'next/link';
import type { LearningCourse } from '@/lib/lms/learning';
import { sessionState } from '@/lib/lms/presentation/session-state';
import { lmsHref, learningItemHref } from '@/lib/platform/domains';
import { ProductButton } from '@/components/ui/ProductButton';
import { LmsIcon } from './LmsPrimitives';

export function MobileLearnCourses({ courses }: { courses: LearningCourse[] }) {
  if (!courses.length) {
    return (
      <section className="lms-mobile-card lms-mobile-empty-state">
        <h2>No courses available yet</h2>
        <p>Courses with active learning access will appear here.</p>
      </section>
    );
  }
  return (
    <div className="lms-mobile-course-workspace">
      {courses.map((course) => (
        <article className="lms-mobile-card" key={course.id}>
          <header className="lms-mobile-course-heading">
            <span className="lms-mobile-course-icon" aria-hidden="true">
              <LmsIcon name="learn" />
            </span>
            <div>
              <span className="lms-eyebrow">
                {course.program || 'My course'}
              </span>
              <h2>{course.title}</h2>
            </div>
          </header>
          {course.progress.percentage !== null ? (
            <div className="lms-mobile-progress-row">
              <progress
                aria-label={`${course.title} progress`}
                max="100"
                value={course.progress.percentage}
              />
              <strong>{course.progress.percentage}%</strong>
            </div>
          ) : (
            <p className="lms-mobile-empty">No required learning items yet.</p>
          )}
          {course.sections.length ? (
            <div className="lms-mobile-session-list">
              {course.sections.map((section, index) => {
                const state = sessionState(section);
                const label =
                  state === 'COMPLETED'
                    ? 'Completed'
                    : state === 'UPCOMING'
                      ? 'Upcoming'
                      : 'Unscheduled';
                return (
                  <details key={section.id}>
                    <summary>
                      <span className="lms-mobile-session-number">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="lms-mobile-session-copy">
                        <strong>{section.title}</strong>
                        <small>{section.items.length} items</small>
                      </span>
                      <span
                        className={`lms-mobile-session-state lms-mobile-session-state--${state.toLowerCase()}`}
                      >
                        {label}
                      </span>
                    </summary>
                    <div className="lms-mobile-session-body">
                      {section.description && <p>{section.description}</p>}
                      {section.items.length ? (
                        <ul>
                          {section.items.map((item) => {
                            const canOpen =
                              (item.type === 'LESSON' && !!item.lesson) ||
                              (!!item.completion?.eligible &&
                                ['QUIZ', 'ASSESSMENT', 'ASSIGNMENT'].includes(
                                  item.type,
                                ));
                            const sessionHref = lmsHref(
                              `/learn/courses/${course.id}/sessions/${section.id}`,
                            );
                            const href = canOpen
                              ? learningItemHref(course.id, item)
                              : item.type === 'RESOURCE'
                                ? sessionHref
                                : null;
                            return (
                              <li key={item.id}>
                                {href ? (
                                  <Link href={href} prefetch={false}>
                                    <span>{item.title}</span>
                                    <span aria-hidden="true">→</span>
                                  </Link>
                                ) : (
                                  <span className="lms-mobile-item-unavailable">
                                    {item.title}
                                    <small>
                                      {item.type === 'LIVE_SESSION'
                                        ? 'Class details in Schedule'
                                        : 'Not available yet'}
                                    </small>
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p className="lms-mobile-empty">
                          No published learning items.
                        </p>
                      )}
                      <ProductButton
                        href={lmsHref(
                          `/learn/courses/${course.id}/sessions/${section.id}`,
                        )}
                        variant="secondary"
                        size="small"
                      >
                        Open session
                      </ProductButton>
                    </div>
                  </details>
                );
              })}
            </div>
          ) : (
            <p className="lms-mobile-empty">
              Course sessions are being prepared.
            </p>
          )}
        </article>
      ))}
    </div>
  );
}

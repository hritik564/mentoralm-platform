import Link from 'next/link';
import type { ReactNode } from 'react';
import type { LearningCourse } from '@/lib/lms/learning';
import { learningItemHref, lmsHref } from '@/lib/platform/domains';
import { LmsIcon, LmsStatusBadge } from './LmsPrimitives';
import { sessionState } from '@/lib/lms/presentation/session-state';
import { ProductButton } from '@/components/ui/ProductButton';
import { ProductCardHeading } from '@/components/ui/ProductCardHeading';
import { ProductIconTile } from '@/components/ui/ProductIconTile';

function sectionState(section: LearningCourse['sections'][number]) {
  const state = sessionState(section);
  return state === 'COMPLETED'
    ? 'Completed'
    : state === 'UPCOMING'
      ? 'Upcoming'
      : 'Unscheduled';
}

function SessionItems({
  course,
  section,
}: {
  course: LearningCourse;
  section: LearningCourse['sections'][number];
}) {
  if (!section.items.length)
    return <p className="lms-b-session-empty">No published learning items.</p>;

  return (
    <ul className="lms-b-item-list">
      {section.items.map((item, index) => {
        const canOpen =
          (item.type === 'LESSON' && item.lesson) ||
          (item.completion?.eligible &&
            ['QUIZ', 'ASSESSMENT', 'ASSIGNMENT'].includes(item.type));
        const label = item.type.replaceAll('_', ' ').toLowerCase();
        const resourceItem = item.type === 'RESOURCE';
        const liveSession = item.type === 'LIVE_SESSION';
        return (
          <li key={item.id}>
            <span className="lms-b-item-number" aria-hidden="true">
              {String(index + 1).padStart(2, '0')}
            </span>
            <span className="lms-b-item-icon" aria-hidden="true">
              <LmsIcon
                name={
                  item.type === 'LESSON'
                    ? 'lesson'
                    : item.type === 'ASSIGNMENT'
                      ? 'assignment'
                      : item.type === 'RESOURCE'
                        ? 'resource'
                        : 'quiz'
                }
              />
            </span>
            <span className="lms-b-item-copy">
              {canOpen ? (
                <Link href={learningItemHref(course.id, item)} prefetch={false}>
                  {item.title}
                </Link>
              ) : resourceItem ? (
                section.hasLiveSession ? (
                  <Link
                    href={`${lmsHref(`/learn/courses/${course.id}/sessions/${section.id}`)}#resource-${item.id}`}
                    prefetch={false}
                  >
                    {item.title}
                  </Link>
                ) : (
                  <a href="#lms-b-course-resources">{item.title}</a>
                )
              ) : liveSession ? (
                <Link href={`${lmsHref('/learn/lectures')}#live-classes`}>
                  {item.title}
                </Link>
              ) : (
                <strong>{item.title}</strong>
              )}
              <small>
                {item.completedAt ? 'Completed · ' : ''}
                {item.required ? 'Required' : 'Optional'} · {label}
              </small>
            </span>
            <LmsStatusBadge
              status={
                item.completedAt
                  ? 'Completed'
                  : canOpen || resourceItem
                    ? 'Available'
                    : liveSession
                      ? section.schedules?.length
                        ? 'Scheduled'
                        : 'Date TBA'
                      : 'Not available'
              }
            />
          </li>
        );
      })}
    </ul>
  );
}

export function CourseOverview({
  course,
  children,
}: {
  course: LearningCourse;
  children?: ReactNode;
}) {
  return (
    <div className="lms-checkpoint-b lms-b-course">
      <ProductButton
        className="lms-b-back"
        href={lmsHref('/learn/lectures')}
        variant="outline"
        size="small"
        startIcon={<span>←</span>}
      >
        All courses
      </ProductButton>
      <header className="lms-b-course-hero">
        <span className="lms-b-eyebrow">{course.program || 'My learning'}</span>
        <h1>{course.title}</h1>
        {course.description && <p>{course.description}</p>}
        <div className="lms-b-course-progress">
          <div>
            <span>Course progress</span>
            <strong>
              {course.progress.percentage === null
                ? 'No required items'
                : `${course.progress.percentage}%`}
            </strong>
          </div>
          {course.progress.percentage !== null && (
            <progress
              aria-label="Required learning item progress"
              max="100"
              value={course.progress.percentage}
            />
          )}
          <small>
            {course.progress.completedItems} of {course.progress.requiredItems}{' '}
            required learning items complete
          </small>
        </div>
      </header>

      <section
        aria-labelledby="lms-b-sessions-title"
        className="lms-b-sessions"
      >
        <ProductCardHeading
          className="lms-b-section-heading"
          title="Sessions"
          titleId="lms-b-sessions-title"
          description="Course curriculum"
          action={
            <span className="lms-b-count">
              {course.sections.length} session
              {course.sections.length === 1 ? '' : 's'}
            </span>
          }
        />
        {course.sections.length ? (
          <div className="lms-b-session-list">
            {course.sections.map((section, index) => {
              const state = sectionState(section);
              return (
                <details
                  className="lms-b-session"
                  key={`${section.position}-${section.title}`}
                  open={index === 0}
                >
                  <summary>
                    <span className="lms-b-session-number" aria-hidden="true">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="lms-b-session-title">
                      <strong>{section.title}</strong>
                      <small>
                        {section.items.length} learning item
                        {section.items.length === 1 ? '' : 's'}
                      </small>
                    </span>
                    <LmsStatusBadge status={state} />
                    <span className="lms-b-chevron" aria-hidden="true">
                      ⌄
                    </span>
                  </summary>
                  <div className="lms-b-session-content">
                    <ProductButton
                      href={lmsHref(
                        `/learn/courses/${course.id}/sessions/${section.id}`,
                      )}
                      variant="secondary"
                      size="small"
                      className="lms-b-open-session"
                    >
                      Open session
                    </ProductButton>
                    {section.schedules?.length ? (
                      <ul
                        className="lms-b-schedules"
                        aria-label={`${section.title} class schedule`}
                      >
                        {section.schedules.map((schedule) => (
                          <li key={schedule.id}>
                            <span
                              className="lms-b-schedule-icon"
                              aria-hidden="true"
                            >
                              <LmsIcon name="attendance" />
                            </span>
                            <span>
                              <strong>{schedule.batch}</strong>
                              <small>
                                <time dateTime={schedule.startsAt}>
                                  {new Date(schedule.startsAt).toLocaleString(
                                    'en-GB',
                                    {
                                      timeZone: schedule.timezone,
                                      dateStyle: 'medium',
                                      timeStyle: 'short',
                                    },
                                  )}
                                </time>{' '}
                                · {schedule.timezone}
                              </small>
                            </span>
                            <LmsStatusBadge
                              status={
                                schedule.status === 'HELD'
                                  ? 'Completed'
                                  : 'Upcoming'
                              }
                            />
                          </li>
                        ))}
                      </ul>
                    ) : state === 'Unscheduled' ? (
                      <p className="lms-b-date-tba">Date to be announced</p>
                    ) : null}
                    <SessionItems course={course} section={section} />
                    <div className="lms-b-section-progress">
                      <span>
                        {section.progress.completedItems}/
                        {section.progress.requiredItems} required items complete
                      </span>
                      {section.progress.percentage !== null && (
                        <progress
                          aria-label={`${section.title} required item progress`}
                          max="100"
                          value={section.progress.percentage}
                        />
                      )}
                    </div>
                  </div>
                </details>
              );
            })}
          </div>
        ) : (
          <div className="lms-b-card lms-b-empty">
            <ProductIconTile className="lms-b-icon" tone="cyan" size="large">
              <LmsIcon name="learn" />
            </ProductIconTile>
            <h3>No published sessions yet</h3>
          </div>
        )}
      </section>
      <div id="lms-b-course-resources">{children}</div>
    </div>
  );
}

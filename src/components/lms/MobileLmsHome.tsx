import Link from 'next/link';
import type { LearningCourse } from '@/lib/lms/learning';
import type { LiveClassList as Classes } from '@/lib/lms/live-classes';
import { learningItemHref, lmsHref, websiteHref } from '@/lib/platform/domains';
import { ProductButton } from '@/components/ui/ProductButton';
import { ProductIconTile } from '@/components/ui/ProductIconTile';
import { LmsIcon } from './LmsPrimitives';
import { LiveClassList } from './LiveClassList';

type Task = {
  id: string;
  title: string;
  course: string;
  courseId: string;
  status: string;
  dueAt: string | null;
};

export function MobileLmsHome({
  courses,
  nextClass,
  tasks,
  hasLearningAccess = true,
}: {
  courses: LearningCourse[];
  nextClass: Classes[number] | null;
  tasks: Task[];
  hasLearningAccess?: boolean;
}) {
  const continueCourse = courses.find((course) => course.progress.nextItem);
  const nextItem = continueCourse?.progress.nextItem;
  const pending = tasks.filter((task) =>
    ['NOT_SUBMITTED', 'CHANGES_REQUESTED'].includes(task.status),
  );
  return (
    <div className="lms-mobile-home">
      <section
        className="lms-mobile-card lms-mobile-continue"
        aria-labelledby="mobile-continue-title"
      >
        <div className="lms-mobile-card-heading">
          <ProductIconTile size="medium" tone="blue">
            <LmsIcon name="lesson" />
          </ProductIconTile>
          <div>
            <h2 id="mobile-continue-title">Continue Learning</h2>
            <span>{continueCourse?.title || 'Your courses'}</span>
          </div>
        </div>
        {continueCourse && nextItem ? (
          <>
            <p className="lms-mobile-target">{nextItem.title}</p>
            <div className="lms-mobile-progress-row">
              {continueCourse.progress.percentage !== null ? (
                <>
                  <progress
                    aria-label={`${continueCourse.title} progress`}
                    max="100"
                    value={continueCourse.progress.percentage}
                  />
                  <strong>{continueCourse.progress.percentage}%</strong>
                </>
              ) : (
                <span>No required items yet</span>
              )}
            </div>
            <ProductButton
              href={learningItemHref(continueCourse.id, nextItem)}
              size="large"
              endIcon={<span aria-hidden="true">→</span>}
            >
              Resume
            </ProductButton>
          </>
        ) : (
          <div className="lms-mobile-inline-empty">
            <p>No course activity is available yet.</p>
            <ProductButton
              href={
                hasLearningAccess
                  ? lmsHref('/learn/lectures')
                  : websiteHref('/dashboard/support')
              }
              variant="secondary"
            >
              {hasLearningAccess ? 'Explore courses' : 'Contact Support'}
            </ProductButton>
          </div>
        )}
      </section>

      <section
        className="lms-mobile-card"
        aria-labelledby="mobile-next-class-title"
      >
        <div className="lms-mobile-card-heading">
          <ProductIconTile size="medium" tone="gold">
            <LmsIcon name="calendar" />
          </ProductIconTile>
          <div>
            <h2 id="mobile-next-class-title">Next Class</h2>
            <span>{nextClass ? nextClass.state : 'No class scheduled'}</span>
          </div>
        </div>
        {nextClass ? (
          <LiveClassList classes={[nextClass]} featured />
        ) : (
          <p className="lms-mobile-empty">
            Your upcoming classes will appear here.
          </p>
        )}
        <Link
          className="lms-mobile-text-link"
          href={lmsHref('/learn/schedule')}
        >
          View Schedule <span aria-hidden="true">→</span>
        </Link>
      </section>

      <section className="lms-mobile-card" aria-labelledby="mobile-tasks-title">
        <div className="lms-mobile-card-heading">
          <ProductIconTile size="medium" tone="coral">
            <LmsIcon name="assignment" />
          </ProductIconTile>
          <div>
            <h2 id="mobile-tasks-title">My Tasks</h2>
            <span>{pending.length} pending</span>
          </div>
        </div>
        {pending.length ? (
          <ul className="lms-mobile-task-list">
            {pending.slice(0, 3).map((task) => (
              <li key={task.id}>
                <Link
                  href={learningItemHref(task.courseId, {
                    id: task.id,
                    type: 'ASSIGNMENT',
                  })}
                >
                  <strong>{task.title}</strong>
                  <small>
                    {task.course}
                    {task.dueAt
                      ? ` · Due ${new Date(task.dueAt).toLocaleDateString('en-GB', { timeZone: 'UTC' })}`
                      : ''}
                  </small>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="lms-mobile-empty">No pending tasks.</p>
        )}
        <Link
          className="lms-mobile-text-link"
          href={lmsHref('/learn/assignments')}
        >
          View all tasks <span aria-hidden="true">→</span>
        </Link>
      </section>

      <section
        className="lms-mobile-card"
        aria-labelledby="mobile-courses-title"
      >
        <div className="lms-mobile-card-heading">
          <ProductIconTile size="medium" tone="cyan">
            <LmsIcon name="learn" />
          </ProductIconTile>
          <div>
            <h2 id="mobile-courses-title">My Courses</h2>
            <span>{courses.length} enrolled</span>
          </div>
        </div>
        {courses.length ? (
          <ul className="lms-mobile-course-list">
            {courses.map((course) => (
              <li key={course.id}>
                <Link href={lmsHref(`/learn/courses/${course.id}`)}>
                  <strong>{course.title}</strong>
                  <span>{course.program || 'Course'}</span>
                  {course.progress.percentage !== null && (
                    <div className="lms-mobile-progress-row">
                      <progress
                        aria-label={`${course.title} progress`}
                        max="100"
                        value={course.progress.percentage}
                      />
                      <strong>{course.progress.percentage}%</strong>
                    </div>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="lms-mobile-empty">
            No enrolled courses with learning access yet.
          </p>
        )}
        <ProductButton
          href={
            hasLearningAccess
              ? lmsHref('/learn/lectures')
              : websiteHref('/dashboard/support')
          }
          variant="outline"
          endIcon={<span aria-hidden="true">→</span>}
        >
          {hasLearningAccess ? 'All courses' : 'Contact Support'}
        </ProductButton>
      </section>
    </div>
  );
}

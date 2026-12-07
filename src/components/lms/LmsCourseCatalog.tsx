import Link from 'next/link';
import type { LearningCourse } from '@/lib/lms/learning';
import { lmsHref } from '@/lib/platform/domains';
import { LmsPageHeader } from './LmsPrimitives';
import { ProductButton } from '@/components/ui/ProductButton';
import { ProductCardHeading } from '@/components/ui/ProductCardHeading';
import { ProductIconTile } from '@/components/ui/ProductIconTile';
import { LmsIcon } from './LmsPrimitives';

export function LmsCourseCatalog({ courses }: { courses: LearningCourse[] }) {
  return (
    <section className="lms-course-catalog">
      <LmsPageHeader
        title="Learn"
        description="Choose a course to open its curriculum."
      />
      {courses.length ? (
        <ul className="lms-course-catalog__list">
          {courses.map((course) => (
            <li className="lms-course-catalog__item" key={course.id}>
              <ProductCardHeading
                title={course.title}
                description={course.program || 'Course'}
                icon={
                  <ProductIconTile size="medium">
                    <LmsIcon name="learn" />
                  </ProductIconTile>
                }
              />
              {course.description && <p>{course.description}</p>}
              <div className="lms-course-catalog__progress">
                <span>Course progress</span>
                <strong>
                  {course.progress.percentage === null
                    ? 'No required items'
                    : `${course.progress.percentage}%`}
                </strong>
                {course.progress.percentage !== null && (
                  <progress
                    aria-label={`${course.title} progress`}
                    max="100"
                    value={course.progress.percentage}
                  />
                )}
                <small>
                  {course.progress.completedItems} of{' '}
                  {course.progress.requiredItems} required learning activities
                  completed
                </small>
              </div>
              <p>
                {course.sections.length} session
                {course.sections.length === 1 ? '' : 's'}
              </p>
              <ProductButton
                href={lmsHref(`/learn/courses/${course.id}`)}
                endIcon={<span aria-hidden="true">→</span>}
              >
                Open curriculum
              </ProductButton>
            </li>
          ))}
        </ul>
      ) : (
        <div className="lms-course-catalog__empty">
          <h2>No courses with learning access</h2>
          <p>
            Courses will appear here when your enrollment and access are active.
          </p>
          <Link href={lmsHref('/learn')}>Return to Dashboard</Link>
        </div>
      )}
    </section>
  );
}

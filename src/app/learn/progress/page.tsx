import Link from 'next/link';
import { getLearningRepository } from '@/lib/lms/services';
import { LmsBoundary } from '@/components/lms/LmsBoundary';
import { LmsPageHeader } from '@/components/lms/LmsPrimitives';
import { lmsHref } from '@/lib/platform/domains';

export const metadata = { title: 'My Progress | MentoraLM Learning' };

export default function ProgressPage() {
  return (
    <LmsBoundary
      load={async () => {
        const courses = await (await getLearningRepository()).courses();
        return (
          <section className="lms-mobile-page">
            <LmsPageHeader
              title="My Progress"
              description="Progress from your authorized courses."
            />
            {courses.length ? (
              <ul className="lms-mobile-progress-list">
                {courses.map((course) => (
                  <li className="lms-panel" key={course.id}>
                    <span className="lms-eyebrow">
                      {course.program || 'Course'}
                    </span>
                    <h2>
                      <Link href={lmsHref(`/learn/courses/${course.id}`)}>
                        {course.title}
                      </Link>
                    </h2>
                    {course.progress.percentage === null ? (
                      <p>No required learning items yet.</p>
                    ) : (
                      <>
                        <div className="lms-mobile-progress-row">
                          <progress
                            aria-label={`${course.title} progress`}
                            max="100"
                            value={course.progress.percentage}
                          />
                          <strong>{course.progress.percentage}%</strong>
                        </div>
                        <p>
                          {course.progress.completedItems} of{' '}
                          {course.progress.requiredItems} required items
                          complete
                        </p>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="lms-panel lms-mobile-empty">
                No courses with learning access yet.
              </p>
            )}
          </section>
        );
      }}
    />
  );
}
